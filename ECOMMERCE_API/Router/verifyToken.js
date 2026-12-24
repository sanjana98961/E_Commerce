const jwt = require("jsonwebtoken")
const User = require("../models/User")
const config = require("../config")
const ApiError = require("../utils/ApiError")

const signToken = (user) => jwt.sign(
    { id: String(user._id), tv: user.tokenVersion || 0 },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
);

// Accepts the token as "token: Bearer <jwt>" (original header) or "Authorization: Bearer <jwt>".
const readToken = (req) => {
    const header = req.headers.token || req.headers.authorization;
    if (!header || typeof header !== "string") return null;
    const [scheme, value] = header.split(" ");
    return scheme === "Bearer" && value ? value : null;
};

// Verifies the JWT, then loads the user so deleted accounts, role changes and
// password changes take effect immediately instead of when the token expires.
const verifyToken = async (req, res, next) => {
    try {
        const token = readToken(req);
        if (!token) throw ApiError.unauthorized("You are not authenticated. Please log in.");

        let payload;
        try {
            payload = jwt.verify(token, config.jwtSecret);
        } catch {
            throw ApiError.unauthorized("Your session has expired. Please log in again.");
        }

        const user = await User.findById(payload.id).select("isAdmin tokenVersion").lean();
        if (!user || (payload.tv || 0) !== (user.tokenVersion || 0)) {
            throw ApiError.unauthorized("Your session has expired. Please log in again.");
        }

        req.user = { id: String(user._id), isAdmin: Boolean(user.isAdmin) };
        next();
    } catch (err) {
        next(err);
    }
}

// For routes open to guests: with no token, req.user is null; a token that is
// present must be valid (so an expired session is reported, not silently ignored).
const optionalAuth = (req, res, next) => {
    if (!readToken(req)) {
        req.user = null;
        return next();
    }
    verifyToken(req, res, next);
}

// The user may act on their own resource (:id or :userId), or is an admin.
const verifyAuthorizaiton = (req, res, next) => {
    verifyToken(req, res, (err) => {
        if (err) return next(err);
        const targetId = req.params.id || req.params.userId;
        if (req.user.id === targetId || req.user.isAdmin) return next();
        next(ApiError.forbidden());
    })
}

const verifyAdmin = (req, res, next) => {
    verifyToken(req, res, (err) => {
        if (err) return next(err);
        if (req.user.isAdmin) return next();
        next(ApiError.forbidden("Admin access required"));
    })
}

module.exports = { verifyToken, optionalAuth, verifyAuthorizaiton, verifyAdmin, signToken };
