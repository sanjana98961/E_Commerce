import React from "react";
import { Link, useParams } from "react-router-dom";
import { orderApi } from "../api";
import { useApi } from "../hooks/useApi";
import { useOrderActions } from "../hooks/useOrderActions";
import OrderView from "../components/OrderView";
import { BackLink, EmptyState, ErrorState, PageLoader, Spinner } from "../components/ui";
import { CUSTOMER_CANCELLABLE } from "../utils/format";

const OrderDetails = () => {
  const { id } = useParams();
  const { data: order, loading, error, reload, setData } = useApi(async () => {
    const o = await orderApi.get(id);
    // An unpaid card order may have been paid since; ask the server to check with Stripe.
    return o.status === "pending_payment" && o.paymentMethod === "card" ? orderApi.verifyPayment(id) : o;
  }, [id]);
  const { cancel, pay, busy, dialog } = useOrderActions(setData);

  if (loading) return <PageLoader />;
  if (error) {
    return (
      <div className="container-page py-10">
        {/not found|invalid/i.test(error)
          ? <EmptyState title="Order not found" action={<Link to="/orders" className="btn-primary">My orders</Link>} />
          : <ErrorState message={error} onRetry={reload} />}
      </div>
    );
  }

  const actions = (
    <>
      {order.status === "pending_payment" && (
        <button type="button" className="btn-primary" onClick={() => pay(order)} disabled={Boolean(busy)}>
          {busy === "pay" && <Spinner className="h-4 w-4" />} Pay now
        </button>
      )}
      {CUSTOMER_CANCELLABLE.includes(order.status) && (
        <button type="button" className="btn-outline text-red-600" onClick={() => cancel(order)} disabled={Boolean(busy)}>
          {busy === "cancel" && <Spinner className="h-4 w-4" />} Cancel order
        </button>
      )}
      {["shipped", "delivered"].includes(order.status) && (
        <p className="text-sm text-gray-500">This order has shipped, so it can no longer be cancelled.</p>
      )}
    </>
  );

  return (
    <div className="container-page py-10">
      <BackLink to="/orders">My orders</BackLink>
      <OrderView order={order} actions={order.status === "cancelled" ? null : actions} />
      {dialog}
    </div>
  );
};

export default OrderDetails;
