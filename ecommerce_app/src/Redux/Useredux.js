import { createSlice } from "@reduxjs/toolkit";

const userSlice = createSlice({
    name: "user",
    initialState: {
        // The login response: the user's fields plus accessToken.
        currentUser: null,
        isFetching: false,
        error: null,
    },
    reducers: {
        loginStart: (state) => {
            state.isFetching = true;
            state.error = null;
        },
        loginSuccess: (state, action) => {
            state.isFetching = false;
            state.error = null;
            state.currentUser = action.payload;
        },
        loginfailure: (state, action) => {
            state.isFetching = false;
            state.error = action.payload || "Something went wrong";
        },
        clearAuthError: (state) => {
            state.error = null;
        },
        // Merges fresh profile data (keeps the token).
        updateUser: (state, action) => {
            if (state.currentUser) state.currentUser = { ...state.currentUser, ...action.payload };
        },
        setToken: (state, action) => {
            if (state.currentUser) state.currentUser.accessToken = action.payload;
        },
        logout: (state) => {
            state.currentUser = null;
            state.isFetching = false;
            state.error = null;
        },
    },
});

export const { loginStart, loginSuccess, loginfailure, clearAuthError, updateUser, setToken, logout } = userSlice.actions;
export default userSlice.reducer;
