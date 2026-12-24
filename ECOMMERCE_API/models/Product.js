const mongoose = require("mongoose")

const ProductSchema = new mongoose.Schema({
    title: { type: String, required: [true, "Title is required"], unique: true, trim: true, maxlength: 150 },
    desc: { type: String, required: [true, "Description is required"], trim: true, maxlength: 5000 },
    img: { type: String, required: [true, "Image URL is required"], trim: true },
    // Category slugs (see Category model).
    categories: { type: [String], default: [] },
    size: { type: [String], default: [] },
    // Was a single String; Mongoose reads old single values as a one-item array.
    color: { type: [String], default: [] },
    price: { type: Number, required: [true, "Price is required"], min: [0, "Price cannot be negative"] },
    stock: { type: Number, default: 0, min: [0, "Stock cannot be negative"], validate: { validator: Number.isInteger, message: "Stock must be a whole number" } },
    featured: { type: Boolean, default: false },

},
{ timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

// Availability is derived from stock so the two can never disagree.
ProductSchema.virtual("inStock").get(function () {
    return (this.stock || 0) > 0;
});

ProductSchema.index({ categories: 1 });
ProductSchema.index({ price: 1 });
ProductSchema.index({ createdAt: -1 });

module.exports = mongoose.model("Product", ProductSchema)
