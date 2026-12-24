const mongoose = require("mongoose")

// One cart per user. Only product ids and quantities are stored:
// prices and stock are always read from the Product collection.
const CartSchema = new mongoose.Schema({
    userId: { type: String, required: true, unique: true },
    products: [
        {
            productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
            quantity: { type: Number, default: 1, min: 1 },
            size: { type: String, default: "" },
            color: { type: String, default: "" },
        }
    ]
},
{ timestamps: true }
);

module.exports = mongoose.model("Cart", CartSchema)
