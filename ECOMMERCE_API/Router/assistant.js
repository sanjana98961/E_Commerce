// Voice shopping assistant endpoints (free built-in engine, no paid AI service).
//   GET    /api/assistant/status
//   POST   /api/assistant/chat      { conversationId?, requestId, message | confirm, page?, guestCart? }
//   DELETE /api/assistant/conversations/:id
const { rateLimit } = require("express-rate-limit");
const mongoose = require("mongoose");
const AssistantConversation = require("../models/AssistantConversation");
const User = require("../models/User");
const { optionalAuth } = require("./verifyToken");
const asyncHandler = require("../utils/asyncHandler");
const ApiError = require("../utils/ApiError");
const config = require("../config");
const { buildGuestCart } = require("../utils/cartService");
const localEngine = require("../utils/assistant/localEngine");

const router = require("express").Router();

const LOCK_MS = 90 * 1000;
const MAX_MESSAGE = 500;

const limiter = rateLimit({
    windowMs: 60 * 1000,
    limit: config.assistant.requestsPerMinute,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { message: "You're sending messages very quickly. Please wait a moment." },
    skip: () => config.env === "test",
});

router.get("/status", (req, res) => {
    res.json({ enabled: true });
});

// Loads the caller's conversation, or starts a new one. A conversation that belongs to a
// user is never continued by someone else (or by the same browser after logging out).
const loadConversation = async (conversationId, user) => {
    let conv = null;
    let reset = false;
    if (conversationId && mongoose.isValidObjectId(conversationId)) {
        conv = await AssistantConversation.findById(conversationId);
        if (conv && conv.userId && conv.userId !== user?.id) {
            conv = null;
            reset = true;
        }
    }
    if (!conv) conv = new AssistantConversation({ userId: user?.id || null });
    if (!conv.userId && user) conv.userId = user.id; // guest signed in: carry on, now as them
    return { conv, reset };
};

// Atomically claims the conversation for this request.
const lock = async (conv) => {
    if (conv.isNew) {
        conv.lockedUntil = new Date(Date.now() + LOCK_MS);
        await conv.save();
        return true;
    }
    const now = new Date();
    const claimed = await AssistantConversation.findOneAndUpdate(
        { _id: conv._id, $or: [{ lockedUntil: null }, { lockedUntil: { $lt: now } }] },
        { $set: { lockedUntil: new Date(now.getTime() + LOCK_MS) } },
        { new: true }
    );
    return claimed;
};

router.post("/chat", limiter, optionalAuth, asyncHandler(async (req, res) => {
    const body = req.body || {};
    const requestId = typeof body.requestId === "string" ? body.requestId.slice(0, 64) : "";
    if (!requestId) throw ApiError.badRequest("requestId is required");

    const confirm = body.confirm && typeof body.confirm === "object" ? body.confirm : null;
    const message = typeof body.message === "string" ? body.message.trim() : "";
    if (!confirm && !message) throw ApiError.badRequest("Please say or type something");
    if (message.length > MAX_MESSAGE) throw ApiError.badRequest(`Please keep messages under ${MAX_MESSAGE} characters`);
    if (confirm && (!["confirm", "cancel"].includes(confirm.decision) || typeof confirm.actionId !== "string")) {
        throw ApiError.badRequest("Invalid confirmation");
    }

    const loaded = await loadConversation(body.conversationId, req.user);
    // A retried request (same id) gets the same answer instead of running twice.
    const previous = loaded.conv.recent?.find((r) => r.requestId === requestId);
    if (previous) return res.json(JSON.parse(previous.response));

    const locked = await lock(loaded.conv);
    if (!locked) throw ApiError.conflict("I'm still working on your previous request.");
    const conv = locked === true ? loaded.conv : locked;
    if (!conv.userId && req.user) conv.userId = req.user.id;

    try {
        const user = req.user ? await User.findById(req.user.id).select("firstName lastName username").lean() : null;
        const ctx = {
            user: req.user || null,
            userName: user ? [user.firstName, user.lastName].filter(Boolean).join(" ") || user.username : null,
            conv,
            guestCart: req.user ? null : buildGuestCart(body.guestCart),
            effects: {},
            done: new Map(),
        };

        conv.turn += 1;
        // A confirmation must be answered in the very next message, within its time limit.
        if (conv.pending && (conv.pending.turn < conv.turn - 1 || new Date(conv.pending.expiresAt) < new Date())) {
            conv.pending = null;
        }

        // Cancel tapped on a confirmation card: drop the waiting action, nothing is done.
        if (confirm?.decision === "cancel" && conv.pending?.id === confirm.actionId) {
            conv.pending = null;
            ctx.effects.confirmationResolved = confirm.actionId;
        }

        const { reply } = await localEngine.respond(ctx, { text: message, confirm });
        const response = { conversationId: String(conv._id), reply, ...publicEffects(ctx), reset: loaded.reset };

        conv.recent = [...(conv.recent || []), { requestId, response: JSON.stringify(response) }].slice(-10);
        conv.lockedUntil = null;
        await conv.save();
        res.json(response);
    } catch (err) {
        await AssistantConversation.updateOne({ _id: conv._id }, { $set: { lockedUntil: null } }).catch(() => {});
        throw err;
    }
}));

// What the browser needs to show and do after a turn.
const publicEffects = (ctx) => {
    const e = ctx.effects;
    return {
        products: e.products || null,
        resultsPath: e.resultsPath || null,
        cart: e.cart || null,
        wishlist: e.wishlist || null,
        guestCart: e.guestCart || null,
        navigate: e.navigate || null,
        logout: Boolean(e.logout),
        confirmation: e.confirmation && ctx.conv.pending?.id === e.confirmation.actionId ? e.confirmation : null,
        confirmationResolved: e.confirmationResolved || null,
    };
};

router.delete("/conversations/:id", optionalAuth, asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw ApiError.badRequest("Invalid conversation id");
    const conv = await AssistantConversation.findById(req.params.id).select("userId");
    if (conv && (!conv.userId || conv.userId === req.user?.id)) await conv.deleteOne();
    res.json({ ok: true });
}));

module.exports = router;
