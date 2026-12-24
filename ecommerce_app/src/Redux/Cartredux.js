import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { cartApi } from "../api";
import { getErrorMessage } from "../requestMethod";
import { logout } from "./Useredux";

// Logged-in users: the cart lives on the server and this slice mirrors it.
// Guests: the cart lives here (persisted in localStorage) and is merged into the
// server cart when they log in. Both use the same item shape:
//   { _id, product: { _id, title, img, price, stock, size, color }, quantity, size, color, lineTotal }

const emptyCart = { items: [], count: 0, subtotal: 0, shippingFee: 0, total: 0, hasStockIssues: false };

const isLoggedIn = (getState) => Boolean(getState().user.currentUser);

const guestTotals = (items) => {
    const subtotal = items.reduce((s, i) => s + i.product.price * i.quantity, 0);
    return {
        items: items.map((i) => ({ ...i, lineTotal: i.product.price * i.quantity, exceedsStock: i.quantity > i.product.stock })),
        count: items.reduce((s, i) => s + i.quantity, 0),
        subtotal,
        shippingFee: 0, // calculated by the server at checkout
        total: subtotal,
        hasStockIssues: items.some((i) => i.quantity > i.product.stock),
    };
};

// Size/colour rule shared with the API: one option is chosen automatically, several need a choice.
export const resolveOption = (options = [], chosen) => {
    const list = (options || []).filter(Boolean);
    if (!list.length) return { value: "" };
    if (chosen) return list.includes(chosen) ? { value: chosen } : { error: `"${chosen}" is not available` };
    if (list.length === 1) return { value: list[0] };
    return { error: "required" };
};

const fail = (err, rejectWithValue) => rejectWithValue(getErrorMessage(err));

export const fetchCart = createAsyncThunk("cart/fetch", async (_, { rejectWithValue }) => {
    try { return await cartApi.get(); } catch (err) { return fail(err, rejectWithValue); }
});

// { product (full product object), quantity, size, color }
export const addToCart = createAsyncThunk("cart/add", async ({ product, quantity = 1, size = "", color = "" }, { getState, rejectWithValue }) => {
    const sizeOpt = resolveOption(product.size, size);
    const colorOpt = resolveOption(product.color, color);
    if (sizeOpt.error) return rejectWithValue(sizeOpt.error === "required" ? "Please select a size" : `Size ${sizeOpt.error}`);
    if (colorOpt.error) return rejectWithValue(colorOpt.error === "required" ? "Please select a colour" : `Colour ${colorOpt.error}`);

    if (isLoggedIn(getState)) {
        try {
            return await cartApi.add({ productId: product._id, quantity, size: sizeOpt.value, color: colorOpt.value });
        } catch (err) { return fail(err, rejectWithValue); }
    }

    // Guest: same stock rule as the server, using the stock we last saw.
    const items = getState().cart.items;
    const inCart = items.filter((i) => i.product._id === product._id).reduce((s, i) => s + i.quantity, 0);
    if (product.stock <= 0) return rejectWithValue(`${product.title} is out of stock`);
    if (inCart + quantity > product.stock) {
        return rejectWithValue(`Only ${product.stock} of ${product.title} in stock${inCart ? ` (you have ${inCart} in your cart)` : ""}`);
    }
    const key = `${product._id}|${sizeOpt.value}|${colorOpt.value}`;
    const snapshot = { _id: product._id, title: product.title, img: product.img, price: product.price, stock: product.stock, size: product.size, color: product.color };
    const existing = items.find((i) => i._id === key);
    const next = existing
        ? items.map((i) => (i._id === key ? { ...i, product: snapshot, quantity: i.quantity + quantity } : i))
        : [...items, { _id: key, product: snapshot, quantity, size: sizeOpt.value, color: colorOpt.value }];
    return guestTotals(next);
});

export const updateCartQuantity = createAsyncThunk("cart/update", async ({ itemId, quantity }, { getState, rejectWithValue }) => {
    if (quantity < 1) return rejectWithValue("Quantity must be at least 1");
    if (isLoggedIn(getState)) {
        try { return await cartApi.update(itemId, quantity); } catch (err) { return fail(err, rejectWithValue); }
    }
    const items = getState().cart.items;
    const line = items.find((i) => i._id === itemId);
    if (!line) return rejectWithValue("This item is no longer in your cart");
    const others = items.filter((i) => i.product._id === line.product._id && i._id !== itemId).reduce((s, i) => s + i.quantity, 0);
    if (others + quantity > line.product.stock) return rejectWithValue(`Only ${line.product.stock} of ${line.product.title} in stock`);
    return guestTotals(items.map((i) => (i._id === itemId ? { ...i, quantity } : i)));
});

export const removeFromCart = createAsyncThunk("cart/remove", async (itemId, { getState, rejectWithValue }) => {
    if (isLoggedIn(getState)) {
        try { return await cartApi.remove(itemId); } catch (err) { return fail(err, rejectWithValue); }
    }
    return guestTotals(getState().cart.items.filter((i) => i._id !== itemId));
});

// Called right after login: sends the guest cart to the server and adopts the merged result.
export const mergeGuestCart = createAsyncThunk("cart/merge", async (_, { getState, rejectWithValue }) => {
    const guestItems = getState().cart.items.map((i) => ({ productId: i.product._id, quantity: i.quantity, size: i.size, color: i.color }));
    try {
        return guestItems.length ? await cartApi.merge(guestItems) : await cartApi.get();
    } catch (err) { return fail(err, rejectWithValue); }
});

const cartSlice = createSlice({
    name: "cart",
    initialState: { ...emptyCart, loading: false, error: null },
    reducers: {
        setCart: (state, action) => ({ ...state, ...action.payload, loading: false, error: null }),
        resetCart: () => ({ ...emptyCart, loading: false, error: null }),
    },
    extraReducers: (builder) => {
        const thunks = [fetchCart, addToCart, updateCartQuantity, removeFromCart, mergeGuestCart];
        thunks.forEach((t) => {
            builder.addCase(t.pending, (state) => { state.loading = true; state.error = null; });
            builder.addCase(t.fulfilled, (state, action) => {
                const { skipped, ...cart } = action.payload; // `skipped` is only informational
                return { ...state, ...cart, loading: false, error: null };
            });
            builder.addCase(t.rejected, (state, action) => { state.loading = false; state.error = action.payload || null; });
        });
        // The server keeps a logged-in user's cart; locally it starts empty after logout.
        builder.addCase(logout, () => ({ ...emptyCart, loading: false, error: null }));
    },
});

export const { setCart, resetCart } = cartSlice.actions;
export default cartSlice.reducer;
