// Loads configuration (and .env) first; it throws if required variables are missing.
const config = require("./config")
const mongoose = require("mongoose")
const app = require("./app")
const { expireStalePayments } = require("./utils/orderService")

const start = async () => {
    try {
        await mongoose.connect(config.mongoUrl)
        console.log("Connected to MongoDB")
    } catch (err) {
        console.error("Could not connect to MongoDB:", err.message)
        process.exit(1)
    }

    app.listen(config.port, () => {
        console.log(`Ecommerce_API is running on ${config.port}`)
        console.log(`Card payments: ${config.stripeEnabled ? "enabled" : "disabled (set STRIPE_SECRET to enable)"}`)
    })

    // Release stock held by card orders that were never paid.
    if (config.stripeEnabled) {
        setInterval(() => expireStalePayments().catch((e) => console.error(e)), 10 * 60 * 1000).unref();
    }
}

start();
