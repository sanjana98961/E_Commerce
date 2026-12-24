// Actions the shopping assistant can take. Each one validates its own input, checks
// sign-in and ownership, and calls the same services the REST API uses. The assistant
// never gets direct database access or arbitrary API calls: only these functions.
const crypto = require("crypto");
const mongoose = require("mongoose");
const Product = require("../../models/Product");
const Category = require("../../models/Category");
const Order = require("../../models/Order");
const User = require("../../models/User");
const ApiError = require("../ApiError");
const config = require("../../config");
const { searchProducts, filterOptions } = require("../productQuery");
const {
    getOrCreateCart, serializeCart, addToCart, setLineQuantity, findLines, computeTotals,
} = require("../cartService");
const { placeOrder, assertCancellable, cancelByRequester } = require("../checkoutService");
const wishlistService = require("../wishlistService");

const CURRENCY = config.currency.toUpperCase();
const PENDING_MINUTES = 5;

// ---------------------------------------------------------------- input checks

class ToolInputError extends Error {}

const isId = (v) => typeof v === "string" && mongoose.isValidObjectId(v) && /^[a-f0-9]{24}$/i.test(v);
const str = (v, name, max, { required = false } = {}) => {
    if (v === undefined || v === null || v === "") {
        if (required) throw new ToolInputError(`${name} is required`);
        return undefined;
    }
    if (typeof v !== "string") throw new ToolInputError(`${name} must be text`);
    const s = v.trim();
    if (s.length > max) throw new ToolInputError(`${name} is too long`);
    return s || undefined;
};
const int = (v, name, min, max, fallback) => {
    if (v === undefined || v === null) return fallback;
    const n = Number(v);
    if (!Number.isInteger(n) || n < min || n > max) throw new ToolInputError(`${name} must be a whole number from ${min} to ${max}`);
    return n;
};
const num = (v, name) => {
    if (v === undefined || v === null) return undefined;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) throw new ToolInputError(`${name} must be a number of 0 or more`);
    return n;
};
const oneOf = (v, name, values, fallback) => {
    if (v === undefined || v === null) return fallback;
    if (!values.includes(v)) throw new ToolInputError(`${name} must be one of: ${values.join(", ")}`);
    return v;
};
const productId = (v) => {
    if (!isId(v)) throw new ToolInputError("product_id must be a product id taken from a tool result");
    return v;
};
const requireLogin = (ctx) => {
    if (!ctx.user) {
        const err = new ToolInputError("login_required");
        err.loginRequired = true;
        throw err;
    }
};

// ---------------------------------------------------------------- formatting

const money = (n) => Math.round(Number(n || 0) * 100) / 100;

// What the model sees about a product (numbered when part of a list).
const productForModel = (p, n) => ({
    ...(n ? { n } : {}),
    product_id: String(p._id),
    title: p.title,
    price: money(p.price),
    in_stock: p.stock > 0,
    stock: p.stock,
    sizes: p.size || [],
    colors: p.color || [],
    categories: p.categories || [],
    ...(p.unitsSold !== undefined ? { units_sold: p.unitsSold } : {}),
    description: (p.desc || "").slice(0, 240),
});

// What the browser shows as a product card.
const productForDisplay = (p) => ({
    _id: String(p._id),
    title: p.title,
    img: p.img,
    price: p.price,
    stock: p.stock,
    size: p.size || [],
    color: p.color || [],
    categories: p.categories || [],
});

const cartForModel = (cart, isGuest) => ({
    lines: cart.items.map((i, idx) => ({
        line: idx + 1,
        product_id: String(i.product._id),
        title: i.product.title,
        size: i.size || null,
        color: i.color || null,
        quantity: i.quantity,
        unit_price: money(i.product.price),
        line_total: money(i.lineTotal),
        available_stock: i.product.stock,
        exceeds_stock: Boolean(i.exceedsStock),
    })),
    item_count: cart.count,
    subtotal: money(cart.subtotal),
    shipping_fee: money(cart.shippingFee),
    total: money(cart.total),
    free_shipping_from: config.freeShippingThreshold,
    currency: CURRENCY,
    ...(isGuest ? { note: "Guest cart (kept on this device). It moves into the account when they sign in." } : {}),
});

