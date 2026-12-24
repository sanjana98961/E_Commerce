const crypto = require("crypto");
const Order = require("../models/Order");
const Product = require("../models/Product");
const Cart = require("../models/Cart");
const ApiError = require("./ApiError");
const config = require("../config");
const { getOrCreateCart, addToCart } = require("./cartService");

let stripeClient = null;
const getStripe = () => {
    if (!config.stripeEnabled) throw ApiError.badRequest("Card payments are not available right now. Please choose Cash on Delivery.");
    if (!stripeClient) stripeClient = require("stripe")(config.stripeSecret);
    return stripeClient;
};
// Lets tests replace the Stripe client with a fake.
const setStripeClient = (client) => { stripeClient = client; };

// ORD-YYYYMMDD-XXXXXX; the unique index on orderNumber is the final guarantee.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const generateOrderNumber = () => {
    const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const bytes = crypto.randomBytes(6);
    const suffix = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
    return `ORD-${date}-${suffix}`;
};

// Takes stock for every product atomically per product: an update only succeeds if
// enough stock is left at that moment. If any product fails, the ones already taken are
// returned, so a failed order never leaves stock missing.
const reserveStock = async (items) => {
    const qtyByProduct = new Map();
    items.forEach((i) => qtyByProduct.set(String(i.productId), (qtyByProduct.get(String(i.productId)) || 0) + i.quantity));

    const reserved = [];
    for (const [productId, qty] of qtyByProduct) {
        const result = await Product.updateOne({ _id: productId, stock: { $gte: qty } }, { $inc: { stock: -qty } });
        if (result.modifiedCount !== 1) {
            await Promise.all(reserved.map(([id, q]) => Product.updateOne({ _id: id }, { $inc: { stock: q } })));
            const product = await Product.findById(productId).select("title stock");
            throw ApiError.conflict(product
                ? `Sorry, only ${product.stock} of ${product.title} left in stock. Please update your cart.`
                : "A product in your cart is no longer available. Please update your cart.");
        }
        reserved.push([productId, qty]);
    }
};

const returnItemsToStock = (items) => Promise.all((items || []).filter((i) => i.productId).map((i) =>
    Product.updateOne({ _id: i.productId }, { $inc: { stock: i.quantity } })));

// Returns an order's stock exactly once (guarded by the stockReleased flag).
const releaseStock = async (order) => {
    const claimed = await Order.findOneAndUpdate(
        { _id: order._id, stockReleased: false },
        { $set: { stockReleased: true } },
        { new: true }
    );
    if (!claimed) return;
    await returnItemsToStock(order.items);
    order.stockReleased = true;
};

const createCheckoutSession = async (order, customerEmail) => {
    const stripe = getStripe();
    const toMinor = (amount) => Math.round(amount * 100);
    const line_items = order.items.map((item) => ({
        quantity: item.quantity,
        price_data: {
            currency: order.currency,
            unit_amount: toMinor(item.price),
            product_data: {
                name: [item.title, item.size, item.color].filter(Boolean).join(" · "),
                ...(item.img && /^https:\/\//.test(item.img) ? { images: [item.img] } : {}),
            },
        },
    }));
    if (order.shippingFee > 0) {
        line_items.push({
            quantity: 1,
            price_data: { currency: order.currency, unit_amount: toMinor(order.shippingFee), product_data: { name: "Shipping" } },
        });
    }

    // Stripe requires a session to stay open between 30 minutes and 24 hours.
    const minutes = Math.min(Math.max(config.paymentWindowMinutes, 30), 24 * 60);
    const base = `${config.clientUrl}/order-confirmation/${order._id}`;
    const session = await stripe.checkout.sessions.create({
        mode: "payment",
        line_items,
        customer_email: customerEmail,
        client_reference_id: String(order._id),
        metadata: { orderId: String(order._id), orderNumber: order.orderNumber },
        success_url: `${base}?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${base}?payment=cancelled`,
        expires_at: Math.floor(Date.now() / 1000) + minutes * 60,
    });
    order.stripeSessionId = session.id;
    await order.save();
    return session.url;
};

// Marks a card order paid once Stripe confirms it. Safe to call more than once.
const markPaid = async (order, session) => {
    const updated = await Order.findOneAndUpdate(
        { _id: order._id, paymentStatus: { $ne: "paid" }, status: "pending_payment" },
        {
            $set: {
                paymentStatus: "paid",
                status: "placed",
                paidAt: new Date(),
                paymentIntentId: typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id,
            },
            $push: { statusHistory: { status: "placed", note: "Payment received" } },
        },
        { new: true }
    );
    return updated || Order.findById(order._id);
};

// Moves a cancelled unpaid order's items back into the customer's cart.
const restoreToCart = async (order) => {
    const cart = await getOrCreateCart(order.userId);
    for (const item of order.items || []) {
        try {
            await addToCart(cart, { productId: item.productId, quantity: item.quantity, size: item.size, color: item.color }, { clamp: true });
        } catch (err) {
            if (!(err instanceof ApiError)) throw err; // product gone or out of stock: skip it
        }
    }
    await cart.save();
};

// Cancels an order: refunds a paid card payment, returns stock, records history.
const cancelOrder = async (order, { note = "", by = "customer", restoreCart = false } = {}) => {
    if (order.status === "cancelled") return order;

    if (order.paymentStatus === "paid" && order.paymentMethod === "card" && order.paymentIntentId) {
        try {
            await getStripe().refunds.create({ payment_intent: order.paymentIntentId });
        } catch (err) {
            console.error("Stripe refund failed", err);
            throw new ApiError(502, "We couldn't refund this payment automatically, so the order was not cancelled. Please contact support.");
        }
        order.paymentStatus = "refunded";
    }

    await releaseStock(order);
    order.status = "cancelled";
    order.statusHistory.push({ status: "cancelled", note: note || `Cancelled by ${by}` });
    await order.save();

    if (restoreCart) await restoreToCart(order);
    return order;
};

// Checks a pending card order with Stripe: paid → mark paid; expired → cancel.
const syncPayment = async (order) => {
    if (order.status !== "pending_payment" || !order.stripeSessionId || !config.stripeEnabled) return order;
    const session = await getStripe().checkout.sessions.retrieve(order.stripeSessionId);
    if (session.payment_status === "paid") return markPaid(order, session);
    if (session.status === "expired") {
        return cancelOrder(order, { note: "Payment was not completed in time", by: "system", restoreCart: true });
    }
    return order;
};

// Card orders that were never paid hold stock; release it after the payment window.
const expireStalePayments = async () => {
    const cutoff = new Date(Date.now() - (Math.max(config.paymentWindowMinutes, 30) + 5) * 60 * 1000);
    const stale = await Order.find({ status: "pending_payment", createdAt: { $lt: cutoff } }).limit(100);
    for (const order of stale) {
        try {
            const synced = await syncPayment(order);
            if (synced.status === "pending_payment") {
                await cancelOrder(synced, { note: "Payment was not completed in time", by: "system", restoreCart: true });
            }
        } catch (err) {
            console.error(`Could not expire order ${order.orderNumber}`, err.message);
        }
    }
};

const clearCart = (userId) => Cart.updateOne({ userId }, { $set: { products: [] } });

module.exports = {
    generateOrderNumber,
    reserveStock,
    releaseStock,
    returnItemsToStock,
    createCheckoutSession,
    markPaid,
    cancelOrder,
    syncPayment,
    expireStalePayments,
    clearCart,
    getStripe,
    setStripeClient,
};
