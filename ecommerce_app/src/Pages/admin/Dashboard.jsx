import React from "react";
import { Link } from "react-router-dom";
import { adminApi } from "../../api";
import { useApi } from "../../hooks/useApi";
import { ErrorState, LineSkeleton, OrderStatusBadge } from "../../components/ui";
import { formatDate, formatPrice, imgFallback, ORDER_STATUS } from "../../utils/format";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const Stat = ({ label, value, to }) => (
  <Link to={to} className="card block p-5 transition-shadow hover:shadow-md">
    <p className="text-sm text-gray-500">{label}</p>
    <p className="mt-1 text-2xl font-bold">{value}</p>
  </Link>
);

const Dashboard = () => {
  const { data, loading, error, reload } = useApi(adminApi.stats, []);

  if (loading) return <LineSkeleton rows={5} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

  const maxMonth = Math.max(1, ...data.monthlySales.map((m) => m.total));
  const needsAction = (data.ordersByStatus.placed || 0) + (data.ordersByStatus.pending || 0) + (data.ordersByStatus.processing || 0);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Dashboard</h1>
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Stat label="Revenue (paid)" value={formatPrice(data.revenue)} to="/admin/orders" />
        <Stat label="Orders" value={data.orders} to="/admin/orders" />
        <Stat label="Products" value={data.products} to="/admin/products" />
        <Stat label="Customers" value={data.users} to="/admin/users" />
      </div>

      {needsAction > 0 && (
        <Link to="/admin/orders?status=placed" className="block rounded-lg bg-amber-50 p-4 text-sm text-amber-900 hover:bg-amber-100">
          <strong>{needsAction}</strong> order{needsAction === 1 ? "" : "s"} waiting to be processed or shipped →
        </Link>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <div className="card p-6">
          <h2 className="mb-4 font-semibold">Paid sales, last 6 months</h2>
          {data.monthlySales.length === 0 ? <p className="text-sm text-gray-500">No paid orders yet.</p> : (
            <ul className="space-y-3">
              {data.monthlySales.map((m) => (
                <li key={`${m.year}-${m.month}`} className="text-sm">
                  <div className="mb-1 flex justify-between"><span>{MONTHS[m.month - 1]} {m.year}</span><span className="font-medium">{formatPrice(m.total)} · {m.orders} orders</span></div>
                  <div className="h-2 rounded bg-gray-100"><div className="h-2 rounded bg-teal-600" style={{ width: `${(m.total / maxMonth) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card p-6">
          <h2 className="mb-4 font-semibold">Orders by status</h2>
          <ul className="grid grid-cols-2 gap-3 text-sm">
            {Object.keys(ORDER_STATUS).filter((s) => s !== "pending" || data.ordersByStatus.pending).map((s) => (
              <li key={s}>
                <Link to={`/admin/orders?status=${s}`} className="flex items-center justify-between rounded-lg border border-gray-200 p-3 hover:bg-gray-50">
                  <OrderStatusBadge status={s} /><span className="font-semibold">{data.ordersByStatus[s] || 0}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div className="card p-6">
          <div className="mb-4 flex justify-between"><h2 className="font-semibold">Recent orders</h2><Link to="/admin/orders" className="link text-sm">All orders</Link></div>
          {data.recentOrders.length === 0 ? <p className="text-sm text-gray-500">No orders yet.</p> : (
            <ul className="divide-y divide-gray-100 text-sm">
              {data.recentOrders.map((o) => (
                <li key={o._id}>
                  <Link to={`/admin/orders/${o._id}`} className="flex items-center justify-between gap-2 py-3 hover:text-teal-700">
                    <span><span className="font-medium">{o.orderNumber || o._id.slice(-8)}</span><span className="ml-2 text-gray-500">{formatDate(o.createdAt)}</span></span>
                    <span className="flex items-center gap-2">{formatPrice(o.amount)} <OrderStatusBadge status={o.status} /></span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card p-6">
          <div className="mb-4 flex justify-between"><h2 className="font-semibold">Low stock (≤ {data.lowStockThreshold})</h2><Link to="/admin/products" className="link text-sm">Inventory</Link></div>
          {data.lowStock.length === 0 ? <p className="text-sm text-gray-500">All products are well stocked.</p> : (
            <ul className="divide-y divide-gray-100 text-sm">
              {data.lowStock.map((p) => (
                <li key={p._id}>
                  <Link to={`/admin/products/${p._id}/edit`} className="flex items-center gap-3 py-2 hover:text-teal-700">
                    <img src={p.img} alt="" onError={imgFallback} className="h-10 w-10 rounded object-cover" />
                    <span className="flex-1 truncate">{p.title}</span>
                    <span className={`font-semibold ${p.stock === 0 ? "text-red-600" : "text-amber-700"}`}>{p.stock}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
