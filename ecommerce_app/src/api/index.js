// One place for every backend call. Each function resolves to the response data.
import { publicRequest, userRequest } from "../requestMethod";

const data = (promise) => promise.then((res) => res.data);
const qs = (params = {}) => {
  const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ""));
  const s = new URLSearchParams(clean).toString();
  return s ? `?${s}` : "";
};

export const authApi = {
  login: (body) => data(publicRequest.post("auth/login", body)),
  register: (body) => data(publicRequest.post("auth/register", body)),
};

export const productApi = {
  list: (params) => data(publicRequest.get(`products${qs(params)}`)),
  get: (id) => data(publicRequest.get(`products/find/${id}`)),
  filters: (category) => data(publicRequest.get(`products/filters${qs({ category })}`)),
  create: (body) => data(userRequest.post("products", body)),
  update: (id, body) => data(userRequest.put(`products/${id}`, body)),
  setStock: (id, stock) => data(userRequest.patch(`products/${id}/stock`, { stock })),
  remove: (id) => data(userRequest.delete(`products/${id}`)),
};

export const categoryApi = {
  list: () => data(publicRequest.get("categories")),
  get: (slug) => data(publicRequest.get(`categories/${slug}`)),
  create: (body) => data(userRequest.post("categories", body)),
  update: (id, body) => data(userRequest.put(`categories/${id}`, body)),
  remove: (id) => data(userRequest.delete(`categories/${id}`)),
};

export const cartApi = {
  get: () => data(userRequest.get("carts/me")),
  add: (body) => data(userRequest.post("carts/me/items", body)),
  update: (itemId, quantity) => data(userRequest.patch(`carts/me/items/${itemId}`, { quantity })),
  remove: (itemId) => data(userRequest.delete(`carts/me/items/${itemId}`)),
  clear: () => data(userRequest.delete("carts/me")),
  merge: (items) => data(userRequest.post("carts/me/merge", { items })),
};

export const wishlistApi = {
  get: () => data(userRequest.get("wishlist")),
  add: (productId) => data(userRequest.post(`wishlist/${productId}`)),
  remove: (productId) => data(userRequest.delete(`wishlist/${productId}`)),
  moveToCart: (productId, body = {}) => data(userRequest.post(`wishlist/${productId}/move-to-cart`, body)),
};

export const orderApi = {
  create: (body) => data(userRequest.post("orders", body)),
  mine: (params) => data(userRequest.get(`orders/my${qs(params)}`)),
  get: (id) => data(userRequest.get(`orders/${id}`)),
  cancel: (id, reason) => data(userRequest.post(`orders/${id}/cancel`, { reason })),
  verifyPayment: (id) => data(userRequest.post(`orders/${id}/verify-payment`)),
  pay: (id) => data(userRequest.post(`orders/${id}/pay`)),
  // admin
  list: (params) => data(userRequest.get(`orders${qs(params)}`)),
  setStatus: (id, status, note) => data(userRequest.patch(`orders/${id}/status`, { status, note })),
};

export const userApi = {
  me: () => data(userRequest.get("users/me")),
  updateMe: (body) => data(userRequest.put("users/me", body)),
  changePassword: (body) => data(userRequest.put("users/me/password", body)),
  addresses: () => data(userRequest.get("users/me/addresses")),
  addAddress: (body) => data(userRequest.post("users/me/addresses", body)),
  updateAddress: (id, body) => data(userRequest.put(`users/me/addresses/${id}`, body)),
  removeAddress: (id) => data(userRequest.delete(`users/me/addresses/${id}`)),
  // admin
  list: (params) => data(userRequest.get(`users${qs(params)}`)),
  setRole: (id, isAdmin) => data(userRequest.patch(`users/${id}/role`, { isAdmin })),
  remove: (id) => data(userRequest.delete(`users/${id}`)),
};

export const adminApi = {
  stats: () => data(userRequest.get("admin/stats")),
};

export const checkoutApi = {
  config: () => data(publicRequest.get("checkout/config")),
};

export const newsletterApi = {
  subscribe: (email) => data(publicRequest.post("newsletter", { email })),
};

export const assistantApi = {
  status: () => data(publicRequest.get("assistant/status")),
  // userRequest sends the token when signed in; guests are allowed too.
  chat: (body) => data(userRequest.post("assistant/chat", body, { timeout: 90000 })),
  reset: (conversationId) => data(userRequest.delete(`assistant/conversations/${conversationId}`)),
};
