import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { wishlistApi } from "../api";
import { getErrorMessage } from "../requestMethod";
import { logout } from "./Useredux";
import { setCart } from "./Cartredux";

// The wishlist is stored on the server, so it needs a logged-in user.

const fail = (err, rejectWithValue) => rejectWithValue(getErrorMessage(err));

export const fetchWishlist = createAsyncThunk("wishlist/fetch", async (_, { rejectWithValue }) => {
    try { return await wishlistApi.get(); } catch (err) { return fail(err, rejectWithValue); }
});

export const toggleWishlist = createAsyncThunk("wishlist/toggle", async (productId, { getState, rejectWithValue }) => {
    if (!getState().user.currentUser) return rejectWithValue("Please log in to use your wishlist");
    const inList = getState().wishlist.items.some((p) => p._id === productId);
    try {
        const items = inList ? await wishlistApi.remove(productId) : await wishlistApi.add(productId);
        return { items, added: !inList };
    } catch (err) { return fail(err, rejectWithValue); }
});

export const moveWishlistToCart = createAsyncThunk("wishlist/moveToCart", async ({ productId, size, color }, { dispatch, rejectWithValue }) => {
    try {
        const { wishlist, cart } = await wishlistApi.moveToCart(productId, { size, color });
        dispatch(setCart(cart));
        return wishlist;
    } catch (err) { return fail(err, rejectWithValue); }
});

const wishlistSlice = createSlice({
    name: "wishlist",
    initialState: { items: [], loading: false, loaded: false },
    reducers: {
        // Replaces the list with one the server returned (used by the shopping assistant).
        setWishlist: (state, action) => { state.items = action.payload; state.loaded = true; },
    },
    extraReducers: (builder) => {
        builder
            .addCase(fetchWishlist.pending, (state) => { state.loading = true; })
            .addCase(fetchWishlist.fulfilled, (state, action) => { state.items = action.payload; state.loading = false; state.loaded = true; })
            .addCase(fetchWishlist.rejected, (state) => { state.loading = false; })
            .addCase(toggleWishlist.fulfilled, (state, action) => { state.items = action.payload.items; })
            .addCase(moveWishlistToCart.fulfilled, (state, action) => { state.items = action.payload; })
            .addCase(logout, () => ({ items: [], loading: false, loaded: false }));
    },
});

export const { setWishlist } = wishlistSlice.actions;
export default wishlistSlice.reducer;
