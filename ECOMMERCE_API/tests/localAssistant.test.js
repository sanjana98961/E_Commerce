// Voice shopping assistant (free built-in engine): English, Hinglish and Hindi requests
// against the real actions and an in-memory MongoDB, plus the server-side safety checks.
// Run with: npm test
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret";
process.env.SHIPPING_FEE = "49";
process.env.FREE_SHIPPING_THRESHOLD = "999";

const { test, before, after, describe } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const request = require("supertest");
const { MongoMemoryServer } = require("mongodb-memory-server");

const app = require("../app");
const Product = require("../models/Product");
const Category = require("../models/Category");
const Cart = require("../models/Cart");
const Order = require("../models/Order");
const User = require("../models/User");
const AssistantConversation = require("../models/AssistantConversation");
const { parsePrice, normalize, detectLang } = require("../utils/assistant/localEngine");
const { executeTool } = require("../utils/assistant/tools");

let mongo;
const api = () => request(app);
let rid = 0;
const p = {};
let alice, bob;

// One conversation per describe block; returns the response body.
const session = (token) => {
    let conversationId;
    let guestCart = [];
    return async (body) => {
        const req = api().post("/api/assistant/chat");
        if (token) req.set({ token: `Bearer ${token}` });
        const res = await req.send({ requestId: `l${++rid}`, conversationId, page: "/", guestCart, ...(typeof body === "string" ? { message: body } : body) });
        assert.equal(res.status, 200, JSON.stringify(res.body));
        conversationId = res.body.conversationId;
        if (res.body.guestCart) guestCart = res.body.guestCart.items.map((i) => ({ productId: i.product._id, quantity: i.quantity, size: i.size, color: i.color }));
        return res.body;
    };
};

before(async () => {
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri());
    await Promise.all(mongoose.modelNames().map((m) => mongoose.model(m).syncIndexes()));
    await Category.create([{ name: "Shoes", slug: "shoes" }, { name: "Men", slug: "men" }]);
    const base = { desc: "Comfortable everyday wear.", img: "https://img.example/x.png" };
    p.puma = await Product.create({ ...base, title: "Puma Runner", price: 1800, stock: 5, categories: ["shoes"], color: ["black", "white"], size: ["8", "9"] });
    p.nike = await Product.create({ ...base, title: "Nike Air", price: 2500, stock: 3, categories: ["shoes"], color: ["black"], size: ["9"] });
    p.slip = await Product.create({ ...base, title: "Canvas Slip-on", price: 900, stock: 10, categories: ["shoes"], color: ["white"], size: ["8"] });
    p.tee = await Product.create({ ...base, title: "Classic Tee", price: 499, stock: 4, categories: ["men"], color: ["black"], size: ["M"] });
    const reg = await api().post("/api/auth/register").send({ username: "alice", email: "alice@example.com", password: "Passw0rd!", firstName: "Alice" });
    alice = { token: reg.body.accessToken };
    const reg2 = await api().post("/api/auth/register").send({ username: "bob", email: "bob@example.com", password: "Passw0rd!", firstName: "Bob" });
    bob = { token: reg2.body.accessToken };
    await api().post("/api/users/me/addresses").set({ token: `Bearer ${alice.token}` })
        .send({ fullName: "Alice A", phone: "9876543210", line1: "1 Main St", city: "Noida", state: "UP", postalCode: "201301" });
});

after(async () => {
    await mongoose.disconnect();
    await mongo.stop();
});

describe("basic engine: parsing", () => {
    test("prices, languages and Hindi words", () => {
        assert.deepEqual(parsePrice(normalize("shoes under 2000")), { max: 2000 });
        assert.deepEqual(parsePrice(normalize("2k ke andar joote")), { max: 2000 });
        assert.deepEqual(parsePrice(normalize("do hazar se kam")), { max: 2000 });
        assert.deepEqual(parsePrice(normalize("between 500 and 1,500")), { min: 500, max: 1500 });
        assert.deepEqual(parsePrice(normalize("1000 se zyada")), { min: 1000 });
        assert.equal(detectLang("जूते दिखाओ"), "hi");
        assert.equal(detectLang("mujhe joote dikhao"), "hinglish");
        assert.equal(detectLang("show me shoes"), "en");
        assert.match(normalize("काले जूते दिखाओ"), /black shoes dikhao/);
    });

    test("status and input validation", async () => {
        assert.deepEqual((await api().get("/api/assistant/status")).body, { enabled: true });
        assert.equal((await api().post("/api/assistant/chat").send({ message: "hi" })).status, 400); // no requestId
        assert.equal((await api().post("/api/assistant/chat").send({ requestId: "v1", message: "" })).status, 400);
        assert.equal((await api().post("/api/assistant/chat").send({ requestId: "v2", message: "x".repeat(501) })).status, 400);
    });
});

