const Cart = require("../models/Cart");
const Product = require("../models/Product");
const ApiError = require("./ApiError");
const config = require("../config");

const PRODUCT_FIELDS = "title img price stock size color categories";

const round2 = (n) => Math.round(n * 100) / 100;

const computeTotals = (subtotal) => {
    const shippingFee = subtotal === 0 || subtotal >= config.freeShippingThreshold ? 0 : config.shippingFee;
    return { subtotal: round2(subtotal), shippingFee, total: round2(subtotal + shippingFee) };
};

const getOrCreateCart = async (userId) => {
    // Upsert avoids creating two carts when two requests arrive at once.
    return Cart.findOneAndUpdate(
        { userId },
        { $setOnInsert: { userId, products: [] } },
        { new: true, upsert: true }
    );
};

// Picks the size/colour for a cart line. A product with exactly one option gets it
// automatically; with several, the customer must choose.
const resolveOption = (options, chosen, label) => {
    const list = (options || []).filter(Boolean);
    const value = typeof chosen === "string" ? chosen.trim() : "";
    if (!list.length) return "";
    if (value) {
        if (!list.includes(value)) throw ApiError.badRequest(`${label} "${value}" is not available for this product`);
        return value;
    }
    if (list.length === 1) return list[0];
    throw ApiError.badRequest(`Please select a ${label.toLowerCase()}`);
};

// Returns the cart with current product data, prices and totals. Lines whose product
// was deleted are dropped. Lines asking for more than is in stock are flagged.
// `persist: false` is for guest carts, which only exist in the browser.
const serializeCart = async (cart, { persist = true } = {}) => {
    await cart.populate({ path: "products.productId", select: PRODUCT_FIELDS });

    const before = cart.products.length;
    cart.products = cart.products.filter((line) => line.productId);
    if (persist && cart.products.length !== before) await cart.save();

    const items = cart.products.map((line) => {
        const p = line.productId;
        return {
            _id: line._id,
            product: {
                _id: p._id,
                title: p.title,
                img: p.img,
                price: p.price,
                stock: p.stock,
                inStock: p.stock > 0,
                size: p.size,
                color: p.color,
            },
            quantity: line.quantity,
            size: line.size,
            color: line.color,
            lineTotal: round2(p.price * line.quantity),
        };
    });

    // Stock is per product, so compare the product's total across all its lines.
    const qtyByProduct = {};
    items.forEach((i) => { qtyByProduct[i.product._id] = (qtyByProduct[i.product._id] || 0) + i.quantity; });
    items.forEach((i) => { i.exceedsStock = qtyByProduct[i.product._id] > i.product.stock; });

    const subtotal = items.reduce((s, i) => s + i.lineTotal, 0);
    return {
        _id: cart._id,
        items,
        count: items.reduce((s, i) => s + i.quantity, 0),
        ...computeTotals(subtotal),
        freeShippingThreshold: config.freeShippingThreshold,
        hasStockIssues: items.some((i) => i.exceedsStock),
    };
};

// Adds `quantity` of a product to the cart, merging with an identical line.
// `clamp` (used when merging a guest cart) lowers the quantity to what is available
// instead of failing.
const addToCart = async (cart, { productId, quantity = 1, size, color }, { clamp = false } = {}) => {
    const qty = Number(quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > 100) throw ApiError.badRequest("Quantity must be a whole number between 1 and 100");

    const product = await Product.findById(productId).select(PRODUCT_FIELDS);
    if (!product) throw ApiError.notFound("This product is no longer available");
    if (product.stock <= 0) throw ApiError.conflict(`${product.title} is out of stock`);

    const chosenSize = resolveOption(product.size, size, "Size");
    const chosenColor = resolveOption(product.color, color, "Color");

    const inCart = cart.products
        .filter((l) => String(l.productId?._id || l.productId) === String(product._id))
        .reduce((s, l) => s + l.quantity, 0);
    let addQty = qty;
    if (inCart + addQty > product.stock) {
        if (!clamp) {
            const left = Math.max(0, product.stock - inCart);
            throw ApiError.conflict(left > 0
                ? `Only ${left} more of ${product.title} can be added (${product.stock} in stock)`
                : `You already have all ${product.stock} available ${product.title} in your cart`);
        }
        addQty = product.stock - inCart;
        if (addQty <= 0) return;
    }

    const existing = cart.products.find((l) =>
        String(l.productId?._id || l.productId) === String(product._id) && l.size === chosenSize && l.color === chosenColor);
    if (existing) existing.quantity += addQty;
    else cart.products.push({ productId: product._id, quantity: addQty, size: chosenSize, color: chosenColor });
};

const lineProductId = (line) => String(line.productId?._id || line.productId);

// Sets a line's quantity, checking stock across all lines of the same product.
const setLineQuantity = async (cart, line, quantity) => {
    const qty = Number(quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > 100) {
        throw ApiError.badRequest("Quantity must be a whole number between 1 and 100");
    }
    const product = await Product.findById(lineProductId(line)).select("title stock");
    if (!product) throw ApiError.notFound("This product is no longer available");
    const otherLines = cart.products
        .filter((l) => lineProductId(l) === lineProductId(line) && String(l._id) !== String(line._id))
        .reduce((s, l) => s + l.quantity, 0);
    if (otherLines + qty > product.stock) {
        throw ApiError.conflict(`Only ${product.stock} of ${product.title} in stock`);
    }
    line.quantity = qty;
};

// Finds the cart lines for a product, optionally narrowed by size/colour (case-insensitive).
const findLines = (cart, productId, { size, color } = {}) => {
    const same = (a, b) => !b || String(a || "").toLowerCase() === String(b).toLowerCase();
    return cart.products.filter((l) => lineProductId(l) === String(productId) && same(l.size, size) && same(l.color, color));
};

// An unsaved cart built from a guest's browser cart: [{ productId, quantity, size, color }].
// Malformed lines are ignored; prices and stock always come from the database.
const buildGuestCart = (items) => {
    const valid = (Array.isArray(items) ? items : []).slice(0, 50)
        .filter((i) => i && /^[a-f0-9]{24}$/i.test(String(i.productId)) && Number.isInteger(Number(i.quantity)) && Number(i.quantity) > 0)
        .map((i) => ({
            productId: String(i.productId),
            quantity: Math.min(100, Number(i.quantity)),
            size: typeof i.size === "string" ? i.size.slice(0, 40) : "",
            color: typeof i.color === "string" ? i.color.slice(0, 40) : "",
        }));
    return new Cart({ userId: "guest", products: valid });
};

module.exports = {
    getOrCreateCart, serializeCart, addToCart, setLineQuantity, findLines, buildGuestCart, computeTotals, round2, PRODUCT_FIELDS,
};
