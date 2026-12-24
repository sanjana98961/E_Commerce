// Small shared UI pieces: spinner, skeletons, empty/error states, pagination, quantity input, badges.
import React from "react";
import { Link } from "react-router-dom";
import { Add, Remove } from "@mui/icons-material";
import { ORDER_STATUS, PAYMENT_STATUS } from "../utils/format";

export const Spinner = ({ className = "h-5 w-5", label }) => (
  <span className="inline-flex items-center gap-2" role="status">
    <span className={`${className} animate-spin rounded-full border-2 border-current border-t-transparent`} aria-hidden="true" />
    <span className={label ? "" : "sr-only"}>{label || "Loading"}</span>
  </span>
);

export const PageLoader = ({ label = "Loading..." }) => (
  <div className="flex min-h-[40vh] items-center justify-center text-teal-600">
    <Spinner className="h-8 w-8" label={label} />
  </div>
);

export const ProductCardSkeleton = () => (
  <div className="card overflow-hidden">
    <div className="skeleton aspect-square w-full rounded-none" />
    <div className="space-y-2 p-4">
      <div className="skeleton h-4 w-3/4" />
      <div className="skeleton h-4 w-1/3" />
    </div>
  </div>
);

export const ProductGridSkeleton = ({ count = 8 }) => (
  <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
    {Array.from({ length: count }, (_, i) => <ProductCardSkeleton key={i} />)}
  </div>
);

export const LineSkeleton = ({ rows = 3 }) => (
  <div className="space-y-3">
    {Array.from({ length: rows }, (_, i) => <div key={i} className="skeleton h-16 w-full" />)}
  </div>
);

export const EmptyState = ({ icon, title, message, action }) => (
  <div className="card flex flex-col items-center px-6 py-14 text-center">
    {icon && <div className="mb-4 text-gray-300 [&_svg]:!h-14 [&_svg]:!w-14">{icon}</div>}
    <h2 className="text-lg font-semibold">{title}</h2>
    {message && <p className="mt-1 max-w-md text-sm text-gray-500">{message}</p>}
    {action && <div className="mt-6">{action}</div>}
  </div>
);

export const ErrorState = ({ message, onRetry }) => (
  <div className="card flex flex-col items-center px-6 py-10 text-center" role="alert">
    <p className="font-medium text-red-700">{message || "Something went wrong."}</p>
    {onRetry && <button type="button" onClick={onRetry} className="btn-outline mt-4">Try again</button>}
  </div>
);

export const Pagination = ({ page, totalPages, onChange }) => {
  if (!totalPages || totalPages <= 1) return null;
  const pages = [];
  for (let p = Math.max(1, page - 2); p <= Math.min(totalPages, page + 2); p++) pages.push(p);
  return (
    <nav className="mt-8 flex items-center justify-center gap-1" aria-label="Pagination">
      <button type="button" className="btn-outline btn-sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>Previous</button>
      {pages[0] > 1 && <span className="px-2 text-gray-400">…</span>}
      {pages.map((p) => (
        <button key={p} type="button" onClick={() => onChange(p)} aria-current={p === page ? "page" : undefined}
          className={`btn-sm btn ${p === page ? "bg-teal-600 text-white" : "border border-gray-300 bg-white text-gray-700 hover:bg-gray-50"}`}>
          {p}
        </button>
      ))}
      {pages[pages.length - 1] < totalPages && <span className="px-2 text-gray-400">…</span>}
      <button type="button" className="btn-outline btn-sm" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>Next</button>
    </nav>
  );
};

export const QuantitySelector = ({ value, onChange, min = 1, max = 99, disabled }) => (
  <div className="inline-flex items-center rounded-lg border border-gray-300 bg-white">
    <button type="button" aria-label="Decrease quantity" className="px-2 py-1.5 text-gray-600 hover:text-gray-900 disabled:opacity-40"
      disabled={disabled || value <= min} onClick={() => onChange(value - 1)}>
      <Remove fontSize="small" />
    </button>
    <span className="w-10 text-center text-sm font-semibold" aria-live="polite">{value}</span>
    <button type="button" aria-label="Increase quantity" className="px-2 py-1.5 text-gray-600 hover:text-gray-900 disabled:opacity-40"
      disabled={disabled || value >= max} onClick={() => onChange(value + 1)}>
      <Add fontSize="small" />
    </button>
  </div>
);

export const OrderStatusBadge = ({ status }) => {
  const s = ORDER_STATUS[status] || { label: status, className: "bg-gray-100 text-gray-700" };
  return <span className={`badge ${s.className}`}>{s.label}</span>;
};

export const PaymentStatusBadge = ({ status }) => {
  const s = PAYMENT_STATUS[status] || { label: status, className: "bg-gray-100 text-gray-700" };
  return <span className={`badge ${s.className}`}>{s.label}</span>;
};

export const StockBadge = ({ stock }) => {
  if (stock <= 0) return <span className="badge bg-red-100 text-red-700">Out of stock</span>;
  if (stock <= 5) return <span className="badge bg-amber-100 text-amber-800">Only {stock} left</span>;
  return <span className="badge bg-green-100 text-green-700">In stock</span>;
};

export const Field = ({ label, error, children, htmlFor, hint }) => (
  <div>
    {label && <label className="label" htmlFor={htmlFor}>{label}</label>}
    {children}
    {error ? <p className="field-error">{error}</p> : hint ? <p className="mt-1 text-xs text-gray-500">{hint}</p> : null}
  </div>
);

// Accessible confirm dialog. `children` can hold extra inputs (e.g. a reason field).
export const ConfirmDialog = ({ open, title, message, confirmLabel = "Confirm", cancelLabel = "Go back", danger, busy, onConfirm, onClose, children }) => {
  React.useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === "Escape" && !busy) onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, busy, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[900] flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="confirm-title" className="card w-full max-w-md p-6 shadow-xl">
        <h2 id="confirm-title" className="text-lg font-semibold">{title}</h2>
        {message && <p className="mt-2 text-sm text-gray-600">{message}</p>}
        {children && <div className="mt-4">{children}</div>}
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" className="btn-outline" onClick={onClose} disabled={busy}>{cancelLabel}</button>
          <button type="button" className={danger ? "btn-danger" : "btn-primary"} onClick={onConfirm} disabled={busy} autoFocus>
            {busy && <Spinner className="h-4 w-4" />}{confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export const BackLink = ({ to, children }) => (
  <Link to={to} className="mb-4 inline-flex items-center text-sm text-gray-600 hover:text-gray-900">← {children}</Link>
);
