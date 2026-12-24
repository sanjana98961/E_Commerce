const Category = require("../models/Category");
const Product = require("../models/Product");
const { verifyAdmin } = require("./verifyToken");
const asyncHandler = require("../utils/asyncHandler");
const ApiError = require("../utils/ApiError");
const { isNonEmptyString, assertObjectId, assertValid } = require("../utils/validate");

const router = require("express").Router();

const readInput = (body = {}, partial = false) => {
    const data = {};
    const errors = {};
    if (body.name !== undefined || !partial) {
        if (!isNonEmptyString(body.name)) errors.name = "Name is required";
        else data.name = body.name.trim();
    }
    if (body.slug !== undefined && isNonEmptyString(body.slug)) data.slug = Category.slugify(body.slug);
    else if (data.name) data.slug = Category.slugify(data.name);
    if (data.slug === "") errors.slug = "Slug must contain letters or numbers";

    if (body.img !== undefined) {
        const img = String(body.img || "").trim();
        if (img && !/^https?:\/\/\S+$/i.test(img)) errors.img = "Image must be an http(s) URL";
        else data.img = img;
    }
    if (body.description !== undefined) data.description = String(body.description || "").trim().slice(0, 300);
    assertValid(errors);
    return data;
};

// LIST (public) with the number of products in each category
router.get("/", asyncHandler(async (req, res) => {
    const [categories, counts] = await Promise.all([
        Category.find().sort({ name: 1 }).lean(),
        Product.aggregate([{ $unwind: "$categories" }, { $group: { _id: "$categories", count: { $sum: 1 } } }]),
    ]);
    const countBySlug = Object.fromEntries(counts.map((c) => [c._id, c.count]));
    res.json(categories.map((c) => ({ ...c, productCount: countBySlug[c.slug] || 0 })));
}))

router.get("/:slug", asyncHandler(async (req, res) => {
    const category = await Category.findOne({ slug: String(req.params.slug).toLowerCase() });
    if (!category) throw ApiError.notFound("Category not found");
    res.json(category);
}))

router.post("/", verifyAdmin, asyncHandler(async (req, res) => {
    const category = await Category.create(readInput(req.body));
    res.status(201).json(category);
}))

router.put("/:id", verifyAdmin, asyncHandler(async (req, res) => {
    assertObjectId(req.params.id, "category id");
    const category = await Category.findById(req.params.id);
    if (!category) throw ApiError.notFound("Category not found");

    const data = readInput(req.body, true);
    const oldSlug = category.slug;
    category.set(data);
    await category.save();

    // Products store the slug, so a renamed slug must be renamed on them too.
    if (data.slug && data.slug !== oldSlug) {
        await Product.updateMany({ categories: oldSlug }, { $set: { "categories.$": data.slug } });
    }
    res.json(category);
}))

router.delete("/:id", verifyAdmin, asyncHandler(async (req, res) => {
    assertObjectId(req.params.id, "category id");
    const category = await Category.findByIdAndDelete(req.params.id);
    if (!category) throw ApiError.notFound("Category not found");
    // Products are kept; they simply stop belonging to this category.
    await Product.updateMany({ categories: category.slug }, { $pull: { categories: category.slug } });
    res.json({ message: "Category deleted" });
}))

module.exports = router;
