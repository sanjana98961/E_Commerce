const bcrypt = require("bcryptjs");
const CryptoJS = require("crypto-js");
const config = require("../config");

const ROUNDS = 12;

const hashPassword = (plain) => bcrypt.hash(plain, ROUNDS);

const isBcryptHash = (stored) => typeof stored === "string" && /^\$2[aby]\$/.test(stored);

// Returns { ok, needsRehash }. Passwords saved by the first version of the app were
// AES-encrypted with PASS_SECRET; those still verify once, then get re-hashed with bcrypt.
const verifyPassword = async (plain, stored) => {
    if (typeof plain !== "string" || !stored) return { ok: false };
    if (isBcryptHash(stored)) return { ok: await bcrypt.compare(plain, stored), needsRehash: false };

    if (!config.legacyPassSecret) return { ok: false };
    try {
        const decrypted = CryptoJS.AES.decrypt(stored, config.legacyPassSecret).toString(CryptoJS.enc.Utf8);
        return { ok: decrypted.length > 0 && decrypted === plain, needsRehash: true };
    } catch {
        return { ok: false };
    }
};

module.exports = { hashPassword, verifyPassword };
