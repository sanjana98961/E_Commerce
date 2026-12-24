// Central place for configuration read from environment variables.
// Older variable names (Mongo_url, Port) are still accepted so existing .env files keep working.
require("dotenv").config();

const toNumber = (value, fallback) => {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
};

const config = {
    env: process.env.NODE_ENV || "development",
    port: toNumber(process.env.PORT || process.env.Port, 2000),
    mongoUrl: process.env.MONGO_URL || process.env.Mongo_url,
    jwtSecret: process.env.JWT_SECRET,
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
    // Only used to read passwords stored by the old AES scheme; they are re-hashed with bcrypt on login.
    legacyPassSecret: process.env.PASS_SECRET,
    // Comma separated list of allowed frontend origins.
    clientUrls: (process.env.CLIENT_URL || "http://localhost:3000")
        .split(",")
        .map((u) => u.trim().replace(/\/$/, ""))
        .filter(Boolean),
    stripeSecret: process.env.STRIPE_SECRET || "",
    stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET || "",
    currency: (process.env.CURRENCY || "inr").toLowerCase(),
    shippingFee: toNumber(process.env.SHIPPING_FEE, 49),
    freeShippingThreshold: toNumber(process.env.FREE_SHIPPING_THRESHOLD, 999),
    // Minutes a card order keeps its reserved stock while waiting for payment.
    paymentWindowMinutes: toNumber(process.env.PAYMENT_WINDOW_MINUTES, 30),
    storeName: process.env.STORE_NAME || "ECommerce Site",
    // Voice shopping assistant (free built-in engine, no AI service or key).
    assistant: {
        requestsPerMinute: toNumber(process.env.ASSISTANT_RATE_LIMIT, 20),
    },
};

config.clientUrl = config.clientUrls[0];
config.stripeEnabled = Boolean(config.stripeSecret);

const missing = [];
if (!config.jwtSecret) missing.push("JWT_SECRET");
if (!config.mongoUrl && config.env !== "test") missing.push("MONGO_URL");
if (missing.length) {
    // Fail fast: running without these would silently break auth or the database.
    throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
}

module.exports = config;
