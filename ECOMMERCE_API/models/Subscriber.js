const mongoose = require("mongoose")

// Newsletter sign-ups from the homepage form.
const SubscriberSchema = new mongoose.Schema({
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
}, { timestamps: true });

module.exports = mongoose.model("Subscriber", SubscriberSchema)