// Guest cart lines use the browser cart's own key format ("productId|size|color").
const toGuestCart = (serialized) => ({
    ...serialized,
    _id: undefined,
    items: serialized.items.map((i) => ({ ...i, _id: `${i.product._id}|${i.size || ""}|${i.color || ""}` })),
    shippingFee: 0, // the browser cart shows shipping at checkout
    total: serialized.subtotal,
});

const orderForModel = (o, detailed = false) => ({
    order_number: o.orderNumber || String(o._id),
    order_id: String(o._id),
    placed_on: o.createdAt ? new Date(o.createdAt).toISOString().slice(0, 10) : null,
    status: o.status,
    payment_method: o.paymentMethod || null,
    payment_status: o.paymentStatus || null,
    total: money(o.amount),
    currency: (o.currency || config.currency).toUpperCase(),
    items: (o.items?.length ? o.items : []).map((i) => ({ title: i.title, quantity: i.quantity, size: i.size || null, color: i.color || null, price: money(i.price) })),
    ...(detailed ? {
        ship_to: o.address ? { name: o.address.fullName, city: o.address.city, postal_code: o.address.postalCode } : null,
        history: (o.statusHistory || []).map((h) => ({ status: h.status, note: h.note || "", at: h.at || h.createdAt || null })),
    } : {}),
});

// Size/colour as the shopper said it ("medium", "BLACK") matched to the product's own option.
const matchOption = (options, wanted) => {
    if (!wanted) return undefined;
    const list = (options || []).filter(Boolean);
    const w = String(wanted).trim().toLowerCase();
    const aliases = { small: "s", medium: "m", large: "l", "extra large": "xl", "extra small": "xs" };
    return list.find((o) => o.toLowerCase() === w) || list.find((o) => o.toLowerCase() === aliases[w]) || wanted;
};

// ---------------------------------------------------------------- cart access

// The signed-in user's saved cart, or the guest's browser cart (validated, never saved).
const loadCart = async (ctx) => (ctx.user ? getOrCreateCart(ctx.user.id) : ctx.guestCart);

const saveCart = async (ctx, cart) => {
    if (ctx.user) {
        await cart.save();
        const serialized = await serializeCart(cart);
        ctx.effects.cart = serialized;
        return serialized;
    }
    const serialized = await serializeCart(cart, { persist: false });
    ctx.guestCart = cart;
    ctx.effects.guestCart = toGuestCart(serialized);
    return serialized;
};

const currentCart = async (ctx) => {
    const cart = await loadCart(ctx);
    return serializeCart(cart, { persist: Boolean(ctx.user) });
};

// The cart line(s) a request refers to; asks for size/colour when it's ambiguous.
const pickLines = (cart, input, { allowMany = false } = {}) => {
    const lines = findLines(cart, productId(input.product_id), { size: str(input.size, "size", 40), color: str(input.color, "color", 40) });
    if (!lines.length) throw new ToolInputError("That product (with those options) is not in the cart. Call get_cart to see what is in it.");
    if (lines.length > 1 && !allowMany) {
        throw new ToolInputError(`The cart has this product in ${lines.length} variants (${lines.map((l) => [l.size, l.color].filter(Boolean).join("/") || "default").join(", ")}). Ask which one.`);
    }
    return lines;
};

// ---------------------------------------------------------------- confirmations

const requestConfirmation = (ctx, tool, input, summary) => {
    const id = crypto.randomBytes(4).toString("hex");
    ctx.conv.pending = {
        id,
        tool,
        input,
        summary,
        turn: ctx.conv.turn,
        expiresAt: new Date(Date.now() + PENDING_MINUTES * 60 * 1000),
    };
    ctx.effects.confirmation = { actionId: id, summary };
    return {
        status: "confirmation_required",
        action_id: id,
        summary,
        instruction: "Nothing has been done yet. Tell the user exactly what will happen and ask them to confirm (they can say yes/no or tap the buttons). Do not say it is done.",
    };
};