describe("basic engine: guest shopping in English", () => {
    const say = session();

    test("search with a budget, then refine by colour", async () => {
        const r1 = await say("show me shoes under 2000");
        assert.deepEqual(r1.products.map((x) => x.title).sort(), ["Canvas Slip-on", "Puma Runner"]);
        assert.match(r1.reply, /found 2 products/i);
        assert.match(r1.resultsPath, /^\/productlist\/shoes\?/);
        const r2 = await say("only black ones");
        assert.deepEqual(r2.products.map((x) => x.title), ["Puma Runner"]); // still under 2000
    });

    test("add asks for size, then adds to the guest cart", async () => {
        await say("show me shoes");
        const r1 = await say("add the puma one to cart");
        assert.match(r1.reply, /sizes 8, 9/);
        const r2 = await say("9");
        assert.match(r2.reply, /colour/i); // two colours
        const r3 = await say("black");
        assert.match(r3.reply, /Added 1 × Puma Runner/);
        assert.equal(r3.guestCart.items[0].size, "9");
        assert.equal(r3.guestCart.items[0].color, "black");
    });

    test("one more, total, remove", async () => {
        const r1 = await say("one more");
        assert.match(r1.reply, /2 × Puma Runner/);
        const r2 = await say("what's my total");
        assert.match(r2.reply, /₹3,600/);
        const r3 = await say("remove the puma");
        assert.match(r3.reply, /Removed Puma Runner/);
        assert.equal(r3.guestCart.items.length, 0);
    });

    test("orders need sign-in; unknown text gets help", async () => {
        assert.match((await say("show my orders")).reply, /sign in/i);
        assert.match((await say("blorp zzz")).reply, /couldn't find|didn't understand/i);
    });
});

describe("basic engine: signed-in, Hinglish and Hindi", () => {
    let s;

    test("Hinglish search, ordinal add, confirmation flow for clearing", async () => {
        s = session(alice.token);
        const r1 = await s("mujhe 2000 ke andar joote dikhao, sabse saste pehle");
        assert.equal(r1.products[0].title, "Canvas Slip-on");
        assert.match(r1.reply, /product mile/);
        const r2 = await s("pehla wala cart mein daal do");
        assert.match(r2.reply, /Canvas Slip-on cart mein daal diya/);
        assert.equal((await Cart.findOne().lean()).products.length, 1);

        const r3 = await s("cart khaali kar do");
        assert.ok(r3.confirmation, "asks before clearing");
        assert.match(r3.reply, /aage badhun/);
        const r4 = await s("nahi");
        assert.match(r4.reply, /kuch nahi kiya/);
        assert.equal((await Cart.findOne().lean()).products.length, 1);
    });

    test("Hindi: place a COD order only after confirming", async () => {
        const r1 = await s("ऑर्डर कर दो");
        assert.ok(r1.confirmation, JSON.stringify(r1));
        assert.equal(await Order.countDocuments(), 0);
        const r2 = await s({ confirm: { actionId: r1.confirmation.actionId, decision: "confirm" } });
        assert.match(r2.reply, /ऑर्डर ORD-/); // the tap is answered in the conversation's language
        assert.equal(await Order.countDocuments(), 1);
        const r3 = await s("मेरे ऑर्डर दिखाओ");
        assert.match(r3.reply, /1 order/);
    });

    test("cancel the latest order, with confirmation", async () => {
        const r1 = await s("cancel my order");
        assert.ok(r1.confirmation);
        const r2 = await s("yes");
        assert.match(r2.reply, /cancel/i);
        assert.equal((await Order.findOne().lean()).status, "cancelled");
    });

    test("navigation and account", async () => {
        const r1 = await s("open my wishlist");
        assert.equal(r1.navigate, "/wishlist");
        assert.match((await s("am I logged in?")).reply, /Alice/);
        const r3 = await s("log me out");
        assert.equal(r3.logout, true);
    });
});

describe("basic engine: product questions and wishlist", () => {
    let s;

    test("'iska price kya hai' and Hindi details use the product in focus", async () => {
        s = session(alice.token);
        await s("show me nike");
        assert.match((await s("iska price kya hai")).reply, /Nike Air: ₹2,500/);
        assert.match((await s("इसके बारे में बताओ")).reply, /Nike Air/);
    });

    test("wishlist: add, show, move to cart, remove; guests are asked to sign in", async () => {
        const r1 = await s("isko wishlist mein daal do");
        assert.match(r1.reply, /Nike Air wishlist mein save/);
        assert.equal(r1.wishlist.length, 1);
        await s("show me puma");
        await s("add it to my wishlist");
        const r2 = await s("show my wishlist");
        assert.match(r2.reply, /2 items/);
        assert.equal(r2.products.length, 2);
        const r3 = await s("move nike from wishlist to cart");
        assert.match(r3.reply, /Moved Nike Air/);
        assert.equal(r3.cart.items.length, 1);
        const r4 = await s("remove puma from wishlist");
        assert.match(r4.reply, /Removed Puma Runner from your wishlist/);
        const user = await User.findOne({ username: "alice" }).lean();
        assert.equal(user.wishlist.length, 0);
        const guest = session();
        assert.match((await guest("show my wishlist")).reply, /sign in/i);
    });
});

