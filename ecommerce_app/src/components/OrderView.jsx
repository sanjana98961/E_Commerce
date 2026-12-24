import React from "react";
import { Link } from "react-router-dom";
import { Check } from "@mui/icons-material";
import { AddressText } from "./AddressForm";
import { OrderStatusBadge, PaymentStatusBadge } from "./ui";
import { formatDate, formatPrice, imgFallback, ORDER_STATUS } from "../utils/format";

const STEPS = ["placed", "processing", "shipped", "delivered"];

// Progress tracker built from the order's status history.
export const OrderTracker = ({ order }) => {
  if (order.status === "cancelled") {
    const when = [...(order.statusHistory || [])].reverse().find((h) => h.status === "cancelled");
    return (
      <div className="rounded-lg bg-gray-100 p-4 text-sm">
        <p className="font-medium">This order was cancelled{when ? ` on ${formatDate(when.at, true)}` : ""}.</p>
        {when?.note && <p className="mt-1 text-gray-600">{when.note}</p>}
        {order.paymentStatus === "refunded" && <p className="mt-1 text-gray-600">Your payment has been refunded to your card. Refunds usually take 5–10 business days to appear.</p>}
      </div>
    );
  }
  if (order.status === "pending_payment") {
    return <div className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">We're waiting for your card payment to complete.</div>;
  }

  const status = order.status === "pending" ? "placed" : order.status;
  const current = STEPS.indexOf(status);
  const dateFor = (step) => [...(order.statusHistory || [])].reverse().find((h) => h.status === step)?.at
    || (step === "placed" ? order.createdAt : null);

  return (
    <ol className="grid grid-cols-4 gap-2">
      {STEPS.map((step, i) => {
        const done = i <= current;
        return (
          <li key={step} className="flex flex-col items-center text-center">
            <div className="flex w-full items-center">
              <div className={`h-1 flex-1 ${i === 0 ? "invisible" : done ? "bg-teal-600" : "bg-gray-200"}`} />
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${done ? "bg-teal-600 text-white" : "bg-gray-200 text-gray-500"}`}>
                {done ? <Check fontSize="small" /> : i + 1}
              </span>
              <div className={`h-1 flex-1 ${i === STEPS.length - 1 ? "invisible" : i < current ? "bg-teal-600" : "bg-gray-200"}`} />
            </div>
            <span className={`mt-2 text-xs font-medium sm:text-sm ${done ? "text-gray-900" : "text-gray-400"}`}>{ORDER_STATUS[step].label}</span>
            {done && dateFor(step) && <span className="text-[11px] text-gray-500 sm:text-xs">{formatDate(dateFor(step))}</span>}
          </li>
        );
      })}
    </ol>
  );
};

// Items: new orders store `items`; orders from the first version only have product ids.
const OrderItems = ({ order }) => {
  if (order.items?.length) {
    return (
      <ul className="divide-y divide-gray-100">
        {order.items.map((item) => (
          <li key={item._id} className="flex gap-4 py-4">
            <img src={item.img} alt="" onError={imgFallback} className="h-16 w-16 rounded-lg object-cover" />
            <div className="flex-1 text-sm">
              {item.productId ? <Link to={`/product/${item.productId}`} className="font-medium hover:text-teal-700">{item.title}</Link> : <p className="font-medium">{item.title}</p>}
              <p className="text-gray-500">{[item.size && `Size: ${item.size}`, item.color && `Colour: ${item.color}`].filter(Boolean).join(" · ")}</p>
              <p className="text-gray-500">{item.quantity} × {formatPrice(item.price)}</p>
            </div>
            <span className="text-sm font-semibold">{formatPrice(item.price * item.quantity)}</span>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <ul className="divide-y divide-gray-100 text-sm">
      {(order.products || []).map((p) => (
        <li key={p._id || p.productId} className="flex justify-between py-3">
          <Link to={`/product/${p.productId}`} className="link">Product {p.productId}</Link>
          <span>Qty {p.quantity}</span>
        </li>
      ))}
    </ul>
  );
};

const OrderView = ({ order, actions }) => (
  <div className="space-y-6">
    <div className="card p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold sm:text-2xl">Order {order.orderNumber || `#${order._id.slice(-8).toUpperCase()}`}</h1>
          <p className="mt-1 text-sm text-gray-500">Placed on {formatDate(order.createdAt, true)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <OrderStatusBadge status={order.status} />
          <PaymentStatusBadge status={order.paymentStatus || "unpaid"} />
        </div>
      </div>
      <div className="mt-6"><OrderTracker order={order} /></div>
      {actions && <div className="mt-6 flex flex-wrap gap-2 border-t border-gray-100 pt-6">{actions}</div>}
    </div>

    <div className="grid gap-6 lg:grid-cols-3">
      <div className="card p-6 lg:col-span-2">
        <h2 className="mb-2 font-semibold">Items</h2>
        <OrderItems order={order} />
      </div>
      <div className="space-y-6">
        <div className="card space-y-2 p-6 text-sm">
          <h2 className="mb-2 font-semibold">Summary</h2>
          {order.subtotal > 0 && <div className="flex justify-between"><span>Subtotal</span><span>{formatPrice(order.subtotal)}</span></div>}
          <div className="flex justify-between"><span>Shipping</span><span>{order.shippingFee ? formatPrice(order.shippingFee) : "Free"}</span></div>
          <div className="flex justify-between border-t border-gray-200 pt-2 text-base font-semibold"><span>Total</span><span>{formatPrice(order.amount)}</span></div>
          <p className="pt-2 text-gray-500">Payment: {order.paymentMethod === "card" ? "Card (Stripe)" : "Cash on Delivery"}</p>
        </div>
        {order.address && (
          <div className="card p-6">
            <h2 className="mb-2 font-semibold">Shipping to</h2>
            {order.address.fullName ? <AddressText address={order.address} /> : <pre className="whitespace-pre-wrap text-sm">{JSON.stringify(order.address, null, 2)}</pre>}
          </div>
        )}
      </div>
    </div>

    {order.statusHistory?.length > 0 && (
      <div className="card p-6">
        <h2 className="mb-3 font-semibold">History</h2>
        <ul className="space-y-2 text-sm">
          {[...order.statusHistory].reverse().map((h) => (
            <li key={h._id || h.at} className="flex flex-wrap gap-x-3">
              <span className="w-40 shrink-0 text-gray-500">{formatDate(h.at, true)}</span>
              <span className="font-medium">{ORDER_STATUS[h.status]?.label || h.status}</span>
              {h.note && <span className="text-gray-600">{h.note}</span>}
            </li>
          ))}
        </ul>
      </div>
    )}
  </div>
);

export default OrderView;
