const User = require("../models/User");
const router = require("express").Router();
const asyncHandler = require("../utils/asyncHandler");
const ApiError = require("../utils/ApiError");
const { hashPassword, verifyPassword } = require("../utils/password");
const { signToken } = require("./verifyToken");
const { isEmail, isNonEmptyString, passwordProblem, usernameProblem, assertValid, escapeRegex } = require("../utils/validate");

// Login response keeps the original shape: the user's fields plus accessToken.
const authResponse = (user) => ({ ...user.toJSON(), accessToken: signToken(user) });

//REGISTER
router.post("/register", asyncHandler(async (req, res) => {
    const { username, email, password, firstName = "", lastName = "" } = req.body || {};

    assertValid({
        username: usernameProblem(username),
        email: isEmail(email) ? null : "Enter a valid email address",
        password: passwordProblem(password),
        firstName: typeof firstName === "string" && firstName.length <= 50 ? null : "First name is too long",
        lastName: typeof lastName === "string" && lastName.length <= 50 ? null : "Last name is too long",
    });

    const normalizedEmail = email.trim().toLowerCase();
    const normalizedUsername = username.trim();

    // Explicit checks give clear messages; the unique indexes still guard against races.
    if (await User.exists({ email: normalizedEmail })) {
        throw new ApiError(409, "An account with this email already exists", { email: "Already registered" });
    }
    if (await User.exists({ username: new RegExp(`^${escapeRegex(normalizedUsername)}$`, "i") })) {
        throw new ApiError(409, "This username is taken", { username: "Already taken" });
    }

    // Only whitelisted fields: a client can't register itself as admin.
    const user = await User.create({
        username: normalizedUsername,
        email: normalizedEmail,
        password: await hashPassword(password),
        firstName: firstName.trim(),
        lastName: lastName.trim(),
    });

    res.status(201).json(authResponse(user));
}))


//LOGIN
router.post("/login", asyncHandler(async (req, res) => {
    const body = req.body || {};
    // `identifier` may be an email or a username; older clients send username/userName.
    const identifier = body.identifier || body.email || body.username || body.userName;
    const { password } = body;

    if (!isNonEmptyString(identifier) || !isNonEmptyString(password)) {
        throw ApiError.badRequest("Enter your email or username and password");
    }

    const value = identifier.trim();
    const query = value.includes("@")
        ? { email: value.toLowerCase() }
        : { username: new RegExp(`^${escapeRegex(value)}$`, "i") };
    const user = await User.findOne(query).select("+password");

    // Same message for unknown user and wrong password, so accounts can't be enumerated.
    const { ok, needsRehash } = user ? await verifyPassword(password, user.password) : { ok: false };
    if (!ok) throw ApiError.unauthorized("Invalid email/username or password");

    if (needsRehash) {
        user.password = await hashPassword(password);
        await user.save();
    }

    res.status(200).json(authResponse(user));
}))


module.exports = router;
