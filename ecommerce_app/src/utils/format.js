import { CURRENCY } from "../config";

const money = new Intl.NumberFormat(CURRENCY === "INR" ? "en-IN" : undefined, {
  style: "currency",
  currency: CURRENCY,
  maximumFractionDigits: 2,
});

export const formatPrice = (value) => money.format(Number(value) || 0);

export const formatDate = (value, withTime = false) =>
  value
    ? new Date(value).toLocaleString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
        ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
      })
    : "";

export const ORDER_STATUS = {
  pending_payment: { label: "Awaiting payment", className: "bg-amber-100 text-amber-800" },
  pending: { label: "Placed", className: "bg-blue-100 text-blue-800" },
  placed: { label: "Placed", className: "bg-blue-100 text-blue-800" },
  processing: { label: "Processing", className: "bg-indigo-100 text-indigo-800" },
  shipped: { label: "Shipped", className: "bg-purple-100 text-purple-800" },
  delivered: { label: "Delivered", className: "bg-green-100 text-green-800" },
  cancelled: { label: "Cancelled", className: "bg-gray-200 text-gray-700" },
};

export const PAYMENT_STATUS = {
  unpaid: { label: "Unpaid", className: "bg-amber-100 text-amber-800" },
  paid: { label: "Paid", className: "bg-green-100 text-green-800" },
  refunded: { label: "Refunded", className: "bg-gray-200 text-gray-700" },
  failed: { label: "Failed", className: "bg-red-100 text-red-800" },
};

// Statuses in which the customer may still cancel (mirrors the API).
export const CUSTOMER_CANCELLABLE = ["pending_payment", "placed", "pending", "processing"];

// Next statuses an admin may choose (mirrors the API).
export const ADMIN_TRANSITIONS = {
  pending_payment: ["cancelled"],
  pending: ["processing", "shipped", "delivered", "cancelled"],
  placed: ["processing", "shipped", "cancelled"],
  processing: ["shipped", "cancelled"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
};

export const PLACEHOLDER_IMG =
  "data:image/svg+xml;charset=UTF-8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="100%" height="100%" fill="#e5e7eb"/><text x="50%" y="50%" fill="#9ca3af" font-family="sans-serif" font-size="20" text-anchor="middle" dominant-baseline="middle">No image</text></svg>'
  );

// Use as <img onError={imgFallback}> so broken image links show a placeholder.
export const imgFallback = (e) => {
  if (e.currentTarget.src !== PLACEHOLDER_IMG) e.currentTarget.src = PLACEHOLDER_IMG;
};

export const fullName = (u) => [u?.firstName, u?.lastName].filter(Boolean).join(" ") || u?.username || "";
