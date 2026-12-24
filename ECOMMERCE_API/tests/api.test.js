// End-to-end API tests against an in-memory MongoDB and a fake Stripe client.
// Run with: npm test
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret";
process.env.PASS_SECRET = "legacy-secret";
process.env.STRIPE_SECRET = "sk_test_fake"; // enables card flow; the client below replaces the real one
process.env.SHIPPING_FEE = "49";
process.env.FREE_SHIPPING_THRESHOLD = "999";
process.env.CLIENT_URL = "http://localhost:3000";

const { test, before, after, describe } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const request = require("supertest");
const CryptoJS = require("crypto-js");
const { MongoMemoryServer } = require("mongodb-memory-server");

const app = require("../app");
const User = require("../models/User");
const Product = require("../models/Product");
const { setStripeClient } = require("../utils/orderService");

// ---- fake Stripe ----
const sessions = new Map();
const refunds = [];
setStripeClient({
    checkout: {
        sessions: {
            create: async (params) => {
                const id = `cs_test_${sessions.size + 1}`;
                const s = { id, url: `https://checkout.stripe.test/${id}`, status: "open", payment_status: "unpaid", params, payment_intent: null };
                sessions.set(id, s);
                return s;
            },
            retrieve: async (id) => sessions.get(id),
        },
    },
    refunds: { create: async (p) => { refunds.push(p); return { id: "re_1" }; } },
});

let mongo;
const api = () => request(app);
const auth = (token) => ({ token: `Bearer ${token}` });

const register = async (overrides = {}) => {
    const n = Math.random().toString(36).slice(2, 8);
    const body = { username: `user_${n}`, email: `user_${n}@example.com`, password: "Passw0rd!", ...overrides };
    const res = await api().post("/api/auth/register").send(body);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return { ...res.body, password: body.password, token: res.body.accessToken };
};

let admin, alice, bob;
const products = {};

before(async () => {
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri());
    await Promise.all(mongoose.modelNames().map((m) => mongoose.model(m).syncIndexes()));

    admin = await register({ username: "admin_user", email: "admin@example.com" });
    await User.updateOne({ _id: admin._id }, { isAdmin: true });
    alice = await register({ username: "alice", email: "alice@example.com", firstName: "Alice" });
    bob = await register({ username: "bob", email: "bob@example.com" });
});

after(async () => {
    await mongoose.disconnect();
    await mongo.stop();
});

describe("auth", () => {
    test("register validates input", async () => {
        const bad = await api().post("/api/auth/register").send({ username: "x", email: "nope", password: "short" });
        assert.equal(bad.status, 400);
        assert.ok(bad.body.details.username && bad.body.details.email && bad.body.details.password);
    });

    test("register rejects duplicate email (any case) and username", async () => {
        const dupEmail = await api().post("/api/auth/register").send({ username: "alice2", email: "ALICE@example.com", password: "Passw0rd!" });
        assert.equal(dupEmail.status, 409);
        const dupUser = await api().post("/api/auth/register").send({ username: "ALICE", email: "a2@example.com", password: "Passw0rd!" });
        assert.equal(dupUser.status, 409);
    });

    test("register cannot create an admin and never returns the password", async () => {
        const res = await api().post("/api/auth/register").send({ username: "sneaky", email: "s@example.com", password: "Passw0rd!", isAdmin: true });
        assert.equal(res.status, 201);
        assert.equal(res.body.isAdmin, false);
        assert.equal(res.body.password, undefined);
        const stored = await User.findById(res.body._id).select("+password");
        assert.match(stored.password, /^\$2[aby]\$/); // bcrypt
    });

    test("login by email or username; wrong password is rejected", async () => {
        assert.equal((await api().post("/api/auth/login").send({ identifier: "alice@example.com", password: "Passw0rd!" })).status, 200);
        assert.equal((await api().post("/api/auth/login").send({ userName: "Alice", password: "Passw0rd!" })).status, 200);
        const wrong = await api().post("/api/auth/login").send({ identifier: "alice", password: "nope" });
        assert.equal(wrong.status, 401);
        assert.equal(wrong.body.accessToken, undefined);
    });

    test("legacy AES password logs in once and is upgraded to bcrypt", async () => {
        await mongoose.connection.collection("users").insertOne({
            username: "legacy", email: "legacy@example.com", isAdmin: false,
            password: CryptoJS.AES.encrypt("oldpass", "legacy-secret").toString(),
        });
        const res = await api().post("/api/auth/login").send({ username: "legacy", password: "oldpass" });
        assert.equal(res.status, 200);
        const stored = await User.findOne({ username: "legacy" }).select("+password");
        assert.match(stored.password, /^\$2[aby]\$/);
        assert.equal((await api().post("/api/auth/login").send({ username: "legacy", password: "oldpass" })).status, 200);
    });
});

