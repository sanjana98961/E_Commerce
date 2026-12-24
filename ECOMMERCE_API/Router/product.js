const Product = require("../models/Product");
const Category = require("../models/Category");
const { verifyAdmin } = require("./verifyToken");
const asyncHandler = require("../utils/asyncHandler");
const ApiError = require("../utils/ApiError");
const { toStringArray, assertObjectId, isNonEmptyString, assertValid } = require("../utils/validate");
const { searchProducts, filterOptions } = require("../utils/productQuery");

const router = require("express").Router();

// Builds a product from admin input. Only known fields are accepted.
// `partial` is used for updates, where missing fields are left unchanged.
const readProductInput = async (body = {}, partial = false) => {
    const data = {};
    const errors = {};
    const has = (k) => body[k] !== undefined;

    for (const key of ["title", "desc", "img"]) {
        if (has(key) || !partial) {
            if (!isNonEmptyString(body[key])) errors[key] = `${key === "desc" ? "Description" : key === "img" ? "Image URL" : "Title"} is required`;
            else data[key] = body[key].trim();
        }
    }
    if (data.img && !/^https?:\/\/\S+$/i.test(data.img)) errors.img = "Image must be an http(s) URL";

    if (has("price") || !partial) {
        const price = Number(body.price);
        if (!Number.isFinite(price) || price < 0) errors.price = "Price must be a number of 0 or more";
        else data.price = Math.round(price * 100) / 100;
    }
    if (has("stock") || !partial) {
        const stock = Number(body.stock ?? 0);
        if (!Number.isInteger(stock) || stock < 0) errors.stock = "Stock must be a whole number of 0 or more";
        else data.stock = stock;
    }
    if (has("categories")) {
        const slugs = toStringArray(body.categories).map((s) => s.toLowerCase());
        const found = await Category.find({ slug: { $in: slugs } }).distinct("slug");
        const unknown = slugs.filter((s) => !found.includes(s));
        if (unknown.length) errors.categories = `Unknown category: ${unknown.join(", ")}`;
        else data.categories = slugs;
    }
    if (has("size")) data.size = toStringArray(body.size);
    if (has("color")) data.color = toStringArray(body.color);
    if (has("featured")) data.featured = Boolean(body.featured);

    assertValid(errors);
    return data;
};

//CREATE
router.post("/", verifyAdmin, asyncHandler(async (req, res) => {
    const product = await Product.create(await readProductInput(req.body));
    res.status(201).json(product)
}))

//UPDATE
router.put("/:id", verifyAdmin, asyncHandler(async (req, res) => {
    assertObjectId(req.params.id, "product id");
    const data = await readProductInput(req.body, true);
    const product = await Product.findByIdAndUpdate(req.params.id, { $set: data }, { new: true, runValidators: true });
    if (!product) throw ApiError.notFound("Product not found");
    res.status(200).json(product);
}))

//UPDATE STOCK (inventory)
router.patch("/:id/stock", verifyAdmin, asyncHandler(async (req, res) => {
    assertObjectId(req.params.id, "product id");
    const stock = Number(req.body?.stock);
    if (!Number.isInteger(stock) || stock < 0) throw ApiError.badRequest("Stock must be a whole number of 0 or more");
    const product = await Product.findByIdAndUpdate(req.params.id, { $set: { stock } }, { new: true });
    if (!product) throw ApiError.notFound("Product not found");
    res.status(200).json(product);
}))

//DELETE
router.delete("/:id", verifyAdmin, asyncHandler(async (req, res) => {
    assertObjectId(req.params.id, "product id");
    const product = await Product.findByIdAndDelete(req.params.id);
    if (!product) throw ApiError.notFound("Product not found");
    // Past orders keep their own snapshot of the product, so nothing else needs changing.
    res.status(200).json({ message: "Product deleted" })
}))

//FILTER OPTIONS (distinct colours and sizes, optionally within a category)
router.get("/filters", asyncHandler(async (req, res) => {
    res.status(200).json(await filterOptions(req.query.category));
}))

//GET PRODUCT
router.get("/find/:id", asyncHandler(async (req, res) => {
    assertObjectId(req.params.id, "product id");
    const product = await Product.findById(req.params.id);
    if (!product) throw ApiError.notFound("Product not found");
    res.status(200).json(product)
}))

//GET ALL PRODUCTS
// Query: search, category, color, size, minPrice, maxPrice, inStock, featured,
//        sort (newest|price_asc|price_desc|name|popular), page, limit. `new=true` = latest 5 (original behaviour).
router.get("/", asyncHandler(async (req, res) => {
    res.status(200).json(await searchProducts(req.query));
}))


module.exports = router;
