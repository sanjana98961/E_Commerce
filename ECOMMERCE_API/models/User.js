const mongoose = require("mongoose")

const AddressSchema = new mongoose.Schema({
    fullName: { type: String, required: [true, "Full name is required"], trim: true, maxlength: 100 },
    phone: { type: String, required: [true, "Phone is required"], trim: true, match: [/^[0-9+\-\s()]{7,20}$/, "Enter a valid phone number"] },
    line1: { type: String, required: [true, "Address line 1 is required"], trim: true, maxlength: 200 },
    line2: { type: String, trim: true, maxlength: 200, default: "" },
    city: { type: String, required: [true, "City is required"], trim: true, maxlength: 100 },
    state: { type: String, required: [true, "State is required"], trim: true, maxlength: 100 },
    postalCode: { type: String, required: [true, "Postal code is required"], trim: true, match: [/^[A-Za-z0-9\s-]{3,12}$/, "Enter a valid postal code"] },
    country: { type: String, trim: true, maxlength: 100, default: "India" },
    isDefault: { type: Boolean, default: false },
});

const UserSchema = new mongoose.Schema({
    username: {
        type: String,
        required: true,
        unique: true,
        trim: true,
    },
    email: {
        type: String,
        required: true,
        unique: true,
        trim: true,
        lowercase: true,
    },
    password: {
        type: String,
        required: true,
        select: false, // never returned unless explicitly requested
    },
    firstName: { type: String, trim: true, maxlength: 50, default: "" },
    lastName: { type: String, trim: true, maxlength: 50, default: "" },
    isAdmin: {
        type: Boolean,
        default: false,
    },
    // Bumped on password change so tokens issued before it stop working.
    tokenVersion: { type: Number, default: 0 },
    addresses: [AddressSchema],
    wishlist: [{ type: mongoose.Schema.Types.ObjectId, ref: "Product" }],

}, { timestamps: true })

UserSchema.set("toJSON", {
    transform: (doc, ret) => {
        delete ret.password;
        delete ret.tokenVersion;
        delete ret.__v;
        return ret;
    },
});

module.exports = mongoose.model("User", UserSchema)