describe("authorization", () => {
    test("missing or bad token is 401", async () => {
        assert.equal((await api().get("/api/carts/me")).status, 401);
        assert.equal((await api().get("/api/carts/me").set(auth("garbage"))).status, 401);
    });

    test("normal users can't use admin endpoints, even claiming isAdmin in the body", async () => {
        const res = await api().post("/api/products").set(auth(alice.token)).send({ user: { isAdmin: true }, title: "x" });
        assert.equal(res.status, 403);
        assert.equal((await api().get("/api/admin/stats").set(auth(alice.token))).status, 403);
        assert.equal((await api().get("/api/users").set(auth(alice.token))).status, 403);
        assert.equal((await api().get("/api/orders").set(auth(alice.token))).status, 403);
    });

    test("a user can't edit another user", async () => {
        const res = await api().put(`/api/users/${bob._id}`).set(auth(alice.token)).send({ firstName: "Hacked" });
        assert.equal(res.status, 403);
    });
});

describe("catalogue (admin)", () => {
    test("admin creates categories and products with validation", async () => {
        const men = await api().post("/api/categories").set(auth(admin.token)).send({ name: "Men", img: "https://img.test/men.jpg" });
        assert.equal(men.status, 201);
        assert.equal(men.body.slug, "men");
        await api().post("/api/categories").set(auth(admin.token)).send({ name: "Women" });

        const invalid = await api().post("/api/products").set(auth(admin.token)).send({ title: "", price: -1, stock: 1.5 });
        assert.equal(invalid.status, 400);
        assert.ok(invalid.body.details.price && invalid.body.details.stock && invalid.body.details.title);

        const unknownCat = await api().post("/api/products").set(auth(admin.token))
            .send({ title: "T", desc: "d", img: "https://img.test/t.jpg", price: 10, stock: 1, categories: ["nope"] });
        assert.equal(unknownCat.status, 400);

        const make = async (key, body) => {
            const res = await api().post("/api/products").set(auth(admin.token)).send({ desc: "Nice", img: `https://img.test/${key}.jpg`, ...body });
            assert.equal(res.status, 201, JSON.stringify(res.body));
            products[key] = res.body;
        };
        await make("shirt", { title: "Blue Shirt", price: 500, stock: 10, categories: ["men"], size: ["M", "L"], color: ["blue"] });
        await make("tee", { title: "Plain Tee", price: 200, stock: 3, categories: ["men"], featured: true });
        await make("dress", { title: "Summer Dress", price: 1200, stock: 1, categories: ["women"], size: "S, M" });
        await make("cap", { title: "Cap", price: 99, stock: 0, categories: ["men"] });
        assert.equal(products.cap.inStock, false);
        assert.deepEqual(products.dress.size, ["S", "M"]);
    });

    test("listing supports search, category, sort, pagination and filters", async () => {
        const search = await api().get("/api/products?search=shirt");
        assert.deepEqual(search.body.products.map((p) => p.title), ["Blue Shirt"]);

        const asc = await api().get("/api/products?category=men&sort=price_asc");
        assert.deepEqual(asc.body.products.map((p) => p.price), [99, 200, 500]);
        const desc = await api().get("/api/products?sort=price_desc&limit=2&page=2");
        assert.deepEqual(desc.body.products.map((p) => p.price), [200, 99]);
        assert.equal(desc.body.totalPages, 2);

        const featured = await api().get("/api/products?featured=true");
        assert.deepEqual(featured.body.products.map((p) => p.title), ["Plain Tee"]);

        const filters = await api().get("/api/products/filters");
        assert.deepEqual(filters.body.colors, ["blue"]);

        const cats = await api().get("/api/categories");
        assert.equal(cats.body.find((c) => c.slug === "men").productCount, 3);

        assert.equal((await api().get(`/api/products/find/${products.shirt._id}`)).body.title, "Blue Shirt");
        assert.equal((await api().get("/api/products/find/notanid")).status, 400);
        assert.equal((await api().get(`/api/products/find/${new mongoose.Types.ObjectId()}`)).status, 404);
    });
});

