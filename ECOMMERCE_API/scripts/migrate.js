// One-time upgrade of data saved by the first version of the app. Safe to run again.
//
//   npm run migrate                      (products without stock get 10, or 0 if inStock was false)
//   npm run migrate -- --default-stock=25
//   npm run migrate -- --dry-run         (only reports what would change)
//
// What it does:
//  - Product.price stored as text ("40")  -> number (40)
//  - Product.color stored as text ("red") -> ["red"]
//  - Product.stock missing                -> --default-stock (inStock:false -> 0)
//  - Product.categories                   -> lower-case slugs, and a Category for each one
//  - Users' emails                        -> lower case (login compares lower case)
//  - Duplicate carts for one user         -> keeps the most recently updated
const config = require("../config");
const mongoose = require("mongoose");
const Product = require("../models/Product");
const Category = require("../models/Category");
const Cart = require("../models/Cart");
const User = require("../models/User");

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const stockArg = args.find((a) => a.startsWith("--default-stock="));
const defaultStock = stockArg ? parseInt(stockArg.split("=")[1], 10) : 10;
if (!Number.isInteger(defaultStock) || defaultStock < 0) {
    console.error("--default-stock must be a whole number of 0 or more");
    process.exit(1);
}

const run = async () => {
    await mongoose.connect(config.mongoUrl);
    const products = mongoose.connection.collection("products");
    const report = {};

    // Prices stored as strings.
    const stringPrices = await products.find({ price: { $type: "string" } }).toArray();
    report.pricesConverted = 0;
    for (const p of stringPrices) {
        const price = Number(String(p.price).replace(/[^0-9.]/g, ""));
        if (!Number.isFinite(price)) {
            console.warn(`  ! "${p.title}" has a price that isn't a number ("${p.price}"); fix it in the admin panel.`);
            continue;
        }
        if (!dryRun) await products.updateOne({ _id: p._id }, { $set: { price } });
        report.pricesConverted++;
    }

    // Single colour string -> array.
    const colorFilter = { color: { $type: "string" } };
    report.colorsConverted = await products.countDocuments(colorFilter);
    if (!dryRun) await products.updateMany(colorFilter, [{ $set: { color: { $cond: [{ $eq: ["$color", ""] }, [], ["$color"]] } } }]);

    // Missing stock.
    const noStock = { stock: { $exists: false } };
    report.stockSet = await products.countDocuments(noStock);
    if (!dryRun) {
        await products.updateMany({ ...noStock, inStock: false }, { $set: { stock: 0 } });
        await products.updateMany(noStock, { $set: { stock: defaultStock } });
    }

    // Categories -> slugs, plus Category documents.
    const all = await products.find({}, { projection: { categories: 1, img: 1 } }).toArray();
    const firstImage = {};
    report.categoriesNormalised = 0;
    for (const p of all) {
        const original = Array.isArray(p.categories) ? p.categories : p.categories ? [p.categories] : [];
        const slugs = [...new Set(original.map((c) => Category.slugify(c)).filter(Boolean))];
        slugs.forEach((s) => { firstImage[s] = firstImage[s] || p.img; });
        if (JSON.stringify(slugs) !== JSON.stringify(original)) {
            report.categoriesNormalised++;
            if (!dryRun) await products.updateOne({ _id: p._id }, { $set: { categories: slugs } });
        }
    }
    report.categoriesCreated = [];
    for (const slug of Object.keys(firstImage)) {
        if (await Category.exists({ slug })) continue;
        report.categoriesCreated.push(slug);
        if (!dryRun) {
            const name = slug.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
            await Category.create({ name, slug, img: firstImage[slug] || "" });
        }
    }

    // Remove the old stored inStock flag; it is now derived from stock.
    if (!dryRun) await products.updateMany({ inStock: { $exists: true } }, { $unset: { inStock: "" } });

    // Emails to lower case (skipping any that would clash).
    const users = await mongoose.connection.collection("users").find({}, { projection: { email: 1 } }).toArray();
    report.emailsLowercased = 0;
    for (const u of users) {
        const lower = String(u.email || "").toLowerCase();
        if (lower && lower !== u.email) {
            const clash = users.some((o) => String(o._id) !== String(u._id) && String(o.email).toLowerCase() === lower);
            if (clash) { console.warn(`  ! Two accounts share the email ${lower}; left unchanged.`); continue; }
            report.emailsLowercased++;
            if (!dryRun) await mongoose.connection.collection("users").updateOne({ _id: u._id }, { $set: { email: lower } });
        }
    }

    // Duplicate carts (the new schema allows one per user).
    const dupes = await Cart.aggregate([{ $group: { _id: "$userId", ids: { $push: { id: "$_id", at: "$updatedAt" } }, n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }]);
    report.duplicateCartsRemoved = 0;
    for (const d of dupes) {
        const sorted = d.ids.sort((a, b) => new Date(b.at) - new Date(a.at));
        const remove = sorted.slice(1).map((x) => x.id);
        report.duplicateCartsRemoved += remove.length;
        if (!dryRun) await Cart.deleteMany({ _id: { $in: remove } });
    }

    if (!dryRun) {
        await Promise.all([Product.syncIndexes(), Category.syncIndexes(), Cart.syncIndexes(), User.syncIndexes(), mongoose.model("Order").syncIndexes()]);
    }

    console.log(dryRun ? "Dry run – nothing was changed:" : "Migration complete:", report);
    await mongoose.disconnect();
};

require("../models/Order");
run().catch(async (err) => {
    console.error("Migration failed:", err);
    await mongoose.disconnect();
    process.exit(1);
});
