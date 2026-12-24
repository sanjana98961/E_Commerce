import React, { useState } from "react";
import { useParams } from "react-router-dom";
import { orderApi } from "../../api";
import { useApi } from "../../hooks/useApi";
import { getErrorMessage } from "../../requestMethod";
import OrderView from "../../components/OrderView";
import { toast } from "../../components/Toast";
import { BackLink, ConfirmDialog, ErrorState, PageLoader, Spinner } from "../../components/ui";
import { ADMIN_TRANSITIONS, fullName, ORDER_STATUS } from "../../utils/format";

const AdminOrderDetail = () => {
  const { id } = useParams();
  const { data: order, loading, error, reload, setData } = useApi(() => orderApi.get(id), [id]);
  const [next, setNext] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  if (loading) return <PageLoader />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

  const options = ADMIN_TRANSITIONS[order.status] || [];

  const apply = async () => {
    setSaving(true);
    try {
      const updated = await orderApi.setStatus(order._id, next, note.trim());
      setData({ ...updated, customer: order.customer });
      toast.success(`Order marked as ${ORDER_STATUS[updated.status].label.toLowerCase()}`);
      setNext("");
      setNote("");
      setConfirmCancel(false);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const submit = (e) => {
    e.preventDefault();
    if (!next) return toast.error("Choose a new status");
    if (next === "cancelled") return setConfirmCancel(true);
    apply();
  };

  const actions = options.length ? (
    <form onSubmit={submit} className="flex w-full flex-wrap items-end gap-3">
      <label className="text-sm">
        <span className="label">Update status</span>
        <select value={next} onChange={(e) => setNext(e.target.value)} className="input w-48">
          <option value="">Choose…</option>
          {options.map((s) => <option key={s} value={s}>{ORDER_STATUS[s].label}</option>)}
        </select>
      </label>
      <label className="min-w-[200px] flex-1 text-sm">
        <span className="label">Note (optional, visible to the customer)</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} className="input" placeholder="e.g. Courier tracking number" />
      </label>
      <button type="submit" className="btn-primary" disabled={saving || !next}>{saving && <Spinner className="h-4 w-4" />}Update</button>
      {order.status === "pending_payment" && <p className="w-full text-xs text-gray-500">This card order hasn't been paid. It can only be cancelled; it updates automatically when payment completes.</p>}
    </form>
  ) : <p className="text-sm text-gray-500">This order is {ORDER_STATUS[order.status]?.label.toLowerCase()}; no further changes are possible.</p>;

  return (
    <div>
      <BackLink to="/admin/orders">Orders</BackLink>
      {order.customer && (
        <div className="card mb-6 p-4 text-sm">
          <span className="font-semibold">Customer:</span> {fullName(order.customer)} · <a href={`mailto:${order.customer.email}`} className="link">{order.customer.email}</a>
        </div>
      )}
      <OrderView order={order} actions={actions} />
      <ConfirmDialog open={confirmCancel} title={`Cancel order ${order.orderNumber}?`}
        message={order.paymentStatus === "paid" ? "The customer's card payment will be refunded in full and the stock returned." : "The stock will be returned to inventory."}
        confirmLabel="Cancel order" cancelLabel="Keep order" danger busy={saving} onConfirm={apply} onClose={() => setConfirmCancel(false)} />
    </div>
  );
};

export default AdminOrderDetail;
