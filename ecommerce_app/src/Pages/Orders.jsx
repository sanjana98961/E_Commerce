import React from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ReceiptLongOutlined } from "@mui/icons-material";
import { orderApi } from "../api";
import { useApi } from "../hooks/useApi";
import { EmptyState, ErrorState, LineSkeleton, OrderStatusBadge, Pagination } from "../components/ui";
import { formatDate, formatPrice, imgFallback } from "../utils/format";

const Orders = () => {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, parseInt(params.get("page"), 10) || 1);
  const { data, loading, error, reload } = useApi(() => orderApi.mine({ page }), [page], { initialData: { orders: [], totalPages: 1 } });

  return (
    <div className="container-page py-10">
      <h1 className="mb-6 text-2xl font-bold sm:text-3xl">My orders</h1>
      {loading ? <LineSkeleton rows={4} /> : error ? <ErrorState message={error} onRetry={reload} /> : data.orders.length === 0 ? (
        <EmptyState icon={<ReceiptLongOutlined />} title="No orders yet" message="When you place an order it will show up here."
          action={<Link to="/productlist" className="btn-primary">Start shopping</Link>} />
      ) : (
        <>
          <ul className="space-y-4">
            {data.orders.map((o) => {
              const items = o.items?.length ? o.items : [];
              const count = items.length ? items.reduce((s, i) => s + i.quantity, 0) : (o.products || []).reduce((s, p) => s + p.quantity, 0);
              return (
                <li key={o._id}>
                  <Link to={`/orders/${o._id}`} className="card block p-4 transition-shadow hover:shadow-md sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold">{o.orderNumber || `#${o._id.slice(-8).toUpperCase()}`}</p>
                        <p className="text-sm text-gray-500">{formatDate(o.createdAt)} · {count} {count === 1 ? "item" : "items"} · {formatPrice(o.amount)}</p>
                      </div>
                      <OrderStatusBadge status={o.status} />
                    </div>
                    {items.length > 0 && (
                      <div className="mt-3 flex gap-2 overflow-hidden">
                        {items.slice(0, 5).map((i) => (
                          <img key={i._id} src={i.img} alt={i.title} title={i.title} onError={imgFallback} className="h-14 w-14 rounded object-cover" />
                        ))}
                        {items.length > 5 && <span className="flex h-14 w-14 items-center justify-center rounded bg-gray-100 text-sm text-gray-500">+{items.length - 5}</span>}
                      </div>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
          <Pagination page={page} totalPages={data.totalPages} onChange={(p) => setParams(p > 1 ? { page: String(p) } : {})} />
        </>
      )}
    </div>
  );
};

export default Orders;
