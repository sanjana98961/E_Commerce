const mongoose = require("mongoose");
const ApiError = require("../utils/ApiError");

const notFound = (req, res) => {
    res.status(404).json({ message: `Route not found: ${req.method} ${req.originalUrl}` });
};

// Every error response has the shape { message, details? } so the frontend can show it.
// Unknown errors are logged and returned as a generic message, never with internals.
// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
    if (err instanceof ApiError) {
        return res.status(err.status).json({ message: err.message, details: err.details });
    }
    if (err instanceof mongoose.Error.ValidationError) {
        const details = Object.fromEntries(Object.entries(err.errors).map(([k, v]) => [k, v.message]));
        return res.status(400).json({ message: Object.values(details)[0] || "Invalid data", details });
    }
    if (err instanceof mongoose.Error.CastError) {
        return res.status(400).json({ message: `Invalid ${err.path}` });
    }
    if (err && err.code === 11000) {
        const field = Object.keys(err.keyValue || err.keyPattern || {})[0] || "value";
        return res.status(409).json({ message: `This ${field} is already in use`, details: { [field]: "Already in use" } });
    }
    if (err && err.type === "entity.parse.failed") {
        return res.status(400).json({ message: "Malformed JSON body" });
    }

    console.error(`[${req.method} ${req.originalUrl}]`, err);
    return res.status(500).json({ message: "Something went wrong. Please try again." });
};

module.exports = { notFound, errorHandler };
