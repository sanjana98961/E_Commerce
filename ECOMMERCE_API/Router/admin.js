const Order = require("../models/Order");
const Product = require("../models/Product");
const User = require("../models/User");
const Category = require("../models/Category");
const { verifyAdmin } = require("./verifyToken");
const asyncHandler = require("../utils/asyncHandler");

const router = require("express").Router();

const LOW_STOCK = 5;

//DASHBOARD numbers
router.get("/stats", verifyAdmin, asyncHandler(async (req, res) => {
    const now = new Date();
    const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);

    const [users, products, categories, orders, revenue, byStatus, lowStock, recentOrders, monthly] = await Promise.all([
        User.countDocuments(),
        Product.countDocuments(),
        Category.countDocuments(),
        Order.countDocuments(),
        Order.aggregate([{ $match: { paymentStatus: "paid" } }, { $group: { _id: null, total: { $sum: "$amount" } } }]),
        Order.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
        Product.find({ stock: { $lte: LOW_STOCK } }).select("title stock img").sort({ stock: 1 }).limit(10),
        Order.find().sort({ createdAt: -1 }).limit(5).select("orderNumber amount status paymentStatus createdAt"),
        Order.aggregate([
            { $match: { paymentStatus: "paid", createdAt: { $gte: sixMonthsAgo } } },
            { $group: { _id: { year: { $year: "$createdAt" }, month: { $month: "$createdAt" } }, total: { $sum: "$amount" }, orders: { $sum: 1 } } },
            { $sort: { "_id.year": 1, "_id.month": 1 } },
        ]),
    ]);

    res.json({
        users,
        products,
        categories,
        orders,
        revenue: revenue[0]?.total || 0,
        ordersByStatus: Object.fromEntries(byStatus.map((s) => [s._id, s.count])),
        lowStock,
        lowStockThreshold: LOW_STOCK,
        recentOrders,
        monthlySales: monthly.map((m) => ({ year: m._id.year, month: m._id.month, total: m.total, orders: m.orders })),
    });
}))

module.exports = router;