describe("cart and wishlist", () => {
    test("cart enforces options and stock, and computes totals", async () => {
        const noSize = await api().post("/api/carts/me/items").set(auth(alice.token)).send({ productId: products.shirt._id });
        assert.equal(noSize.status, 400);
        assert.match(noSize.body.message, /size/i);

        const out = await api().post("/api/carts/me/items").set(auth(alice.token)).send({ productId: products.cap._id });
        assert.equal(out.status, 409);

        const add = await api().post("/api/carts/me/items").set(auth(alice.token)).send({ productId: products.tee._id, quantity: 2 });
        assert.equal(add.status, 201);
        const tooMany = await api().post("/api/carts/me/items").set(auth(alice.token)).send({ productId: products.tee._id, quantity: 2 });
        assert.equal(tooMany.status, 409);

        const line = add.body.items[0];
        assert.equal((await api().patch(`/api/carts/me/items/${line._id}`).set(auth(alice.token)).send({ quantity: 4 })).status, 409);
        const upd = await api().patch(`/api/carts/me/items/${line._id}`).set(auth(alice.token)).send({ quantity: 3 });
        assert.equal(upd.body.subtotal, 600);
        assert.equal(upd.body.shippingFee, 49);
        assert.equal(upd.body.total, 649);
        assert.equal(upd.body.count, 3);

        const rm = await api().delete(`/api/carts/me/items/${line._id}`).set(auth(alice.token));
        assert.equal(rm.body.items.length, 0);
    });

    test("guest cart merge caps quantities and skips unavailable items", async () => {
        const res = await api().post("/api/carts/me/merge").set(auth(bob.token)).send({
            items: [
                { productId: products.dress._id, quantity: 5, size: "S" },
                { productId: products.cap._id, quantity: 1 },
                { productId: "bad", quantity: 1 },
            ],
        });
        assert.equal(res.status, 200);
        assert.equal(res.body.items.length, 1);
        assert.equal(res.body.items[0].quantity, 1); // only 1 dress in stock
        assert.equal(res.body.skipped.length, 2);
        await api().delete("/api/carts/me").set(auth(bob.token));
    });

    test("wishlist add, list, move to cart, remove", async () => {
        await api().post(`/api/wishlist/${products.tee._id}`).set(auth(alice.token));
        const list = await api().post(`/api/wishlist/${products.shirt._id}`).set(auth(alice.token));
        assert.equal(list.body.length, 2);

        const needsSize = await api().post(`/api/wishlist/${products.shirt._id}/move-to-cart`).set(auth(alice.token)).send({});
        assert.equal(needsSize.status, 400);

        const moved = await api().post(`/api/wishlist/${products.tee._id}/move-to-cart`).set(auth(alice.token)).send({});
        assert.equal(moved.status, 200);
        assert.equal(moved.body.wishlist.length, 1);
        assert.equal(moved.body.cart.items[0].product.title, "Plain Tee");

        const removed = await api().delete(`/api/wishlist/${products.shirt._id}`).set(auth(alice.token));
        assert.equal(removed.body.length, 0);
        await api().delete("/api/carts/me").set(auth(alice.token));
    });
});

const address = { fullName: "Alice A", phone: "9876543210", line1: "1 Main St", city: "Noida", state: "UP", postalCode: "201301" };

