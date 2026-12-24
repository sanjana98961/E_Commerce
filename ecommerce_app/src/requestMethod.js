import axios from "axios";
import { API_URL } from "./config";

// The store is injected by Redux/Store.js (importing it here would create an import cycle).
let store;
let persistorRef;
export const injectStore = (s, p) => {
  store = s;
  persistorRef = p;
};

export const publicRequest = axios.create({
  baseURL: API_URL,
});

export const userRequest = axios.create({
  baseURL: API_URL,
});

// Attach the logged-in user's JWT on every request, read at send time so it
// picks up logins/logouts. The backend expects it in the `token` header.
userRequest.interceptors.request.use((config) => {
  const accessToken = store?.getState().user.currentUser?.accessToken;
  if (accessToken) {
    config.headers.token = `Bearer ${accessToken}`;
  }
  return config;
});

// An expired or revoked session logs the user out instead of failing silently.
userRequest.interceptors.response.use(
  (res) => res,
  (error) => {
    if (error.response?.status === 401 && store?.getState().user.currentUser) {
      localStorage.setItem("sessionExpired", "1"); // App shows a notice once
      store.dispatch({ type: "user/logout", payload: { expired: true } });
      persistorRef?.flush().catch(() => {});
    }
    return Promise.reject(error);
  }
);

// Readable message from an API error (the backend sends { message, details }).
export const getErrorMessage = (error, fallback = "Something went wrong. Please try again.") => {
  if (error?.response?.data?.message) return error.response.data.message;
  if (typeof error?.response?.data === "string" && error.response.data.length < 200) return error.response.data;
  if (error?.code === "ERR_NETWORK") return "Can't reach the server. Check your connection and try again.";
  if (typeof error === "string") return error;
  return error?.message && !error.response ? error.message : fallback;
};

export const getFieldErrors = (error) => error?.response?.data?.details || {};
