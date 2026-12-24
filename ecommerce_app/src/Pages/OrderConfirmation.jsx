import React, { useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useDispatch } from "react-redux";
import { CheckCircle, ErrorOutline, HourglassEmpty } from "@mui/icons-material";
import { orderApi } from "../api";
import { fetchCart } from "../Redux/Cartredux";
import { getErrorMessage } from "../requestMethod";
import { useOrderActions } from "../hooks/useOrderActions";
import { ErrorState, PageLoader, Spinner } from "../components/ui";
import { formatPrice } from "../utils/format";

// Shown after placing an order, and where Stripe sends the customer back to.
// A card payment is only shown as successful once the server has confirmed it with Stripe.
const OrderConfirmation = () => {
  const { id } = useParams();
  const [params] = useSearchParams();
  const dispatch = useDispatch();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState(null);
  const attempts = useRef(0);
  const returnedFromStripe = Boolean(params.get("session_id"));
  const paymentCancelled = params.get("payment") === "cancelled";
  const { cancel, pay, busy, dialog } = useOrderActions(setOrder);

  useEffect(() => {
    let timer;
    let stopped = false;
    const load = async () => {
      try {
        let o = await orderApi.get(id);
        if (o.status === "pending_payment" && o.paymentMethod === "card") o = await orderApi.verifyPayment(id);
        if (stopped) return;
        setOrder(o);
        // Stripe can take a few seconds to confirm; check again for up to ~30s.
        if (returnedFromStripe && o.status === "pending_payment" && attempts.current < 10) {
          attempts.current += 1;
          timer = setTimeout(load, 3000);
        } else {
          dispatch(fetchCart());
        }
      } catch (err) {
        if (!stopped) setError(getErrorMessage(err));
      }
    };
    load();
    return () => { stopped = true; clearTimeout(timer); };
  }, [id, returnedFromStripe, dispatch]);

  if (error) return <div className="container-page py-10"><ErrorState message={error} /></div>;
  if (!order) return <PageLoader label="Confirming your order..." />;

  const waiting = order.status === "pending_payment";
  const cancelled = order.status === "cancelled";

  let icon = <CheckCircle className="!h-16 !w-16 text-green-600" />;
  let title = "Thank you! Your order has been placed.";
  let message = order.paymentMethod === "cod"
    ? `Please keep ${formatPrice(order.amount)} ready to pay on delivery.`
    : "Your payment was successful.";
  if (cancelled) {
    icon = <ErrorOutline className="!h-16 !w-16 text-gray-500" />;
    title = "This order was cancelled";
    message = "The items were returned to your cart, if still available.";
  } else if (waiting && paymentCancelled) {
    icon = <ErrorOutline className="!h-16 !w-16 text-amber-500" />;
    title = "Payment not completed";
    message = "Your order is saved but not paid. You can try paying again, or cancel it to put the items back in your cart.";
  } else if (waiting) {
    icon = <HourglassEmpty className="!h-16 !w-16 text-amber-500" />;
    title = returnedFromStripe ? "Confirming your payment..." : "Waiting for payment";
    message = returnedFromStripe
      ? "This can take a few seconds. If you were charged, the order will update automatically."
      : "Complete the card payment to confirm your order.";
  }

  return (
    <div className="container-page py-12">
      <div className="card mx-auto max-w-xl p-8 text-center">
        <div className="mb-4 flex justify-center">{icon}</div>
        <h1 className="text-2xl font-bold">{title}</h1>
        <p className="mt-2 text-gray-600">{message}</p>
        <div className="mt-6 rounded-lg bg-gray-50 p-4 text-sm">
          <p>Order number</p>
          <p className="text-lg font-semibold tracking-wide">{order.orderNumber}</p>
          <p className="mt-1 text-gray-500">Total {formatPrice(order.amount)}</p>
        </div>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {waiting && (
            <>
              <button type="button" className="btn-primary" onClick={() => pay(order)} disabled={Boolean(busy)}>
                {busy === "pay" && <Spinner className="h-4 w-4" />} Pay now
              </button>
              <button type="button" className="btn-outline" onClick={() => cancel(order)} disabled={Boolean(busy)}>
                {busy === "cancel" && <Spinner className="h-4 w-4" />} Cancel order
              </button>
            </>
          )}
          <Link to={`/orders/${order._id}`} className="btn-outline">View order details</Link>
          {cancelled ? <Link to="/cart" className="btn-dark">Go to cart</Link> : <Link to="/productlist" className="btn-dark">Continue shopping</Link>}
        </div>
      </div>
      {dialog}
    </div>
  );
};

export default OrderConfirmation;
