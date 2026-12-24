import React from "react";
import { Link, useSearchParams } from "react-router-dom";
import { orderApi } from "../../api";
import { useApi } from "../../hooks/useApi";
import { EmptyState, ErrorState, LineSkeleton, OrderStatusBadge, Pagination, PaymentStatusBadge } from "../../components/ui";
import { formatDate, formatPrice, fullName, ORDER_STATUS } from "../../utils/format";

const STATUS_FILTERS = ["placed", "processing", "shipped", "delivered", "pending_payment", "cancelled"];

const AdminOrders = () => {
  const [params, setParams] = useSearchParams();
  const status = params.get("status") || "";
  const search = params.get("search") || "";
  const page = Math.max(1, parseInt(params.get("page"), 10) || 1);

  const { data, loading, error, reload } = useApi(() => orderApi.list({ status, search, page }), [status, search, page],
    { initialData: { orders: [], totalPages: 1, total: 0 } });

  const update = (changes) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    if (!("page" in changes)) next.delete("page");
    setParams(next);
  };

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Orders <span className="text-base font-normal text-gray-500">({data.total})</span></h1>
      <div className="card space-y-3 p-4">
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => update({ status: "" })} className={`badge px-3 py-1.5 text-sm ${!status ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-700"}`}>All</button>
          {STATUS_FILTERS.map((s) => (
            <button key={s} type="button" onClick={() => update({ status: s })}
              className={`badge px-3 py-1.5 text-sm ${status === s ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-700"}`}>
              {ORDER_STATUS[s].label}
            </button>
          ))}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); update({ search: new FormData(e.currentTarget).get("q").trim() }); }}>
          <input name="q" defaultValue={search} key={search} className="input" placeholder="Search by order number, then press Enter" aria-label="Search orders" />
        </form>
      </div>

      {loading ? <LineSkeleton rows={6} /> : error ? <ErrorState message={error} onRetry={reload} /> : data.orders.length === 0 ? (
        <EmptyState title="No orders found" message={status || search ? "Try another filter." : "Orders will appear here once customers check out."} />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-gray-200 bg-gray-50 text-xs uppercase text-gray-500">
              <tr><th className="p-3">Order</th><th className="p-3">Customer</th><th className="p-3">Date</th><th className="p-3">Total</th><th className="p-3">Payment</th><th className="p-3">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {data.orders.map((o) => (
                <tr key={o._id} className="hover:bg-gray-50">
                  <td className="p-3"><Link to={`/admin/orders/${o._id}`} className="link">{o.orderNumber || o._id.slice(-8)}</Link></td>
                  <td className="p-3">{o.customer ? <>{fullName(o.customer)}<br /><span className="text-xs text-gray-500">{o.customer.email}</span></> : <span className="text-gray-400">Deleted user</span>}</td>
                  <td className="p-3 text-gray-600">{formatDate(o.createdAt, true)}</td>
                  <td className="p-3 font-medium">{formatPrice(o.amount)}</td>
                  <td className="p-3"><PaymentStatusBadge status={o.paymentStatus || "unpaid"} /><span className="ml-1 text-xs uppercase text-gray-500">{o.paymentMethod}</span></td>
                  <td className="p-3"><OrderStatusBadge status={o.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} totalPages={data.totalPages} onChange={(p) => update({ page: p > 1 ? String(p) : "" })} />
    </div>
  );
};

export default AdminOrders;
