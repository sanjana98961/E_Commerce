// Checkout settings and the Stripe webhook.
//
// The original POST /payment charged whatever amount the browser sent, unrelated to any
// order. Card payments now go through Stripe Checkout sessions created by POST /api/orders
// from server-side prices; this file exposes the settings the checkout page needs and the
// optional webhook that confirms payments even if the customer closes the tab.
const express = require("express");
const Order = require("../models/Order");
const config = require("../config");
const asyncHandler = require("../utils/asyncHandler");
const { getStripe, markPaid, cancelOrder } = require("../utils/orderService");

const router = express.Router();

router.get("/config", (req, res) => {
    res.json({
        cardEnabled: config.stripeEnabled,
        codEnabled: true,
        currency: config.currency,
        shippingFee: config.shippingFee,
        freeShippingThreshold: config.freeShippingThreshold,
    });
});

// Mounted in app.js with express.raw() because Stripe signs the raw body.
const webhook = asyncHandler(async (req, res) => {
    if (!config.stripeEnabled || !config.stripeWebhookSecret) {
        return res.status(404).json({ message: "Webhook not configured" });
    }
    let event;
    try {
        event = getStripe().webhooks.constructEvent(req.body, req.headers["stripe-signature"], config.stripeWebhookSecret);
    } catch (err) {
        return res.status(400).json({ message: `Webhook signature verification failed: ${err.message}` });
    }

    const session = event.data.object;
    const orderId = session?.metadata?.orderId;
    const order = orderId ? await Order.findById(orderId) : null;

    if (order) {
        if ((event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded")
            && session.payment_status === "paid") {
            await markPaid(order, session);
        } else if (event.type === "checkout.session.expired" && order.status === "pending_payment") {
            await cancelOrder(order, { note: "Payment was not completed in time", by: "system", restoreCart: true });
        }
    }
    res.json({ received: true });
});

module.exports = router;
module.exports.webhook = webhook;
