// Builds the Express app. index.js starts it; tests import it directly.
const express = require("express")
const cors = require("cors")
const helmet = require("helmet")
const { rateLimit } = require("express-rate-limit")
const config = require("./config")

const authRoute = require("./Router/auth")
const userRoute = require("./Router/user")
const productRoute = require("./Router/product")
const categoryRoute = require("./Router/category")
const cartRoute = require("./Router/cart")
const wishlistRoute = require("./Router/wishlist")
const orderRoute = require("./Router/order")
const stripeRoute = require("./Router/stripePayement")
const adminRoute = require("./Router/admin")
const newsletterRoute = require("./Router/newsletter")
const assistantRoute = require("./Router/assistant")
const { notFound, errorHandler } = require("./middleware/errorHandler")

const app = express();

app.set("trust proxy", 1); // behind Render/other proxies, so rate limits see the real IP
app.use(helmet());
app.use(cors({
    origin: (origin, cb) => {
        // Allow non-browser clients (no Origin) and the configured frontends.
        if (!origin || config.clientUrls.includes(origin.replace(/\/$/, ""))) return cb(null, true);
        cb(null, false);
    },
}));

// Stripe needs the raw body to verify signatures, so this comes before express.json().
app.post("/api/checkout/webhook", express.raw({ type: "application/json" }), stripeRoute.webhook);

app.use(express.json({ limit: "100kb" }));

const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { message: "Too many attempts. Please wait a few minutes and try again." },
    skip: () => config.env === "test",
});

app.get("/api/health", (req, res) => res.json({ ok: true }));
app.use("/api/auth/", authLimiter, authRoute);
app.use("/api/users/", userRoute);
app.use("/api/products/", productRoute);
app.use("/api/categories/", categoryRoute);
app.use("/api/carts/", cartRoute);
app.use("/api/wishlist/", wishlistRoute);
app.use("/api/orders/", orderRoute);
app.use("/api/checkout/", stripeRoute);
app.use("/api/admin/", adminRoute);
app.use("/api/newsletter/", newsletterRoute);
app.use("/api/assistant/", assistantRoute);

app.use("/api", notFound);
app.use(errorHandler);

module.exports = app;
