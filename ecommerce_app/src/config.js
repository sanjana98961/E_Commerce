// Frontend configuration, read from REACT_APP_* environment variables at build time.
const withSlash = (url) => (url.endsWith("/") ? url : `${url}/`);

export const API_URL = withSlash(process.env.REACT_APP_API_URL || "http://localhost:2000/api/");
export const STORE_NAME = process.env.REACT_APP_STORE_NAME || "ECommerce Site";
export const CURRENCY = (process.env.REACT_APP_CURRENCY || "INR").toUpperCase();
export const SUPPORT_EMAIL = process.env.REACT_APP_SUPPORT_EMAIL || "";
export const SUPPORT_PHONE = process.env.REACT_APP_SUPPORT_PHONE || "";
