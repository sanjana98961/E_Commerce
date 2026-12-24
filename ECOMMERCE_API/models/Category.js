const mongoose = require("mongoose")

const slugify = (s) => String(s).toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

const CategorySchema = new mongoose.Schema({
    name: { type: String, required: [true, "Name is required"], unique: true, trim: true, maxlength: 60 },
    // Stored in Product.categories, used in URLs (/productlist/:slug).
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    img: { type: String, trim: true, default: "" },
    description: { type: String, trim: true, maxlength: 300, default: "" },
}, { timestamps: true });

CategorySchema.pre("validate", function (next) {
    if (!this.slug && this.name) this.slug = slugify(this.name);
    next();
});

CategorySchema.statics.slugify = slugify;

module.exports = mongoose.model("Category", CategorySchema)