const defaultAddress = (user, addressId) => {
    if (addressId) return user.addresses.id(addressId) || null;
    return user.addresses.find((a) => a.isDefault) || user.addresses[0] || null;
};

// The sensitive actions, run only after the user confirmed.
const SENSITIVE = {
    clear_cart: {
        async prepare(ctx) {
            const cart = await currentCart(ctx);
            if (!cart.items.length) throw new ToolInputError("The cart is already empty.");
            return { input: {}, summary: `Remove all ${cart.count} item(s) from the cart` };
        },
        async run(ctx) {
            const cart = await loadCart(ctx);
            cart.products = [];
            const after = await saveCart(ctx, cart);
            return { done: true, cart: cartForModel(after, !ctx.user) };
        },
    },
    place_order: {
        async prepare(ctx, input) {
            requireLogin(ctx);
            const paymentMethod = oneOf(input.payment_method, "payment_method", ["cod", "card"], "cod");
            if (paymentMethod === "card") {
                return {
                    immediate: {
                        error: "card_payment_needs_checkout_page",
                        instruction: "Card payments are completed on the secure checkout page. Offer to open it (navigate_to_page with page \"checkout\").",
                        card_enabled: config.stripeEnabled,
                    },
                };
            }
            const addressId = input.address_id === undefined || input.address_id === null ? undefined : input.address_id;
            if (addressId !== undefined && !isId(addressId)) throw new ToolInputError("address_id must come from get_user_profile");
            const user = await User.findById(ctx.user.id);
            const address = user && defaultAddress(user, addressId);
            if (!address) {
                return {
                    immediate: {
                        error: "no_saved_address",
                        instruction: "The user has no saved delivery address. Offer to open the checkout page, where they can add one.",
                    },
                };
            }
            const cart = await currentCart(ctx);
            if (!cart.items.length) throw new ToolInputError("The cart is empty.");
            if (cart.hasStockIssues) throw new ToolInputError("Some cart items exceed available stock. The user must reduce them first (see get_cart).");
            return {
                input: { address_id: String(address._id), expected_total: cart.total },
                summary: `Place a Cash on Delivery order for ${cart.count} item(s), total ${CURRENCY} ${money(cart.total)}, delivered to ${address.fullName}, ${address.city} ${address.postalCode}`,
            };
        },
        async run(ctx, input) {
            requireLogin(ctx);
            // The cart may have changed since the user confirmed: then confirm again.
            const cart = await currentCart(ctx);
            if (money(cart.total) !== money(input.expected_total)) {
                throw new ToolInputError(`The cart total changed (now ${CURRENCY} ${money(cart.total)}). Ask the user to confirm again with place_order.`);
            }
            const { order } = await placeOrder(ctx.user.id, { paymentMethod: "cod", addressId: input.address_id });
            ctx.effects.cart = await serializeCart(await getOrCreateCart(ctx.user.id));
            ctx.effects.navigate = `/order-confirmation/${order._id}`;
            return { done: true, order: orderForModel(order) };
        },
    },
    cancel_order: {
        async prepare(ctx, input) {
            requireLogin(ctx);
            const order = await findOwnOrder(ctx, input.order_number);
            await assertCancellable(order, ctx.user);
            const reason = str(input.reason, "reason", 200);
            const refundNote = order.paymentStatus === "paid" ? " The card payment will be refunded." : "";
            return {
                input: { order_id: String(order._id), reason },
                summary: `Cancel order ${order.orderNumber || order._id} (${CURRENCY} ${money(order.amount)}).${refundNote}`,
            };
        },
        async run(ctx, input) {
            requireLogin(ctx);
            const order = await Order.findOne({ _id: input.order_id, userId: ctx.user.id });
            if (!order) throw new ToolInputError("Order not found.");
            const cancelled = await cancelByRequester(order, ctx.user, input.reason);
            if (cancelled.status === "pending_payment" || order.paymentMethod === "card") {
                ctx.effects.cart = await serializeCart(await getOrCreateCart(ctx.user.id));
            }
            return { done: true, order: orderForModel(cancelled) };
        },
    },
};

// ---------------------------------------------------------------- orders