describe("assistant safety (server side)", () => {
    const ctxFor = (conv) => ({ user: null, userName: null, conv, guestCart: null, effects: {}, done: new Map() });

    test("bad action input is rejected", async () => {
        const ctx = ctxFor(new AssistantConversation());
        const bad = await executeTool(ctx, "get_product_details", { product_id: "not-an-id" });
        assert.ok(bad.isError);
        assert.match(bad.content.error, /product_id/);
        assert.match((await executeTool(ctx, "search_products", { query: "x", drop: "table" })).content.error, /Unknown argument/);
        assert.match((await executeTool(ctx, "nope", {})).content.error, /Unknown tool/);
        assert.equal((await executeTool(ctx, "get_order_history", {})).content.error, "login_required");
    });

    test("guest cart: options required, stock enforced, prices from the database", async () => {
        const say = session();
        await say("show me shoes");
        const r = await api().post("/api/assistant/chat").send({
            requestId: "g-price", message: "what's my total",
            guestCart: [{ productId: String(p.slip._id), quantity: 1, size: "8", color: "white", price: 1 }],
        });
        assert.match(r.body.reply, /₹900/); // the browser's price is ignored
        const r2 = await api().post("/api/assistant/chat").send({ requestId: "g-stock", message: "add 5 more", conversationId: r.body.conversationId,
            guestCart: [{ productId: String(p.nike._id), quantity: 1, size: "9", color: "black" }] });
        assert.match(r2.body.reply, /Only|stock/i);
    });

    test("a retried request runs once; one request at a time", async () => {
        const s = session(alice.token);
        await s("show me canvas");
        const body = { requestId: "same-request", message: "add the first one" };
        const first = await api().post("/api/assistant/chat").set({ token: `Bearer ${alice.token}` }).send(body);
        const again = await api().post("/api/assistant/chat").set({ token: `Bearer ${alice.token}` }).send({ ...body, conversationId: first.body.conversationId });
        assert.deepEqual(again.body, first.body);
        await AssistantConversation.updateOne({ _id: first.body.conversationId }, { lockedUntil: new Date(Date.now() + 60000) });
        const busy = await api().post("/api/assistant/chat").set({ token: `Bearer ${alice.token}` })
            .send({ requestId: "busy-1", message: "hi", conversationId: first.body.conversationId });
        assert.equal(busy.status, 409);
    });

    test("a confirmation must be answered in the very next message", async () => {
        const s = session(alice.token);
        const before = (await Cart.findOne().lean()).products.length;
        assert.ok(before > 0);
        assert.ok((await s("clear my cart")).confirmation);
        await s("show me shoes");
        const r = await s("yes");
        assert.equal(r.confirmation, null);
        assert.equal((await Cart.findOne().lean()).products.length, before);
    });

    test("another user can't see or cancel someone's order; conversations are private", async () => {
        const s = session(alice.token);
        await s("show me canvas");
        await s("add the first one");
        const placed = await s("place my order");
        await s({ confirm: { actionId: placed.confirmation.actionId, decision: "confirm" } });
        const order = await Order.findOne({ status: { $ne: "cancelled" } }).lean();
        const b = session(bob.token);
        assert.match((await b(`cancel order ${order.orderNumber}`)).reply, /no order with that number/i);
        assert.match((await b(`status of ${order.orderNumber}`)).reply, /no order with that number/i);

        const mine = await api().post("/api/assistant/chat").set({ token: `Bearer ${alice.token}` }).send({ requestId: "priv-1", message: "hi" });
        const stolen = await api().post("/api/assistant/chat").set({ token: `Bearer ${bob.token}` })
            .send({ requestId: "priv-2", message: "hi", conversationId: mine.body.conversationId });
        assert.notEqual(stolen.body.conversationId, mine.body.conversationId);
        assert.equal(stolen.body.reset, true);
        await api().delete(`/api/assistant/conversations/${mine.body.conversationId}`); // as a guest
        assert.ok(await AssistantConversation.findById(mine.body.conversationId));
    });

    test("a guest conversation continues after signing in", async () => {
        const g = await api().post("/api/assistant/chat").send({ requestId: "gs-1", message: "show me shoes" });
        const signedIn = await api().post("/api/assistant/chat").set({ token: `Bearer ${bob.token}` })
            .send({ requestId: "gs-2", conversationId: g.body.conversationId, message: "add the first one" });
        assert.equal(signedIn.body.conversationId, g.body.conversationId);
        assert.match(signedIn.body.reply, /Added|size/);
    });
});
