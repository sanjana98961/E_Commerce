const Product = require("../models/Product");
const Category = require("../models/Category");
const { verifyAdmin } = require("./verifyToken");
const asyncHandler = require("../utils/asyncHandler");
const ApiError = require("../utils/ApiError");
const { escapeRegex, toPositiveInt, toStringArray, assertObjectId, isNonEmptyString, assertValid } = require("../utils/validate");

const router = require("express").Router();

const SORTS = {
    newest: { createdAt: -1, _id: -1 },
    price_asc: { price: 1, _id: 1 },
    price_desc: { price: -1, _id: -1 },
    name: { title: 1, _id: 1 },
};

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
    const match = req.query.category ? { categories: String(req.query.category).toLowerCase() } : {};
    const [colors, sizes, priceRange] = await Promise.all([
        Product.distinct("color", match),
        Product.distinct("size", match),
        Product.aggregate([{ $match: match }, { $group: { _id: null, min: { $min: "$price" }, max: { $max: "$price" } } }]),
    ]);
    res.status(200).json({
        colors: colors.filter(Boolean).sort(),
        sizes: sizes.filter(Boolean),
        minPrice: priceRange[0]?.min ?? 0,
        maxPrice: priceRange[0]?.max ?? 0,
    });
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
//        sort (newest|price_asc|price_desc|name), page, limit. `new=true` = latest 5 (original behaviour).
router.get("/", asyncHandler(async (req, res) => {
    const q = req.query;
    const filter = {};

    if (q.search && String(q.search).trim()) {
        const re = new RegExp(escapeRegex(String(q.search).trim().slice(0, 100)), "i");
        filter.$or = [{ title: re }, { desc: re }, { categories: re }];
    }
    if (q.category) filter.categories = String(q.category).toLowerCase();
    if (q.color) filter.color = String(q.color);
    if (q.size) filter.size = String(q.size);
    if (q.featured === "true") filter.featured = true;
    if (q.inStock === "true") filter.stock = { $gt: 0 };

    const minPrice = Number(q.minPrice);
    const maxPrice = Number(q.maxPrice);
    if (q.minPrice !== undefined && Number.isFinite(minPrice)) filter.price = { ...filter.price, $gte: minPrice };
    if (q.maxPrice !== undefined && Number.isFinite(maxPrice)) filter.price = { ...filter.price, $lte: maxPrice };

    const isLatest = q.new === "true";
    const sort = SORTS[q.sort] || SORTS.newest;
    const limit = isLatest ? 5 : toPositiveInt(q.limit, 12, 50);
    const page = isLatest ? 1 : toPositiveInt(q.page, 1);

    const [products, total] = await Promise.all([
        Product.find(filter).sort(sort).skip((page - 1) * limit).limit(limit),
        Product.countDocuments(filter),
    ]);

    res.status(200).json({
        products,
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
    })
}))


module.exports = router;
