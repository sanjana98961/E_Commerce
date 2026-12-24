const User = require("../models/User");
const Cart = require("../models/Cart");
const { verifyToken, verifyAuthorizaiton, verifyAdmin, signToken } = require("./verifyToken");
const asyncHandler = require("../utils/asyncHandler");
const ApiError = require("../utils/ApiError");
const { hashPassword, verifyPassword } = require("../utils/password");
const {
    isEmail, passwordProblem, usernameProblem, assertValid, assertObjectId, escapeRegex, toPositiveInt, isNonEmptyString,
} = require("../utils/validate");

const router = require("express").Router();

const ADDRESS_FIELDS = ["fullName", "phone", "line1", "line2", "city", "state", "postalCode", "country", "isDefault"];
const pick = (obj = {}, keys) => Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));

// Validates and applies profile fields (username, email, names). Shared by "me" and admin edit.
const applyProfileUpdate = async (user, body = {}) => {
    const errors = {};
    if (body.username !== undefined) {
        errors.username = usernameProblem(body.username);
        if (!errors.username) {
            const username = body.username.trim();
            const taken = await User.exists({ _id: { $ne: user._id }, username: new RegExp(`^${escapeRegex(username)}$`, "i") });
            if (taken) errors.username = "This username is taken";
            else user.username = username;
        }
    }
    if (body.email !== undefined) {
        if (!isEmail(body.email)) errors.email = "Enter a valid email address";
        else {
            const email = body.email.trim().toLowerCase();
            if (await User.exists({ _id: { $ne: user._id }, email })) errors.email = "An account with this email already exists";
            else user.email = email;
        }
    }
    for (const key of ["firstName", "lastName"]) {
        if (body[key] !== undefined) {
            if (typeof body[key] !== "string" || body[key].length > 50) errors[key] = "Must be at most 50 characters";
            else user[key] = body[key].trim();
        }
    }
    assertValid(errors);
};

const loadMe = async (req) => {
    const user = await User.findById(req.user.id);
    if (!user) throw ApiError.unauthorized();
    return user;
};

// ---------- The logged-in user ----------

router.get("/me", verifyToken, asyncHandler(async (req, res) => {
    res.json(await loadMe(req));
}))

router.put("/me", verifyToken, asyncHandler(async (req, res) => {
    const user = await loadMe(req);
    await applyProfileUpdate(user, req.body);
    await user.save();
    res.json(user);
}))

// Changing the password signs out other sessions; this one gets a fresh token.
router.put("/me/password", verifyToken, asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = req.body || {};
    assertValid({
        currentPassword: isNonEmptyString(currentPassword) ? null : "Enter your current password",
        newPassword: passwordProblem(newPassword),
    });
    const user = await User.findById(req.user.id).select("+password");
    if (!user) throw ApiError.unauthorized();

    const { ok } = await verifyPassword(currentPassword, user.password);
    if (!ok) throw ApiError.badRequest("Current password is incorrect", { currentPassword: "Incorrect password" });
    if (currentPassword === newPassword) throw ApiError.badRequest("New password must be different", { newPassword: "Must differ from the current one" });

    user.password = await hashPassword(newPassword);
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();
    res.json({ message: "Password updated", accessToken: signToken(user) });
}))

// ---------- Addresses ----------

router.get("/me/addresses", verifyToken, asyncHandler(async (req, res) => {
    res.json((await loadMe(req)).addresses);
}))

const setDefault = (user, addressId) => {
    user.addresses.forEach((a) => { a.isDefault = String(a._id) === String(addressId); });
};

router.post("/me/addresses", verifyToken, asyncHandler(async (req, res) => {
    const user = await loadMe(req);
    if (user.addresses.length >= 10) throw ApiError.badRequest("You can save up to 10 addresses");
    user.addresses.push(pick(req.body, ADDRESS_FIELDS));
    const added = user.addresses[user.addresses.length - 1];
    if (req.body?.isDefault || user.addresses.length === 1) setDefault(user, added._id);
    await user.save();
    res.status(201).json(user.addresses);
}))

