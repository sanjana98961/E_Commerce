const { verifyToken } = require("./verifyToken");
const asyncHandler = require("../utils/asyncHandler");
const { assertObjectId } = require("../utils/validate");
const { loadWishlist, addToWishlist, removeFromWishlist, moveToCart } = require("../utils/wishlistService");

const router = require("express").Router();

router.get("/", verifyToken, asyncHandler(async (req, res) => {
    res.json(await loadWishlist(req.user.id));
}))

router.post("/:productId", verifyToken, asyncHandler(async (req, res) => {
    assertObjectId(req.params.productId, "product id");
    res.status(201).json(await addToWishlist(req.user.id, req.params.productId));
}))

router.delete("/:productId", verifyToken, asyncHandler(async (req, res) => {
    assertObjectId(req.params.productId, "product id");
    res.json(await removeFromWishlist(req.user.id, req.params.productId));
}))

// Moves a product to the cart (with optional size/colour), then removes it from the wishlist.
// If the cart rejects it (out of stock, size needed) the wishlist is left unchanged.
router.post("/:productId/move-to-cart", verifyToken, asyncHandler(async (req, res) => {
    assertObjectId(req.params.productId, "product id");
    const { size, color, quantity } = req.body || {};
    res.json(await moveToCart(req.user.id, req.params.productId, { size, color, quantity }));
}))

module.exports = router;
