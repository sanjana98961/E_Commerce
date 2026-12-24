const Order = require("../models/Order");
const User = require("../models/User");
const { verifyToken, verifyAuthorizaiton, verifyAdmin } = require("./verifyToken");
const asyncHandler = require("../utils/asyncHandler");
const ApiError = require("../utils/ApiError");
const { assertObjectId, toPositiveInt, escapeRegex } = require("../utils/validate");
const { releaseStock, createCheckoutSession, cancelOrder, syncPayment } = require("../utils/orderService");
const { placeOrder, cancelByRequester } = require("../utils/checkoutService");

const router = require("express").Router();

// Which status an admin may move an order to from each status.
const ADMIN_TRANSITIONS = {
    pending_payment: ["cancelled"],
    pending: ["processing", "shipped", "delivered", "cancelled"],
    placed: ["processing", "shipped", "cancelled"],
    processing: ["shipped", "cancelled"],
    shipped: ["delivered"],
    delivered: [],
    cancelled: [],
};

// Loads an order the requester may see: their own, or any for an admin.
const loadOrder = async (req) => {
    assertObjectId(req.params.id, "order id");
    const order = await Order.findById(req.params.id);
    if (!order || (order.userId !== req.user.id && !req.user.isAdmin)) throw ApiError.notFound("Order not found");
    return order;
};

//CREATE  { addressId | address, saveAddress?, paymentMethod: "cod" | "card" }
// Items, prices and totals come from the user's cart and the database, never the request.
router.post("/", verifyToken, asyncHandler(async (req, res) => {
    res.status(201).json(await placeOrder(req.user.id, req.body || {}));
}))

//MY ORDERS  ?page=&status=
router.get("/my", verifyToken, asyncHandler(async (req, res) => {
    const filter = { userId: req.user.id };
    if (req.query.status) filter.status = String(req.query.status);
    const limit = toPositiveInt(req.query.limit, 10, 50);
    const page = toPositiveInt(req.query.page, 1);
    const [orders, total] = await Promise.all([
        Order.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
        Order.countDocuments(filter),
    ]);
    res.json({ orders, total, page, totalPages: Math.max(1, Math.ceil(total / limit)) });
}))

//GET USER Orders (original route; owner or admin)
router.get("/find/:userId", verifyAuthorizaiton, asyncHandler(async (req, res) => {
    const orders = await Order.find({ userId: req.params.userId }).sort({ createdAt: -1 });
    res.status(200).json(orders)
}))

//Stats - income for this month and last month (admin)
router.get("/income", verifyAdmin, asyncHandler(async (req, res) => {
    const now = new Date();
    const previousMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const income = await Order.aggregate([
        { $match: { createdAt: { $gte: previousMonth }, paymentStatus: "paid" } },
        { $project: { month: { $month: "$createdAt" }, sales: "$amount" } },
        { $group: { _id: "$month", total: { $sum: "$sales" } } }
    ])
    res.status(200).json(income)
}))

//GET ALL ORDERS (admin)  ?status=&search=&page=
router.get("/", verifyAdmin, asyncHandler(async (req, res) => {
    const filter = {};
    if (req.query.status) filter.status = String(req.query.status);
    if (req.query.search) filter.orderNumber = new RegExp(escapeRegex(String(req.query.search).trim()), "i");
    const limit = toPositiveInt(req.query.limit, 20, 100);
    const page = toPositiveInt(req.query.page, 1);
    const [orders, total] = await Promise.all([
        Order.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
        Order.countDocuments(filter),
    ]);
    // Attach customer name/email for the admin list.
    const users = await User.find({ _id: { $in: [...new Set(orders.map((o) => o.userId))].filter((id) => /^[a-f0-9]{24}$/i.test(id)) } })
        .select("username email firstName lastName").lean();
    const byId = Object.fromEntries(users.map((u) => [String(u._id), u]));
    res.status(200).json({
        orders: orders.map((o) => ({ ...o, customer: byId[o.userId] || null })),
        total,
        page,
        totalPages: Math.max(1, Math.ceil(total / limit)),
    })
}))

//GET ONE (owner or admin)
router.get("/:id", verifyToken, asyncHandler(async (req, res) => {
    const order = await loadOrder(req);
    const result = order.toObject();
    if (req.user.isAdmin) {
        result.customer = await User.findById(order.userId).select("username email firstName lastName").lean().catch(() => null);
    }
    res.json(result);
}))

//VERIFY PAYMENT after returning from Stripe (owner)
router.post("/:id/verify-payment", verifyToken, asyncHandler(async (req, res) => {
    const order = await loadOrder(req);
    res.json(await syncPayment(order));
}))

//RETRY PAYMENT for an unpaid card order (owner)
router.post("/:id/pay", verifyToken, asyncHandler(async (req, res) => {
    let order = await loadOrder(req);
    if (order.userId !== req.user.id) throw ApiError.forbidden();
    order = await syncPayment(order);
    if (order.status !== "pending_payment") throw ApiError.badRequest("This order is not awaiting payment");
    const user = await User.findById(req.user.id).select("email");
    const checkoutUrl = await createCheckoutSession(order, user?.email);
    res.json({ order, checkoutUrl });
}))

//CANCEL (owner while not yet shipped, or admin)
router.post("/:id/cancel", verifyToken, asyncHandler(async (req, res) => {
    const order = await loadOrder(req);
    res.json(await cancelByRequester(order, req.user, req.body?.reason));
}))

//UPDATE STATUS (admin)  { status, note? }
router.patch("/:id/status", verifyAdmin, asyncHandler(async (req, res) => {
    let order = await loadOrder(req);
    const next = req.body?.status;
    const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 200) : "";

    order = await syncPayment(order);
    const allowed = ADMIN_TRANSITIONS[order.status] || [];
    if (!allowed.includes(next)) {
        throw ApiError.badRequest(allowed.length
            ? `An order that is "${order.status}" can only be moved to: ${allowed.join(", ")}`
            : `An order that is "${order.status}" can't be changed`);
    }

    if (next === "cancelled") return res.json(await cancelOrder(order, { note, by: "admin" }));

    order.status = next;
    order.statusHistory.push({ status: next, note });
    if (next === "delivered" && order.paymentMethod === "cod" && order.paymentStatus !== "paid") {
        order.paymentStatus = "paid"; // cash collected on delivery
        order.paidAt = new Date();
    }
    await order.save();
    res.json(order);
}))

//DELETE (admin) – original route. Returns stock if the order hadn't been fulfilled.
router.delete("/:id", verifyAdmin, asyncHandler(async (req, res) => {
    const order = await loadOrder(req);
    if (!["shipped", "delivered", "cancelled"].includes(order.status)) await releaseStock(order);
    await Order.deleteOne({ _id: order._id });
    res.status(200).json({ message: "Order deleted" })
}))

module.exports = router;
