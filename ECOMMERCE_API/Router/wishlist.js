const User = require("../models/User");
const Product = require("../models/Product");
const { verifyToken } = require("./verifyToken");
const asyncHandler = require("../utils/asyncHandler");
const ApiError = require("../utils/ApiError");
const { assertObjectId } = require("../utils/validate");
const { getOrCreateCart, serializeCart, addToCart } = require("../utils/cartService");

const router = require("express").Router();

const PRODUCT_FIELDS = "title img price stock size color categories";

// Returns the wishlist's products, dropping any that were deleted.
const loadWishlist = async (userId) => {
    const user = await User.findById(userId).select("wishlist").populate({ path: "wishlist", select: PRODUCT_FIELDS });
    if (!user) throw ApiError.unauthorized();
    const products = user.wishlist.filter(Boolean);
    if (products.length !== user.wishlist.length) {
        await User.updateOne({ _id: userId }, { $set: { wishlist: products.map((p) => p._id) } });
    }
    return products;
};

router.get("/", verifyToken, asyncHandler(async (req, res) => {
    res.json(await loadWishlist(req.user.id));
}))

router.post("/:productId", verifyToken, asyncHandler(async (req, res) => {
    assertObjectId(req.params.productId, "product id");
    if (!(await Product.exists({ _id: req.params.productId }))) throw ApiError.notFound("Product not found");
    await User.updateOne({ _id: req.user.id }, { $addToSet: { wishlist: req.params.productId } });
    res.status(201).json(await loadWishlist(req.user.id));
}))

router.delete("/:productId", verifyToken, asyncHandler(async (req, res) => {
    assertObjectId(req.params.productId, "product id");
    await User.updateOne({ _id: req.user.id }, { $pull: { wishlist: req.params.productId } });
    res.json(await loadWishlist(req.user.id));
}))

// Moves a product to the cart (with optional size/colour), then removes it from the wishlist.
// If the cart rejects it (out of stock, size needed) the wishlist is left unchanged.
router.post("/:productId/move-to-cart", verifyToken, asyncHandler(async (req, res) => {
    assertObjectId(req.params.productId, "product id");
    const cart = await getOrCreateCart(req.user.id);
    await addToCart(cart, { ...req.body, productId: req.params.productId, quantity: req.body?.quantity || 1 });
    await cart.save();
    await User.updateOne({ _id: req.user.id }, { $pull: { wishlist: req.params.productId } });
    res.json({ wishlist: await loadWishlist(req.user.id), cart: await serializeCart(cart) });
}))

module.exports = router;