describe("orders", () => {
    test("checkout validates address and empty cart", async () => {
        const empty = await api().post("/api/orders").set(auth(alice.token)).send({ address, paymentMethod: "cod" });
        assert.equal(empty.status, 400);
        assert.match(empty.body.message, /empty/i);

        await api().post("/api/carts/me/items").set(auth(alice.token)).send({ productId: products.tee._id, quantity: 1 });
        const badAddr = await api().post("/api/orders").set(auth(alice.token)).send({ address: { ...address, phone: "x" }, paymentMethod: "cod" });
        assert.equal(badAddr.status, 400);
        await api().delete("/api/carts/me").set(auth(alice.token));
    });

    let codOrder;
    test("cash on delivery order uses server prices, reserves stock, clears cart", async () => {
        await api().post("/api/carts/me/items").set(auth(alice.token)).send({ productId: products.shirt._id, quantity: 2, size: "M" });
        const res = await api().post("/api/orders").set(auth(alice.token))
            .send({ address, saveAddress: true, paymentMethod: "cod", amount: 1, items: [{ price: 0 }] });
        assert.equal(res.status, 201, JSON.stringify(res.body));
        codOrder = res.body.order;
        assert.match(codOrder.orderNumber, /^ORD-\d{8}-[A-Z2-9]{6}$/);
        assert.equal(codOrder.subtotal, 1000);
        assert.equal(codOrder.shippingFee, 0); // over the free-shipping threshold
        assert.equal(codOrder.amount, 1000);
        assert.equal(codOrder.status, "placed");
        assert.equal(res.body.checkoutUrl, null);

        assert.equal((await Product.findById(products.shirt._id)).stock, 8);
        assert.equal((await api().get("/api/carts/me").set(auth(alice.token))).body.items.length, 0);
        assert.equal((await api().get("/api/users/me/addresses").set(auth(alice.token))).body.length, 1);
    });

    test("orders are private to their owner", async () => {
        const mine = await api().get("/api/orders/my").set(auth(alice.token));
        assert.equal(mine.body.orders.length, 1);
        assert.equal((await api().get(`/api/orders/${codOrder._id}`).set(auth(bob.token))).status, 404);
        assert.equal((await api().post(`/api/orders/${codOrder._id}/cancel`).set(auth(bob.token))).status, 404);
        assert.equal((await api().get(`/api/orders/${codOrder._id}`).set(auth(admin.token))).body.customer.username, "alice");
    });

    test("customer cancels a placed order and stock comes back", async () => {
        const res = await api().post(`/api/orders/${codOrder._id}/cancel`).set(auth(alice.token)).send({ reason: "Changed my mind" });
        assert.equal(res.status, 200);
        assert.equal(res.body.status, "cancelled");
        assert.equal((await Product.findById(products.shirt._id)).stock, 10);
        assert.equal((await api().post(`/api/orders/${codOrder._id}/cancel`).set(auth(alice.token))).status, 400);
        assert.equal((await Product.findById(products.shirt._id)).stock, 10); // not returned twice
    });

    test("two customers racing for the last item: exactly one wins", async () => {
        await api().post("/api/carts/me/items").set(auth(alice.token)).send({ productId: products.dress._id, size: "S" });
        await api().post("/api/carts/me/items").set(auth(bob.token)).send({ productId: products.dress._id, size: "M" });
        const [a, b] = await Promise.all([
            api().post("/api/orders").set(auth(alice.token)).send({ address, paymentMethod: "cod" }),
            api().post("/api/orders").set(auth(bob.token)).send({ address, paymentMethod: "cod" }),
        ]);
        assert.deepEqual([a.status, b.status].sort(), [201, 409]);
        assert.equal((await Product.findById(products.dress._id)).stock, 0);
        await api().delete("/api/carts/me").set(auth(alice.token));
        await api().delete("/api/carts/me").set(auth(bob.token));
    });

    test("card order: pending until Stripe says paid, then admin fulfils it", async () => {
        await api().post("/api/carts/me/items").set(auth(bob.token)).send({ productId: products.tee._id, quantity: 1 });
        const res = await api().post("/api/orders").set(auth(bob.token)).send({ address, paymentMethod: "card" });
        assert.equal(res.status, 201);
        assert.match(res.body.checkoutUrl, /checkout\.stripe\.test/);
        const order = res.body.order;
        assert.equal(order.status, "pending_payment");
        const session = sessions.get(`cs_test_${sessions.size}`);
        assert.equal(session.params.line_items[0].price_data.unit_amount, 20000); // 200.00 from the DB
        assert.equal(session.params.line_items[1].price_data.product_data.name, "Shipping");

        // Not paid yet: verifying must not mark it paid.
        let v = await api().post(`/api/orders/${order._id}/verify-payment`).set(auth(bob.token));
        assert.equal(v.body.paymentStatus, "unpaid");

        // Admin can't ship an unpaid card order.
        assert.equal((await api().patch(`/api/orders/${order._id}/status`).set(auth(admin.token)).send({ status: "shipped" })).status, 400);

        Object.assign(session, { status: "complete", payment_status: "paid", payment_intent: "pi_123" });
        v = await api().post(`/api/orders/${order._id}/verify-payment`).set(auth(bob.token));
        assert.equal(v.body.paymentStatus, "paid");
        assert.equal(v.body.status, "placed");

        const shipped = await api().patch(`/api/orders/${order._id}/status`).set(auth(admin.token)).send({ status: "shipped" });
        assert.equal(shipped.body.status, "shipped");
        assert.equal((await api().post(`/api/orders/${order._id}/cancel`).set(auth(bob.token))).status, 400);
        assert.equal((await api().patch(`/api/orders/${order._id}/status`).set(auth(admin.token)).send({ status: "placed" })).status, 400);
        const delivered = await api().patch(`/api/orders/${order._id}/status`).set(auth(admin.token)).send({ status: "delivered" });
        assert.deepEqual(delivered.body.statusHistory.map((h) => h.status), ["pending_payment", "placed", "shipped", "delivered"]);
    });

    test("cancelling a paid card order refunds it", async () => {
        await api().post("/api/carts/me/items").set(auth(bob.token)).send({ productId: products.tee._id, quantity: 1 });
        const { body } = await api().post("/api/orders").set(auth(bob.token)).send({ address, paymentMethod: "card" });
        Object.assign(sessions.get(`cs_test_${sessions.size}`), { status: "complete", payment_status: "paid", payment_intent: "pi_456" });
        const res = await api().post(`/api/orders/${body.order._id}/cancel`).set(auth(bob.token));
        assert.equal(res.body.status, "cancelled");
        assert.equal(res.body.paymentStatus, "refunded");
        assert.deepEqual(refunds.at(-1), { payment_intent: "pi_456" });
    });

    test("abandoned card payment: cancelling returns items to the cart", async () => {
        await api().post("/api/carts/me/items").set(auth(bob.token)).send({ productId: products.shirt._id, quantity: 1, size: "L" });
        const { body } = await api().post("/api/orders").set(auth(bob.token)).send({ address, paymentMethod: "card" });
        assert.equal((await Product.findById(products.shirt._id)).stock, 9);
        await api().post(`/api/orders/${body.order._id}/cancel`).set(auth(bob.token));
        assert.equal((await Product.findById(products.shirt._id)).stock, 10);
        const cart = await api().get("/api/carts/me").set(auth(bob.token));
        assert.equal(cart.body.items[0].size, "L");
    });

    test("COD order delivered by admin becomes paid", async () => {
        await api().post("/api/carts/me/items").set(auth(alice.token)).send({ productId: products.tee._id });
        const { body } = await api().post("/api/orders").set(auth(alice.token)).send({ addressId: (await User.findById(alice._id)).addresses[0]._id, paymentMethod: "cod" });
        for (const status of ["processing", "shipped", "delivered"]) {
            await api().patch(`/api/orders/${body.order._id}/status`).set(auth(admin.token)).send({ status });
        }
        const o = await api().get(`/api/orders/${body.order._id}`).set(auth(alice.token));
        assert.equal(o.body.paymentStatus, "paid");
    });
});

