// Product search shared by GET /api/products and the shopping assistant, so both
// apply exactly the same filters, sorting and limits.
const Product = require("../models/Product");
const Order = require("../models/Order");
const { escapeRegex, toPositiveInt } = require("./validate");

const SORTS = {
    newest: { createdAt: -1, _id: -1 },
    price_asc: { price: 1, _id: 1 },
    price_desc: { price: -1, _id: -1 },
    name: { title: 1, _id: 1 },
};
const SORT_NAMES = [...Object.keys(SORTS), "popular"];

// Query: search, category, color, size, minPrice, maxPrice, inStock, featured.
// Values may be strings (query string) or typed values (assistant tools).
const buildProductFilter = (q = {}) => {
    const filter = {};
    const search = typeof q.search === "string" ? q.search.trim().slice(0, 100) : "";
    if (search) {
        // Every word must match somewhere (title, description or category), so
        // "black puma shoes" finds a product titled "Puma shoes" in black.
        const words = search.split(/\s+/).filter(Boolean).slice(0, 6);
        filter.$and = words.map((w) => {
            const re = new RegExp(escapeRegex(w), "i");
            return { $or: [{ title: re }, { desc: re }, { categories: re }, { color: re }] };
        });
    }
    if (q.category) filter.categories = String(q.category).toLowerCase();
    if (q.color) filter.color = new RegExp(`^${escapeRegex(String(q.color).trim())}$`, "i");
    if (q.size) filter.size = new RegExp(`^${escapeRegex(String(q.size).trim())}$`, "i");
    if (q.featured === true || q.featured === "true") filter.featured = true;
    if (q.inStock === true || q.inStock === "true") filter.stock = { $gt: 0 };

    const minPrice = Number(q.minPrice);
    const maxPrice = Number(q.maxPrice);
    if (q.minPrice !== undefined && q.minPrice !== null && q.minPrice !== "" && Number.isFinite(minPrice)) {
        filter.price = { ...filter.price, $gte: minPrice };
    }
    if (q.maxPrice !== undefined && q.maxPrice !== null && q.maxPrice !== "" && Number.isFinite(maxPrice)) {
        filter.price = { ...filter.price, $lte: maxPrice };
    }
    return filter;
};

// Units sold per product (from non-cancelled orders), used for "popular" sorting.
const unitsSold = async (productIds) => {
    const rows = await Order.aggregate([
        { $match: { status: { $ne: "cancelled" } } },
        { $unwind: "$items" },
        { $match: { "items.productId": { $in: productIds } } },
        { $group: { _id: "$items.productId", sold: { $sum: "$items.quantity" } } },
    ]);
    return Object.fromEntries(rows.map((r) => [String(r._id), r.sold]));
};

// Returns { products, total, page, limit, totalPages }.
const searchProducts = async (q = {}, { defaultLimit = 12, maxLimit = 50 } = {}) => {
    const filter = buildProductFilter(q);
    const isLatest = q.new === "true" || q.new === true;
    const limit = isLatest ? 5 : toPositiveInt(q.limit, defaultLimit, maxLimit);
    const page = isLatest ? 1 : toPositiveInt(q.page, 1);

    if (q.sort === "popular" && !isLatest) {
        // Popularity isn't stored on products, so rank the matches by units sold.
        // Capped at 500 matches, which is plenty for a store catalogue.
        const matches = await Product.find(filter).sort(SORTS.newest).limit(500);
        const sold = await unitsSold(matches.map((p) => p._id));
        const ranked = matches
            .map((p) => ({ p, sold: sold[String(p._id)] || 0 }))
            .sort((a, b) => b.sold - a.sold);
        const total = ranked.length;
        return {
            products: ranked.slice((page - 1) * limit, page * limit).map((r) => Object.assign(r.p, { unitsSold: r.sold })),
            total,
            page,
            limit,
            totalPages: Math.max(1, Math.ceil(total / limit)),
        };
    }

    const sort = SORTS[q.sort] || SORTS.newest;
    const [products, total] = await Promise.all([
        Product.find(filter).sort(sort).skip((page - 1) * limit).limit(limit),
        Product.countDocuments(filter),
    ]);
    return { products, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) };
};

// Distinct colours, sizes and the price range, optionally within a category.
const filterOptions = async (category) => {
    const match = category ? { categories: String(category).toLowerCase() } : {};
    const [colors, sizes, priceRange] = await Promise.all([
        Product.distinct("color", match),
        Product.distinct("size", match),
        Product.aggregate([{ $match: match }, { $group: { _id: null, min: { $min: "$price" }, max: { $max: "$price" } } }]),
    ]);
    return {
        colors: colors.filter(Boolean).sort(),
        sizes: sizes.filter(Boolean),
        minPrice: priceRange[0]?.min ?? 0,
        maxPrice: priceRange[0]?.max ?? 0,
    };
};

module.exports = { SORTS, SORT_NAMES, buildProductFilter, searchProducts, filterOptions };
