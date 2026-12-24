import { authApi } from "../api";
import { getErrorMessage, getFieldErrors } from "../requestMethod";
import { loginfailure, loginStart, loginSuccess, logout as logoutAction } from "./Useredux"
import { mergeGuestCart } from "./Cartredux";
import { fetchWishlist } from "./wishlistRedux";
import { toast } from "../components/Toast";
import { persistor } from "./Store";

// Write the session to storage right away, so a reload straight after logging in keeps
// it, and a reload straight after logging out can never bring it back.
const saveNow = () => persistor.flush().catch(() => {});

// After any successful sign-in: bring the guest cart into the account and load the wishlist.
const afterLogin = async (dispatch, data) => {
    dispatch(loginSuccess(data));
    await saveNow();
    const merged = await dispatch(mergeGuestCart());
    if (merged.payload?.skipped?.length) {
        toast.info("Some items from your cart were unavailable and weren't added.");
    }
    dispatch(fetchWishlist());
};

// Returns { ok, fieldErrors } so forms can show messages next to the fields.
export const login = async (dispatch, credentials) => {
    dispatch(loginStart());
    try {
        const data = await authApi.login(credentials);
        await afterLogin(dispatch, data);
        return { ok: true, user: data };
    } catch (err) {
        dispatch(loginfailure(getErrorMessage(err)));
        return { ok: false, fieldErrors: getFieldErrors(err) };
    }
}

export const register = async (dispatch, details) => {
    dispatch(loginStart());
    try {
        const data = await authApi.register(details);
        await afterLogin(dispatch, data);
        return { ok: true, user: data };
    } catch (err) {
        dispatch(loginfailure(getErrorMessage(err)));
        return { ok: false, fieldErrors: getFieldErrors(err) };
    }
}

// Tokens are stateless, so logging out means forgetting the token on this device.
export const logout = (dispatch) => {
    dispatch(logoutAction());
    saveNow();
    toast.success("You have been logged out");
}
