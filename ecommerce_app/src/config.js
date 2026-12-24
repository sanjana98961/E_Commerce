// Frontend configuration, read from REACT_APP_* environment variables at build time.
const withSlash = (url) => (url.endsWith("/") ? url : `${url}/`);

// REACT_APP_API_URL must be set where the app is built (e.g. Vercel → Settings → Environment
// Variables, then redeploy). localhost is only a fallback for local development: a deployed
// site must never send visitors' requests to their own computer.
const DEV_API_URL = "http://localhost:2000/api/";
const isProductionBuild = process.env.NODE_ENV === "production";
if (!process.env.REACT_APP_API_URL && isProductionBuild && typeof window !== "undefined" && window.location.hostname !== "localhost") {
  // eslint-disable-next-line no-console
  console.error("REACT_APP_API_URL was not set when this site was built, so it cannot reach the API. Set it to the backend URL (ending in /api/) and redeploy.");
}
export const API_URL = withSlash(process.env.REACT_APP_API_URL || (isProductionBuild ? "/api/" : DEV_API_URL));
export const STORE_NAME = process.env.REACT_APP_STORE_NAME || "ECommerce Site";
export const CURRENCY = (process.env.REACT_APP_CURRENCY || "INR").toUpperCase();
export const SUPPORT_EMAIL = process.env.REACT_APP_SUPPORT_EMAIL || "";
export const SUPPORT_PHONE = process.env.REACT_APP_SUPPORT_PHONE || "";