router.put("/me/addresses/:addressId", verifyToken, asyncHandler(async (req, res) => {
    assertObjectId(req.params.addressId, "address id");
    const user = await loadMe(req);
    const address = user.addresses.id(req.params.addressId);
    if (!address) throw ApiError.notFound("Address not found");
    address.set(pick(req.body, ADDRESS_FIELDS.filter((k) => k !== "isDefault")));
    if (req.body?.isDefault) setDefault(user, address._id);
    await user.save();
    res.json(user.addresses);
}))

router.delete("/me/addresses/:addressId", verifyToken, asyncHandler(async (req, res) => {
    assertObjectId(req.params.addressId, "address id");
    const user = await loadMe(req);
    const address = user.addresses.id(req.params.addressId);
    if (!address) throw ApiError.notFound("Address not found");
    const wasDefault = address.isDefault;
    user.addresses.pull({ _id: address._id });
    if (wasDefault && user.addresses.length) user.addresses[0].isDefault = true;
    await user.save();
    res.json(user.addresses);
}))

// ---------- Admin ----------

//GET ALL USERS  ?search=&page=&limit=   (`new=true` = latest 5, original behaviour)
router.get("/", verifyAdmin, asyncHandler(async (req, res) => {
    const filter = {};
    if (req.query.search) {
        const re = new RegExp(escapeRegex(String(req.query.search).trim()), "i");
        filter.$or = [{ username: re }, { email: re }, { firstName: re }, { lastName: re }];
    }
    const latest = req.query.new === "true";
    const limit = latest ? 5 : toPositiveInt(req.query.limit, 20, 100);
    const page = latest ? 1 : toPositiveInt(req.query.page, 1);
    const [users, total] = await Promise.all([
        User.find(filter).select("-addresses -wishlist").sort({ _id: -1 }).skip((page - 1) * limit).limit(limit),
        User.countDocuments(filter),
    ]);
    res.status(200).json({ users, total, page, totalPages: Math.max(1, Math.ceil(total / limit)) })
}))

//GET USER STATS - users who joined in the last 12 months, per month
router.get("/stats", verifyAdmin, asyncHandler(async (req, res) => {
    const date = new Date();
    const lastYear = new Date(date.setFullYear(date.getFullYear() - 1))
    const data = await User.aggregate([
        { $match: { createdAt: { $gte: lastYear } } },
        { $project: { year: { $year: "$createdAt" }, month: { $month: "$createdAt" } } },
        { $group: { _id: { year: "$year", month: "$month" }, total: { $sum: 1 } } },
        { $sort: { "_id.year": 1, "_id.month": 1 } },
    ])
    res.status(200).json(data)
}))

//GET USER (admin)
router.get("/find/:id", verifyAdmin, asyncHandler(async (req, res) => {
    assertObjectId(req.params.id, "user id");
    const user = await User.findById(req.params.id);
    if (!user) throw ApiError.notFound("User not found");
    res.status(200).json(user)
}))

//CHANGE ROLE (admin)  { isAdmin }
router.patch("/:id/role", verifyAdmin, asyncHandler(async (req, res) => {
    assertObjectId(req.params.id, "user id");
    if (req.params.id === req.user.id) throw ApiError.badRequest("You can't change your own role");
    if (typeof req.body?.isAdmin !== "boolean") throw ApiError.badRequest("isAdmin must be true or false");
    const user = await User.findById(req.params.id);
    if (!user) throw ApiError.notFound("User not found");
    user.isAdmin = req.body.isAdmin;
    await user.save();
    res.json(user);
}))

//UPDATE (owner or admin) – original route, now limited to profile fields
router.put("/:id", verifyAuthorizaiton, asyncHandler(async (req, res) => {
    assertObjectId(req.params.id, "user id");
    const user = await User.findById(req.params.id);
    if (!user) throw ApiError.notFound("User not found");
    await applyProfileUpdate(user, req.body);
    await user.save();
    res.status(200).json(user);
}))

//DELETE (owner or admin)
router.delete("/:id", verifyAuthorizaiton, asyncHandler(async (req, res) => {
    assertObjectId(req.params.id, "user id");
    if (req.user.isAdmin && req.params.id === req.user.id) {
        throw ApiError.badRequest("Admins can't delete their own account here");
    }
    const user = await User.findByIdAndDelete(req.params.id);
    if (!user) throw ApiError.notFound("User not found");
    await Cart.deleteOne({ userId: req.params.id });
    // Orders are kept for the store's records.
    res.status(200).json({ message: "User deleted" })
}))

module.exports = router;
