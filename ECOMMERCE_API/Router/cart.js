const Cart = require("../models/Cart");
const Product = require("../models/Product");
const { verifyToken, verifyAuthorizaiton, verifyAdmin } = require("./verifyToken");
const asyncHandler = require("../utils/asyncHandler");
const ApiError = require("../utils/ApiError");
const { assertObjectId } = require("../utils/validate");
const { getOrCreateCart, serializeCart, addToCart } = require("../utils/cartService");

const router = require("express").Router();

// The logged-in user's cart. Everything under /me works on the token's user only,
// so no user id is ever taken from the request.

router.get("/me", verifyToken, asyncHandler(async (req, res) => {
    const cart = await getOrCreateCart(req.user.id);
    res.json(await serializeCart(cart));
}))

//ADD ITEM  { productId, quantity, size?, color? }
router.post("/me/items", verifyToken, asyncHandler(async (req, res) => {
    const { productId } = req.body || {};
    assertObjectId(productId, "product id");
    const cart = await getOrCreateCart(req.user.id);
    await addToCart(cart, req.body);
    await cart.save();
    res.status(201).json(await serializeCart(cart));
}))

//CHANGE QUANTITY  { quantity }
router.patch("/me/items/:itemId", verifyToken, asyncHandler(async (req, res) => {
    assertObjectId(req.params.itemId, "cart item id");
    const quantity = Number(req.body?.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
        throw ApiError.badRequest("Quantity must be a whole number between 1 and 100");
    }

    const cart = await getOrCreateCart(req.user.id);
    const line = cart.products.id(req.params.itemId);
    if (!line) throw ApiError.notFound("This item is no longer in your cart");

    const product = await Product.findById(line.productId).select("title stock");
    if (!product) throw ApiError.notFound("This product is no longer available");
    const otherLines = cart.products
        .filter((l) => String(l.productId) === String(line.productId) && String(l._id) !== String(line._id))
        .reduce((s, l) => s + l.quantity, 0);
    if (otherLines + quantity > product.stock) {
        throw ApiError.conflict(`Only ${product.stock} of ${product.title} in stock`);
    }

    line.quantity = quantity;
    await cart.save();
    res.json(await serializeCart(cart));
}))

//REMOVE ITEM
router.delete("/me/items/:itemId", verifyToken, asyncHandler(async (req, res) => {
    assertObjectId(req.params.itemId, "cart item id");
    const cart = await getOrCreateCart(req.user.id);
    cart.products.pull({ _id: req.params.itemId });
    await cart.save();
    res.json(await serializeCart(cart));
}))

//CLEAR
router.delete("/me", verifyToken, asyncHandler(async (req, res) => {
    const cart = await getOrCreateCart(req.user.id);
    cart.products = [];
    await cart.save();
    res.json(await serializeCart(cart));
}))

//MERGE a guest cart after login  { items: [{ productId, quantity, size, color }] }
// Items that are gone or out of stock are skipped; quantities are capped at stock.
router.post("/me/merge", verifyToken, asyncHandler(async (req, res) => {
    const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 50) : [];
    const cart = await getOrCreateCart(req.user.id);
    const skipped = [];
    for (const item of items) {
        try {
            assertObjectId(item.productId, "product id");
            await addToCart(cart, item, { clamp: true });
        } catch (err) {
            if (!(err instanceof ApiError)) throw err;
            skipped.push({ productId: item.productId, reason: err.message });
        }
    }
    await cart.save();
    res.json({ ...(await serializeCart(cart)), skipped });
}))

//GET USER CART (original route; owner or admin)
router.get("/find/:userId", verifyAuthorizaiton, asyncHandler(async (req, res) => {
    const cart = await Cart.findOne({ userId: req.params.userId });
    res.status(200).json(cart ? await serializeCart(cart) : null)
}))

//GET ALL CARTS (admin)
router.get("/", verifyAdmin, asyncHandler(async (req, res) => {
    const carts = await Cart.find().sort({ updatedAt: -1 }).limit(200);
    res.status(200).json(carts)
}))


module.exports = router;
