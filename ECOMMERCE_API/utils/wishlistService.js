// Wishlist operations, shared by the REST routes (Router/wishlist.js) and the shopping assistant.
const User = require("../models/User");
const Product = require("../models/Product");
const ApiError = require("./ApiError");
const { getOrCreateCart, serializeCart, addToCart } = require("./cartService");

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

const addToWishlist = async (userId, productId) => {
    if (!(await Product.exists({ _id: productId }))) throw ApiError.notFound("Product not found");
    await User.updateOne({ _id: userId }, { $addToSet: { wishlist: productId } });
    return loadWishlist(userId);
};

const removeFromWishlist = async (userId, productId) => {
    await User.updateOne({ _id: userId }, { $pull: { wishlist: productId } });
    return loadWishlist(userId);
};

// Moves a product to the cart (with optional size/colour), then removes it from the wishlist.
// If the cart rejects it (out of stock, size needed) the wishlist is left unchanged.
const moveToCart = async (userId, productId, { size, color, quantity } = {}) => {
    const cart = await getOrCreateCart(userId);
    await addToCart(cart, { size, color, productId, quantity: quantity || 1 });
    await cart.save();
    await User.updateOne({ _id: userId }, { $pull: { wishlist: productId } });
    return { wishlist: await loadWishlist(userId), cart: await serializeCart(cart) };
};

module.exports = { loadWishlist, addToWishlist, removeFromWishlist, moveToCart };
