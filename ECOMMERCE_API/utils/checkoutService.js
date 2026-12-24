// Placing and cancelling orders on behalf of a customer. Used by the order routes
// and by the shopping assistant, so both follow exactly the same rules.
const mongoose = require("mongoose");
const Order = require("../models/Order");
const User = require("../models/User");
const ApiError = require("./ApiError");
const config = require("../config");
const { assertObjectId } = require("./validate");
const { getOrCreateCart, serializeCart } = require("./cartService");
const {
    generateOrderNumber, reserveStock, returnItemsToStock, createCheckoutSession, cancelOrder, syncPayment, clearCart,
} = require("./orderService");

const ADDRESS_FIELDS = ["fullName", "phone", "line1", "line2", "city", "state", "postalCode", "country"];
// Statuses a customer may still cancel from (before the order ships).
const CUSTOMER_CANCELLABLE = ["pending_payment", "placed", "pending", "processing"];

const pick = (obj = {}, keys) => Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));

// Picks a saved address (addressId) or validates a new one (address).
const resolveAddress = async (user, { addressId, address, saveAddress }) => {
    if (addressId) {
        assertObjectId(addressId, "address id");
        const saved = user.addresses.id(addressId);
        if (!saved) throw ApiError.badRequest("Selected address was not found");
        return pick(saved.toObject(), ADDRESS_FIELDS);
    }
    if (!address || typeof address !== "object") throw ApiError.badRequest("Please add a shipping address");
    // Validate against the address schema on its own (a parentless subdocument would throw instead).
    const candidate = new mongoose.Document(pick(address, ADDRESS_FIELDS), User.schema.path("addresses").schema);
    const err = candidate.validateSync();
    if (err) {
        const details = Object.fromEntries(Object.entries(err.errors).map(([k, v]) => [k, v.message]));
        throw ApiError.badRequest(Object.values(details)[0], details);
    }
    const clean = pick(candidate.toObject(), ADDRESS_FIELDS);
    if (saveAddress && user.addresses.length < 10) {
        user.addresses.push({ ...clean, isDefault: user.addresses.length === 0 });
        await user.save();
    }
    return clean;
};

// Creates an order from the user's cart. Items, prices and totals come from the cart and
// the database, never from the request. Returns { order, checkoutUrl } (checkoutUrl for card).
const placeOrder = async (userId, { paymentMethod = "cod", addressId, address, saveAddress } = {}) => {
    if (!["cod", "card"].includes(paymentMethod)) throw ApiError.badRequest("Choose a payment method");
    if (paymentMethod === "card" && !config.stripeEnabled) {
        throw ApiError.badRequest("Card payments are not available right now. Please choose Cash on Delivery.");
    }

    const user = await User.findById(userId);
    if (!user) throw ApiError.unauthorized();
    const shipTo = await resolveAddress(user, { addressId, address, saveAddress });

    const cart = await serializeCart(await getOrCreateCart(userId));
    if (!cart.items.length) throw ApiError.badRequest("Your cart is empty");
    if (cart.hasStockIssues) throw ApiError.conflict("Some items in your cart exceed available stock. Please update your cart.");

    const items = cart.items.map((i) => ({
        productId: i.product._id,
        title: i.product.title,
        img: i.product.img,
        price: i.product.price,
        quantity: i.quantity,
        size: i.size,
        color: i.color,
    }));

    await reserveStock(items);

    const isCard = paymentMethod === "card";
    const status = isCard ? "pending_payment" : "placed";
    let order;
    try {
        for (let attempt = 0; !order; attempt++) {
            try {
                order = await Order.create({
                    orderNumber: generateOrderNumber(),
                    userId,
                    items,
                    subtotal: cart.subtotal,
                    shippingFee: cart.shippingFee,
                    amount: cart.total,
                    currency: config.currency,
                    address: shipTo,
                    paymentMethod,
                    paymentStatus: "unpaid",
                    status,
                    statusHistory: [{ status, note: isCard ? "Waiting for card payment" : "Order placed (Cash on Delivery)" }],
                });
            } catch (err) {
                if (err.code === 11000 && err.keyPattern?.orderNumber && attempt < 4) continue; // retry on id clash
                throw err;
            }
        }
    } catch (err) {
        await returnItemsToStock(items); // the order was never saved: give its stock back
        throw err;
    }

    // The cart becomes the order. If a card payment is abandoned, cancelling puts the items back.
    await clearCart(userId);

    let checkoutUrl = null;
    if (isCard) {
        try {
            checkoutUrl = await createCheckoutSession(order, user.email);
        } catch (err) {
            await cancelOrder(order, { note: "Payment could not be started", by: "system", restoreCart: true });
            if (err instanceof ApiError) throw err;
            console.error("Stripe session failed", err);
            throw new ApiError(502, "We couldn't start the card payment. Your cart has been restored; please try again.");
        }
    }
    return { order, checkoutUrl };
};

// Checks that a customer may still cancel the order (status, and a last-moment payment).
// Returns the synced order; throws if it can't be cancelled.
const assertCancellable = async (order, requester) => {
    if (order.status === "cancelled") throw ApiError.badRequest("This order is already cancelled");
    const synced = await syncPayment(order); // a payment may have just gone through
    const isOwner = synced.userId === requester.id;
    if ((!requester.isAdmin || isOwner) && synced.status !== "cancelled" && !CUSTOMER_CANCELLABLE.includes(synced.status)) {
        throw ApiError.badRequest("This order has already shipped and can't be cancelled");
    }
    return synced;
};

// Cancels an order for its owner (before shipping) or an admin.
const cancelByRequester = async (order, requester, reason = "") => {
    const synced = await assertCancellable(order, requester);
    if (synced.status === "cancelled") return synced; // the payment check expired it
    const isOwner = synced.userId === requester.id;
    const why = typeof reason === "string" ? reason.trim().slice(0, 200) : "";
    return cancelOrder(synced, {
        note: why ? `Cancelled: ${why}` : "",
        by: isOwner ? "customer" : "admin",
        restoreCart: isOwner && synced.status === "pending_payment",
    });
};

module.exports = { ADDRESS_FIELDS, CUSTOMER_CANCELLABLE, resolveAddress, placeOrder, assertCancellable, cancelByRequester };
