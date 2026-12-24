import { configureStore } from "@reduxjs/toolkit"
import { combineReducers } from "@reduxjs/toolkit"
import cartReducer from "./Cartredux"
import userReducer from "./Useredux"
import wishlistReducer from "./wishlistRedux"
import { injectStore } from "../requestMethod"
import {
    createTransform,
    persistStore,
    persistReducer,
    FLUSH,
    REHYDRATE,
    PAUSE,
    PERSIST,
    PURGE,
    REGISTER,
} from 'redux-persist'
import storage from 'redux-persist/lib/storage'

// v1 stored the cart as a plain array; drop it so the new cart shape starts clean.
const migrate = (state) => {
    if (state && Array.isArray(state.cart)) {
        const { cart, ...rest } = state;
        return Promise.resolve(rest);
    }
    return Promise.resolve(state);
};

// Only the session itself is saved: request flags such as isFetching must never be
// restored, or a reload during login would leave the sign-in button stuck.
const userTransform = createTransform(
    (state) => ({ currentUser: state.currentUser }),
    (saved) => ({ currentUser: saved.currentUser ?? null, isFetching: false, error: null }),
    { whitelist: ['user'] }
);
const cartTransform = createTransform(
    (state) => { const { loading, error, ...rest } = state; return rest; },
    (saved) => ({ ...saved, loading: false, error: null }),
    { whitelist: ['cart'] }
);

const persistConfig = {
    key: 'root',
    version: 2,
    storage,
    // The session and a guest's cart survive reloads; the wishlist is refetched from the server.
    whitelist: ['user', 'cart'],
    transforms: [userTransform, cartTransform],
    migrate,
}

const rootReducer = combineReducers({ user: userReducer, cart: cartReducer, wishlist: wishlistReducer })

const persistedReducer = persistReducer(persistConfig, rootReducer)

export const store = configureStore({
    reducer: persistedReducer,
    middleware: (getDefaultMiddleware) =>
        getDefaultMiddleware({
            serializableCheck: {
                ignoredActions: [FLUSH, REHYDRATE, PAUSE, PERSIST, PURGE, REGISTER],
            },
        }),
})

export let persistor = persistStore(store)

injectStore(store, persistor)
