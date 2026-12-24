const Subscriber = require("../models/Subscriber");
const asyncHandler = require("../utils/asyncHandler");
const ApiError = require("../utils/ApiError");
const { isEmail } = require("../utils/validate");

const router = require("express").Router();

router.post("/", asyncHandler(async (req, res) => {
    const email = req.body?.email;
    if (!isEmail(email)) throw ApiError.badRequest("Enter a valid email address");
    // Subscribing twice is not an error for the visitor.
    await Subscriber.updateOne({ email: email.trim().toLowerCase() }, { $setOnInsert: { email: email.trim().toLowerCase() } }, { upsert: true });
    res.status(201).json({ message: "Thanks for subscribing!" });
}))

module.exports = router;
