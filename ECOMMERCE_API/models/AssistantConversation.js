const mongoose = require("mongoose");

// One shopping-assistant conversation. Kept on the server (never trusted from the
// browser) so the products it showed, its context and any action waiting
// for confirmation can't be tampered with. Expires 6 hours after the last message.
const AssistantConversationSchema = new mongoose.Schema(
    {
        // null while the shopper is a guest; set when they sign in. A conversation
        // that belongs to a user is never served to anyone else.
        userId: { type: String, default: null, index: true },
        turn: { type: Number, default: 0 },
        // Products the assistant listed most recently, in order (for "the second one").
        shown: [{ type: mongoose.Schema.Types.ObjectId, ref: "Product" }],
        // Product discussed most recently (for "this one", "add it").
        focus: { type: mongoose.Schema.Types.ObjectId, ref: "Product", default: null },
        // Reply language of the last spoken/typed message (en, hinglish, hi), for button taps.
        lang: { type: String, default: "en" },
        // Engine context: the last search's filters ("only black ones") and a
        // question it asked and is waiting on ("which size?").
        lastSearch: { type: mongoose.Schema.Types.Mixed, default: null },
        awaiting: { type: mongoose.Schema.Types.Mixed, default: null },
        // A sensitive action (clear cart, place or cancel an order) waiting for the user's yes.
        pending: {
            type: new mongoose.Schema(
                {
                    id: String,
                    tool: String,
                    input: mongoose.Schema.Types.Mixed,
                    summary: String,
                    turn: Number,
                    expiresAt: Date,
                },
                { _id: false }
            ),
            default: null,
        },
        // Responses to the last few requests, so a retried request is answered again
        // instead of being run twice.
        recent: {
            type: [new mongoose.Schema({ requestId: String, response: String }, { _id: false })],
            default: [],
        },
        // One request at a time per conversation.
        lockedUntil: { type: Date, default: null },
    },
    { timestamps: true }
);

AssistantConversationSchema.index({ updatedAt: 1 }, { expireAfterSeconds: 6 * 60 * 60 });

module.exports = mongoose.model("AssistantConversation", AssistantConversationSchema);