const findOwnOrder = async (ctx, ref) => {
    const value = str(ref, "order_number", 40, { required: true });
    const query = isId(value) ? { _id: value } : { orderNumber: value.toUpperCase() };
    const order = await Order.findOne({ ...query, userId: ctx.user.id }); // ownership check
    if (!order) throw new ToolInputError("No order with that number was found on this account.");
    return order;
};

// ---------------------------------------------------------------- tool table

const TOOLS = {
    search_products: {
        description: "Search the store's real catalogue. Use for any request to find, show, filter, sort or recommend products, including follow-ups that narrow earlier results (repeat the earlier filters plus the new one). Results are numbered; the app shows them as cards. Never mention products that are not in a result.",
        schema: {
            query: { type: "string", description: "Words to match in the name, brand, description, category or colour (e.g. \"puma shoes\", \"jacket\"). Translate Hindi words to English (joote -> shoes)." },
            category: { type: "string", description: "Category slug from list_categories (e.g. \"shoes\")." },
            color: { type: "string" },
            size: { type: "string" },
            min_price: { type: "number" },
            max_price: { type: "number", description: "\"under 2000\" / \"2000 ke andar\" -> 2000" },
            in_stock_only: { type: "boolean" },
            sort: { type: "string", enum: ["newest", "price_asc", "price_desc", "popular", "name"], description: "popular = most units sold. cheapest -> price_asc." },
            limit: { type: "integer", minimum: 1, maximum: 10, description: "Default 6." },
        },
        async run(ctx, input) {
            const q = {
                search: str(input.query, "query", 100),
                color: str(input.color, "color", 40),
                size: str(input.size, "size", 40),
                minPrice: num(input.min_price, "min_price"),
                maxPrice: num(input.max_price, "max_price"),
                inStock: input.in_stock_only === true,
                sort: oneOf(input.sort, "sort", ["newest", "price_asc", "price_desc", "popular", "name"], "newest"),
                limit: int(input.limit, "limit", 1, 10, 6),
            };
            const category = str(input.category, "category", 60);
            if (category) {
                const found = await Category.findOne({
                    $or: [{ slug: category.toLowerCase() }, { name: new RegExp(`^${category.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") }],
                });
                if (found) q.category = found.slug;
                else q.search = [q.search, category].filter(Boolean).join(" "); // not a category: search for it
            }
            const result = await searchProducts(q, { defaultLimit: 6, maxLimit: 10 });
            ctx.conv.shown = result.products.map((p) => p._id);
            ctx.effects.products = result.products.map(productForDisplay);

            // The same search on the shop page, for "show all".
            const params = new URLSearchParams();
            if (q.search) params.set("search", q.search);
            if (q.color) params.set("color", q.color);
            if (q.size) params.set("size", q.size);
            if (q.minPrice !== undefined) params.set("minPrice", String(q.minPrice));
            if (q.maxPrice !== undefined) params.set("maxPrice", String(q.maxPrice));
            if (q.inStock) params.set("inStock", "true");
            if (q.sort !== "newest") params.set("sort", q.sort);
            const qs = params.toString();
            ctx.effects.resultsPath = `/productlist${q.category ? `/${q.category}` : ""}${qs ? `?${qs}` : ""}`;

            return {
                total_matches: result.total,
                showing: result.products.length,
                filters_used: { ...q, category: q.category || null },
                results: result.products.map((p, i) => productForModel(p, i + 1)),
                ...(result.total === 0 ? { note: "Nothing matches. Say so, and suggest loosening a filter. Do not invent products." } : {}),
                ratings_available: false,
            };
        },
    },

    get_product_details: {
        description: "Full, current details of one product (price, stock, sizes, colours, description). Use for questions about a product, availability, or before comparing products.",
        schema: { product_id: { type: "string" } },
        required: ["product_id"],
        async run(ctx, input) {
            const product = await Product.findById(productId(input.product_id));
            if (!product) return { error: "This product is no longer available." };
            ctx.conv.focus = product._id;
            ctx.effects.products = [productForDisplay(product)];
            return { product: productForModel(product), page: `/product/${product._id}` };
        },
    },

    list_categories: {
        description: "The store's categories with how many products each has.",
        schema: {},
        async run() {
            const [categories, counts] = await Promise.all([
                Category.find().sort({ name: 1 }).lean(),
                Product.aggregate([{ $unwind: "$categories" }, { $group: { _id: "$categories", n: { $sum: 1 } } }]),
            ]);
            const byslug = Object.fromEntries(counts.map((c) => [c._id, c.n]));
            return { categories: categories.map((c) => ({ name: c.name, slug: c.slug, product_count: byslug[c.slug] || 0 })) };
        },
    },

    get_filter_options: {
        description: "Colours, sizes and price range that exist in the catalogue (optionally within a category). Use when the user asks what options are available.",
        schema: { category: { type: "string" } },
        async run(ctx, input) {
            return { ...(await filterOptions(str(input.category, "category", 60))), currency: CURRENCY };
        },
    },

    get_cart: {
        description: "The current cart: numbered lines, quantities, prices, subtotal, shipping and total. Use for \"show my cart\", \"what's my total\", or to find which product a cart reference means.",
        schema: {},
        async run(ctx) {
            return cartForModel(await currentCart(ctx), !ctx.user);
        },
    },

    add_to_cart: {
        description: "Add a product to the cart (works for guests and signed-in users). If the product has several sizes or colours, the user must choose; ask them rather than guessing.",
        schema: {
            product_id: { type: "string" },
            quantity: { type: "integer", minimum: 1, maximum: 20, description: "Default 1." },
            size: { type: "string" },
            color: { type: "string" },
        },
        required: ["product_id"],
        mutates: true,
        async run(ctx, input) {
            const id = productId(input.product_id);
            const quantity = int(input.quantity, "quantity", 1, 20, 1);
            const product = await Product.findById(id).select("title size color stock price");
            if (!product) return { error: "This product is no longer available." };
            const cart = await loadCart(ctx);
            try {
                await addToCart(cart, {
                    productId: id,
                    quantity,
                    size: matchOption(product.size, str(input.size, "size", 40)),
                    color: matchOption(product.color, str(input.color, "color", 40)),
                });
            } catch (err) {
                if (!(err instanceof ApiError)) throw err;
                return { error: err.message, available_sizes: product.size, available_colors: product.color, stock: product.stock };
            }
            ctx.conv.focus = product._id;
            const after = await saveCart(ctx, cart);
            return { done: true, added: { title: product.title, quantity }, cart: cartForModel(after, !ctx.user) };
        },
    },

    update_cart_quantity: {
        description: "Change how many of a cart item there are. Give either quantity (the new total) or change (+1 = one more, -1 = one fewer). Going to 0 removes it.",
        schema: {
            product_id: { type: "string" },
            size: { type: "string", description: "Only needed if the cart has this product in several variants." },
            color: { type: "string" },
            quantity: { type: "integer", minimum: 0, maximum: 100 },
            change: { type: "integer", minimum: -100, maximum: 100 },
        },
        required: ["product_id"],
        mutates: true,
        async run(ctx, input) {
            const cart = await loadCart(ctx);
            const [line] = pickLines(cart, input);
            const hasQty = input.quantity !== undefined && input.quantity !== null;
            const hasChange = input.change !== undefined && input.change !== null;
            if (hasQty === hasChange) throw new ToolInputError("Give exactly one of quantity or change.");
            const next = hasQty ? int(input.quantity, "quantity", 0, 100) : line.quantity + int(input.change, "change", -100, 100);
            if (next <= 0) {
                cart.products.pull({ _id: line._id });
            } else {
                try {
                    await setLineQuantity(cart, line, next);
                } catch (err) {
                    if (!(err instanceof ApiError)) throw err;
                    return { error: err.message };
                }
            }
            const after = await saveCart(ctx, cart);
            return { done: true, new_quantity: Math.max(0, next), cart: cartForModel(after, !ctx.user) };
        },
    },

    remove_from_cart: {
        description: "Remove a product from the cart. Without size/colour, removes every variant of that product.",
        schema: { product_id: { type: "string" }, size: { type: "string" }, color: { type: "string" } },
        required: ["product_id"],
        mutates: true,
        async run(ctx, input) {
            const cart = await loadCart(ctx);
            const lines = pickLines(cart, input, { allowMany: true });
            lines.forEach((l) => cart.products.pull({ _id: l._id }));
            const after = await saveCart(ctx, cart);
            return { done: true, removed_lines: lines.length, cart: cartForModel(after, !ctx.user) };
        },
    },

    clear_cart: {
        description: "Empty the whole cart. Needs the user's confirmation: this only asks; it does not clear anything by itself.",
        schema: {},
        mutates: true,
        sensitive: true,
    },

    place_order: {
        description: "Place an order for everything in the cart with Cash on Delivery, to the user's default (or chosen) saved address. Needs the user's confirmation: this only asks. Card payments must be done on the checkout page.",
        schema: {
            payment_method: { type: "string", enum: ["cod", "card"] },
            address_id: { type: "string", description: "A saved address id from get_user_profile; default address if omitted." },
        },
        mutates: true,
        sensitive: true,
    },

    cancel_order: {
        description: "Cancel one of the user's orders (only before it ships). Needs the user's confirmation: this only asks.",
        schema: { order_number: { type: "string", description: "e.g. ORD-20261224-7F3K9Q" }, reason: { type: "string" } },
        required: ["order_number"],
        mutates: true,
        sensitive: true,
    },

    confirm_pending_action: {
        description: "Carry out or cancel the action that is waiting for confirmation, after the user answered in a NEW message (\"yes\", \"haan\", \"go ahead\", tapped Confirm; or \"no\", tapped Cancel). Never call this in the same turn the confirmation was requested.",
        schema: {
            action_id: { type: "string" },
            decision: { type: "string", enum: ["confirm", "cancel"] },
        },
        required: ["action_id", "decision"],
        mutates: true,
        async run(ctx, input) {
            const pending = ctx.conv.pending;
            const decision = oneOf(input.decision, "decision", ["confirm", "cancel"]);
            if (!pending || pending.id !== input.action_id) return { error: "There is no action waiting for confirmation with that id." };
            if (pending.turn >= ctx.conv.turn) {
                return { error: "The user has not answered yet. Ask them to confirm, then wait for their reply." };
            }
            ctx.conv.pending = null;
            ctx.effects.confirmationResolved = pending.id;
            if (new Date(pending.expiresAt) < new Date()) return { error: "That confirmation expired. Ask again if the user still wants it." };
            if (decision === "cancel") return { done: true, cancelled: pending.summary };
            return SENSITIVE[pending.tool].run(ctx, pending.input || {});
        },
    },

    get_order_history: {
        description: "The signed-in user's recent orders, newest first.",
        schema: {
            limit: { type: "integer", minimum: 1, maximum: 10 },
            status: { type: "string", enum: ["pending_payment", "placed", "processing", "shipped", "delivered", "cancelled"] },
        },
        async run(ctx, input) {
            requireLogin(ctx);
            const filter = { userId: ctx.user.id };
            const status = oneOf(input.status, "status", ["pending_payment", "placed", "processing", "shipped", "delivered", "cancelled"], undefined);
            if (status) filter.status = status;
            const limit = int(input.limit, "limit", 1, 10, 5);
            const [orders, total] = await Promise.all([
                Order.find(filter).sort({ createdAt: -1 }).limit(limit),
                Order.countDocuments(filter),
            ]);
            return { total_orders: total, orders: orders.map((o) => orderForModel(o)) };
        },
    },

    get_order_status: {
        description: "Status, tracking history and items of one of the user's orders.",
        schema: { order_number: { type: "string" } },
        required: ["order_number"],
        async run(ctx, input) {
            requireLogin(ctx);
            const order = await findOwnOrder(ctx, input.order_number);
            return { order: orderForModel(order, true), page: `/orders/${order._id}` };
        },
    },

    get_user_profile: {
        description: "The signed-in user's name, email and saved delivery addresses.",
        schema: {},
        async run(ctx) {
            requireLogin(ctx);
            const user = await User.findById(ctx.user.id);
            if (!user) throw new ToolInputError("login_required");
            return {
                name: [user.firstName, user.lastName].filter(Boolean).join(" ") || user.username,
                username: user.username,
                email: user.email,
                saved_addresses: user.addresses.map((a) => ({
                    address_id: String(a._id), name: a.fullName, city: a.city, postal_code: a.postalCode, is_default: Boolean(a.isDefault),
                })),
                wishlist_items: user.wishlist?.length || 0,
            };
        },
    },

    get_store_info: {
        description: "Store policies: currency, shipping fee and free-shipping threshold, payment methods, cancellation rules. Use for shipping, delivery and payment questions.",
        schema: {},
        async run() {
            return {
                store_name: config.storeName,
                currency: CURRENCY,
                shipping_fee: config.shippingFee,
                free_shipping_from: config.freeShippingThreshold,
                payment_methods: ["Cash on Delivery", ...(config.stripeEnabled ? ["Card (on the checkout page)"] : [])],
                cancellation: "Orders can be cancelled from My Orders until they ship. Paid card orders are refunded automatically.",
                delivery_time: "Not published by the store. Do not promise a delivery date; the order page shows tracking updates.",
                returns: "No returns policy is published. Do not invent one.",
            };
        },
    },

    navigate_to_page: {
        description: "Open a page of the app. Use when the user asks to go somewhere, to log in or sign up (the forms are there; never ask for a password in chat), to see all search results, or to check out.",
        schema: {
            page: {
                type: "string",
                enum: ["home", "shop", "category", "search", "product", "cart", "checkout", "orders", "order_details", "wishlist", "profile", "login", "register"],
            },
            category: { type: "string", description: "Slug, for page=category" },
            search: { type: "string", description: "For page=search" },
            product_id: { type: "string", description: "For page=product" },
            order_number: { type: "string", description: "For page=order_details" },
        },
        required: ["page"],
        async run(ctx, input) {
            const page = oneOf(input.page, "page", this.schema.page.enum);
            const needsLogin = ["checkout", "orders", "order_details", "wishlist", "profile"];
            if (needsLogin.includes(page) && !ctx.user) {
                ctx.effects.navigate = "/signin";
                return { done: true, path: "/signin", note: "That page needs sign-in, so the login page is opening instead." };
            }
            if (["login", "register"].includes(page) && ctx.user) return { error: "The user is already signed in." };
            let path;
            switch (page) {
                case "home": path = "/"; break;
                case "shop": path = "/productlist"; break;
                case "cart": path = "/cart"; break;
                case "checkout": path = "/checkout"; break;
                case "orders": path = "/orders"; break;
                case "wishlist": path = "/wishlist"; break;
                case "profile": path = "/profile"; break;
                case "login": path = "/signin"; break;
                case "register": path = "/register"; break;
                case "category": {
                    const slug = str(input.category, "category", 60, { required: true }).toLowerCase();
                    if (!(await Category.exists({ slug }))) return { error: "Unknown category. Call list_categories." };
                    path = `/productlist/${slug}`;
                    break;
                }
                case "search": path = `/productlist?search=${encodeURIComponent(str(input.search, "search", 100, { required: true }))}`; break;
                case "product": {
                    const id = productId(input.product_id);
                    if (!(await Product.exists({ _id: id }))) return { error: "This product is no longer available." };
                    path = `/product/${id}`;
                    break;
                }
                case "order_details": {
                    const order = await findOwnOrder(ctx, input.order_number);
                    path = `/orders/${order._id}`;
                    break;
                }
                default: throw new ToolInputError("Unknown page");
            }
            ctx.effects.navigate = path;
            return { done: true, path };
        },
    },

    get_wishlist: {
        description: "The signed-in user's wishlist (saved products).",
        schema: {},
        async run(ctx) {
            requireLogin(ctx);
            const items = await wishlistService.loadWishlist(ctx.user.id);
            ctx.conv.shown = items.map((p) => p._id);
            ctx.effects.products = items.map(productForDisplay);
            return { count: items.length, results: items.map((p, i) => productForModel(p, i + 1)) };
        },
    },

    add_to_wishlist: {
        description: "Save a product to the signed-in user's wishlist.",
        schema: { product_id: { type: "string" } },
        required: ["product_id"],
        mutates: true,
        async run(ctx, input) {
            requireLogin(ctx);
            const id = productId(input.product_id);
            const items = await wishlistService.addToWishlist(ctx.user.id, id);
            ctx.conv.focus = id;
            ctx.effects.wishlist = items.map(productForDisplay);
            return { done: true, count: items.length };
        },
    },

    remove_from_wishlist: {
        description: "Remove a product from the signed-in user's wishlist.",
        schema: { product_id: { type: "string" } },
        required: ["product_id"],
        mutates: true,
        async run(ctx, input) {
            requireLogin(ctx);
            const id = productId(input.product_id);
            const before = await wishlistService.loadWishlist(ctx.user.id);
            if (!before.some((p) => String(p._id) === id)) return { error: "That product is not in the wishlist." };
            const items = await wishlistService.removeFromWishlist(ctx.user.id, id);
            ctx.effects.wishlist = items.map(productForDisplay);
            return { done: true, count: items.length };
        },
    },

    move_wishlist_to_cart: {
        description: "Move a wishlist product into the cart (size/colour needed if it has several).",
        schema: { product_id: { type: "string" }, size: { type: "string" }, color: { type: "string" } },
        required: ["product_id"],
        mutates: true,
        async run(ctx, input) {
            requireLogin(ctx);
            const id = productId(input.product_id);
            const product = await Product.findById(id).select("title size color stock");
            if (!product) return { error: "This product is no longer available." };
            try {
                const { wishlist, cart } = await wishlistService.moveToCart(ctx.user.id, id, {
                    size: matchOption(product.size, str(input.size, "size", 40)),
                    color: matchOption(product.color, str(input.color, "color", 40)),
                });
                ctx.effects.wishlist = wishlist.map(productForDisplay);
                ctx.effects.cart = cart;
                return { done: true, moved: product.title, cart: cartForModel(cart, false) };
            } catch (err) {
                if (!(err instanceof ApiError)) throw err;
                return { error: err.message, available_sizes: product.size, available_colors: product.color };
            }
        },
    },

    log_out: {
        description: "Sign the user out on this device.",
        schema: {},
        mutates: true,
        async run(ctx) {
            requireLogin(ctx);
            ctx.effects.logout = true;
            return { done: true, note: "The app signs the user out as soon as this reply is shown." };
        },
    },
};

// Runs one tool call. Returns { content, isError }.
const executeTool = async (ctx, name, rawInput) => {
    const tool = TOOLS[name];
    if (!tool) return { content: { error: `Unknown tool ${name}` }, isError: true };
    const input = rawInput && typeof rawInput === "object" && !Array.isArray(rawInput) ? rawInput : {};
    const unknown = Object.keys(input).filter((k) => !(k in tool.schema));
    if (unknown.length) return { content: { error: `Unknown argument(s): ${unknown.join(", ")}` }, isError: true };

    // The same change asked twice in one turn is done once.
    const key = tool.mutates ? `${name}:${JSON.stringify(input)}` : null;
    if (key && ctx.done.has(key)) return { content: { ...ctx.done.get(key), note: "Duplicate call: this was already done once in this turn and was not repeated." }, isError: false };

    try {
        let content;
        if (tool.sensitive) {
            const prepared = await SENSITIVE[name].prepare(ctx, input);
            content = prepared.immediate || requestConfirmation(ctx, name, prepared.input, prepared.summary);
        } else {
            content = await tool.run.call(tool, ctx, input);
        }
        if (key) ctx.done.set(key, content);
        return { content, isError: Boolean(content.error) };
    } catch (err) {
        if (err.loginRequired) {
            return {
                content: { error: "login_required", instruction: "The user must sign in first. Offer to open the login page (navigate_to_page page \"login\")." },
                isError: true,
            };
        }
        if (err instanceof ToolInputError || err instanceof ApiError) return { content: { error: err.message }, isError: true };
        throw err; // unexpected: let the caller log it
    }
};

module.exports = { TOOLS, executeTool, productForDisplay, cartForModel, toGuestCart, ToolInputError, computeTotals };
