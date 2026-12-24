const mongoose = require("mongoose")

const ORDER_STATUSES = ["pending_payment", "placed", "processing", "shipped", "delivered", "cancelled", "pending"]; // "pending" = legacy
const PAYMENT_STATUSES = ["unpaid", "paid", "refunded", "failed"];
const PAYMENT_METHODS = ["cod", "card"];

const OrderSchema = new mongoose.Schema({
    // Human-readable unique id shown to customers, e.g. ORD-20261224-7F3K9Q.
    orderNumber: { type: String, unique: true, sparse: true },
    userId: { type: String, required: true, index: true },
    // Snapshot of what was bought, so later product edits don't change past orders.
    items: [
        {
            productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product" },
            title: String,
            img: String,
            price: Number,
            quantity: { type: Number, min: 1 },
            size: { type: String, default: "" },
            color: { type: String, default: "" },
        }
    ],
    // Legacy field from the first version of the app; new orders use `items`.
    products: [
        {
            productId: { type: String },
            quantity: { type: Number, default: 1 }
        }
    ],
    subtotal: { type: Number, default: 0 },
    shippingFee: { type: Number, default: 0 },
    amount: { type: Number, required: true }, // grand total
    currency: { type: String, default: "inr" },
    address: { type: Object, required: true },
    status: { type: String, enum: ORDER_STATUSES, default: "placed" },
    paymentMethod: { type: String, enum: PAYMENT_METHODS, default: "cod" },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, default: "unpaid" },
    stripeSessionId: { type: String, index: true, sparse: true },
    paymentIntentId: { type: String },
    paidAt: Date,
    // Whether reserved stock has been returned (on cancel), so it is never returned twice.
    stockReleased: { type: Boolean, default: false },
    statusHistory: [
        {
            status: String,
            note: { type: String, default: "" },
            at: { type: Date, default: Date.now },
        }
    ],
},
{ timestamps: true }
);

OrderSchema.statics.STATUSES = ORDER_STATUSES;

module.exports = mongoose.model("Order", OrderSchema)