describe("account", () => {
    test("profile update checks for duplicate email", async () => {
        assert.equal((await api().put("/api/users/me").set(auth(alice.token)).send({ email: "bob@example.com" })).status, 400);
        const ok = await api().put("/api/users/me").set(auth(alice.token)).send({ firstName: "Alicia", isAdmin: true });
        assert.equal(ok.body.firstName, "Alicia");
        assert.equal(ok.body.isAdmin, false);
    });

    test("password change invalidates old tokens", async () => {
        const wrong = await api().put("/api/users/me/password").set(auth(bob.token)).send({ currentPassword: "nope", newPassword: "N3wPassword" });
        assert.equal(wrong.status, 400);
        const res = await api().put("/api/users/me/password").set(auth(bob.token)).send({ currentPassword: "Passw0rd!", newPassword: "N3wPassword" });
        assert.equal(res.status, 200);
        assert.equal((await api().get("/api/users/me").set(auth(bob.token))).status, 401);
        assert.equal((await api().get("/api/users/me").set(auth(res.body.accessToken))).status, 200);
        assert.equal((await api().post("/api/auth/login").send({ identifier: "bob", password: "N3wPassword" })).status, 200);
        bob.token = res.body.accessToken;
    });

    test("address book: add, set default, delete", async () => {
        const second = await api().post("/api/users/me/addresses").set(auth(alice.token)).send({ ...address, fullName: "Office", isDefault: true });
        assert.equal(second.body.length, 2);
        assert.equal(second.body.find((a) => a.isDefault).fullName, "Office");
        const office = second.body.find((a) => a.fullName === "Office");
        const del = await api().delete(`/api/users/me/addresses/${office._id}`).set(auth(alice.token));
        assert.equal(del.body.length, 1);
        assert.equal(del.body[0].isDefault, true);
        const invalid = await api().post("/api/users/me/addresses").set(auth(alice.token)).send({ fullName: "x" });
        assert.equal(invalid.status, 400);
    });
});

