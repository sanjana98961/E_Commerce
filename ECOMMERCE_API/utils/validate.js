const mongoose = require("mongoose");
const ApiError = require("./ApiError");

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USERNAME_RE = /^[a-zA-Z0-9_.]{3,30}$/;

const isNonEmptyString = (v) => typeof v === "string" && v.trim().length > 0;
const isEmail = (v) => typeof v === "string" && EMAIL_RE.test(v.trim());
const isObjectId = (v) => mongoose.isValidObjectId(v) && String(new mongoose.Types.ObjectId(v)) === String(v);

// Returns an error message, or null when the password is acceptable.
const passwordProblem = (password) => {
    if (typeof password !== "string" || password.length < 8) return "Password must be at least 8 characters";
    if (password.length > 128) return "Password is too long";
    if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return "Password must contain a letter and a number";
    return null;
};

const usernameProblem = (username) => {
    if (!isNonEmptyString(username)) return "Username is required";
    if (!USERNAME_RE.test(username.trim())) return "Username must be 3-30 characters: letters, numbers, _ or .";
    return null;
};

// Throws 400 listing every field error at once, so a form can show them together.
const assertValid = (errors) => {
    const filtered = Object.fromEntries(Object.entries(errors).filter(([, msg]) => msg));
    if (Object.keys(filtered).length) {
        throw ApiError.badRequest(Object.values(filtered)[0], filtered);
    }
};

const assertObjectId = (id, label = "id") => {
    if (!isObjectId(id)) throw ApiError.badRequest(`Invalid ${label}`);
};

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const toPositiveInt = (value, fallback, max) => {
    const n = parseInt(value, 10);
    if (!Number.isFinite(n) || n < 1) return fallback;
    return max ? Math.min(n, max) : n;
};

// Turns "a, b" or ["a","b"] into a trimmed, de-duplicated array of strings.
const toStringArray = (value) => {
    const arr = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];
    return [...new Set(arr.map((v) => String(v).trim()).filter(Boolean))];
};

module.exports = {
    isNonEmptyString,
    isEmail,
    isObjectId,
    passwordProblem,
    usernameProblem,
    assertValid,
    assertObjectId,
    escapeRegex,
    toPositiveInt,
    toStringArray,
};