describe("admin", () => {
    test("dashboard stats and user list", async () => {
        const stats = await api().get("/api/admin/stats").set(auth(admin.token));
        assert.equal(stats.status, 200);
        assert.ok(stats.body.orders >= 5);
        assert.ok(stats.body.revenue > 0);
        assert.ok(stats.body.lowStock.some((p) => p.title === "Cap"));
        const users = await api().get("/api/users?search=ali").set(auth(admin.token));
        assert.equal(users.body.users[0].username, "alice");
        assert.equal(users.body.users[0].password, undefined);
    });

    test("role changes take effect on existing tokens immediately", async () => {
        await api().patch(`/api/users/${bob._id}/role`).set(auth(admin.token)).send({ isAdmin: true });
        assert.equal((await api().get("/api/admin/stats").set(auth(bob.token))).status, 200);
        await api().patch(`/api/users/${bob._id}/role`).set(auth(admin.token)).send({ isAdmin: false });
        assert.equal((await api().get("/api/admin/stats").set(auth(bob.token))).status, 403);
        assert.equal((await api().patch(`/api/users/${admin._id}/role`).set(auth(admin.token)).send({ isAdmin: false })).status, 400);
    });

    test("renaming a category slug updates its products; deleting removes it from them", async () => {
        const cats = (await api().get("/api/categories")).body;
        const women = cats.find((c) => c.slug === "women");
        await api().put(`/api/categories/${women._id}`).set(auth(admin.token)).send({ name: "Womens Wear" });
        assert.deepEqual((await Product.findById(products.dress._id)).categories, ["womens-wear"]);
        await api().delete(`/api/categories/${women._id}`).set(auth(admin.token));
        assert.deepEqual((await Product.findById(products.dress._id)).categories, []);
    });

    test("stock update and product edit", async () => {
        const res = await api().patch(`/api/products/${products.cap._id}/stock`).set(auth(admin.token)).send({ stock: 7 });
        assert.equal(res.body.inStock, true);
        const edit = await api().put(`/api/products/${products.cap._id}`).set(auth(admin.token)).send({ price: 149.5 });
        assert.equal(edit.body.price, 149.5);
        assert.equal(edit.body.title, "Cap");
    });

    test("newsletter subscription", async () => {
        assert.equal((await api().post("/api/newsletter").send({ email: "bad" })).status, 400);
        assert.equal((await api().post("/api/newsletter").send({ email: "fan@example.com" })).status, 201);
        assert.equal((await api().post("/api/newsletter").send({ email: "FAN@example.com" })).status, 201);
    });

    test("unknown API route is a JSON 404", async () => {
        const res = await api().get("/api/nope");
        assert.equal(res.status, 404);
        assert.ok(res.body.message);
    });
});
