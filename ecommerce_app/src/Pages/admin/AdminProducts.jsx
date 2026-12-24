import React, { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { productApi } from "../../api";
import { useApi } from "../../hooks/useApi";
import { useCategories } from "../../hooks/useStoreData";
import { getErrorMessage } from "../../requestMethod";
import { toast } from "../../components/Toast";
import { ConfirmDialog, EmptyState, ErrorState, LineSkeleton, Pagination, Spinner } from "../../components/ui";
import { formatPrice, imgFallback } from "../../utils/format";

// Inline stock editor: saves when the value changes and the field loses focus or Enter is pressed.
const StockCell = ({ product, onSaved }) => {
  const [value, setValue] = useState(String(product.stock));
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const stock = Number(value);
    if (String(product.stock) === value) return;
    if (!Number.isInteger(stock) || stock < 0) {
      toast.error("Stock must be a whole number of 0 or more");
      return setValue(String(product.stock));
    }
    setSaving(true);
    try {
      onSaved(await productApi.setStock(product._id, stock));
      toast.success(`Stock for ${product.title} set to ${stock}`);
    } catch (err) {
      toast.error(getErrorMessage(err));
      setValue(String(product.stock));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex items-center gap-2">
      <input type="number" min="0" step="1" value={value} onChange={(e) => setValue(e.target.value)} onBlur={save}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} aria-label={`Stock for ${product.title}`}
        className={`input w-20 py-1.5 ${product.stock === 0 ? "border-red-400" : product.stock <= 5 ? "border-amber-400" : ""}`} disabled={saving} />
      {saving && <Spinner className="h-4 w-4" />}
    </div>
  );
};

const AdminProducts = () => {
  const [params, setParams] = useSearchParams();
  const search = params.get("search") || "";
  const category = params.get("category") || "";
  const page = Math.max(1, parseInt(params.get("page"), 10) || 1);
  const { data: categories } = useCategories();
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const { data, loading, error, reload, setData } = useApi(
    () => productApi.list({ search, category, page, limit: 20, sort: "newest" }),
    [search, category, page],
    { initialData: { products: [], totalPages: 1, total: 0 } }
  );

  const update = (changes) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    if (!("page" in changes)) next.delete("page");
    setParams(next);
  };

  const replace = (p) => setData((d) => ({ ...d, products: d.products.map((x) => (x._id === p._id ? p : x)) }));

  const remove = async () => {
    setDeleting(true);
    try {
      await productApi.remove(toDelete._id);
      toast.success(`${toDelete.title} deleted`);
      setToDelete(null);
      reload();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">Products <span className="text-base font-normal text-gray-500">({data.total})</span></h1>
        <Link to="/admin/products/new" className="btn-primary">+ Add product</Link>
      </div>

      <div className="card grid gap-3 p-4 sm:grid-cols-3">
        <form className="sm:col-span-2" onSubmit={(e) => { e.preventDefault(); update({ search: new FormData(e.currentTarget).get("q").trim() }); }}>
          <input name="q" defaultValue={search} key={search} placeholder="Search by name or description, then press Enter" className="input" aria-label="Search products" />
        </form>
        <select value={category} onChange={(e) => update({ category: e.target.value })} className="input" aria-label="Filter by category">
          <option value="">All categories</option>
          {categories.map((c) => <option key={c._id} value={c.slug}>{c.name}</option>)}
        </select>
      </div>

      {loading ? <LineSkeleton rows={6} /> : error ? <ErrorState message={error} onRetry={reload} /> : data.products.length === 0 ? (
        <EmptyState title="No products" message={search || category ? "No products match these filters." : "Add your first product to start selling."}
          action={<Link to="/admin/products/new" className="btn-primary">Add product</Link>} />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-gray-200 bg-gray-50 text-xs uppercase text-gray-500">
              <tr><th className="p-3">Product</th><th className="p-3">Category</th><th className="p-3">Price</th><th className="p-3">Stock</th><th className="p-3 text-right">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {data.products.map((p) => (
                <tr key={p._id}>
                  <td className="p-3">
                    <div className="flex items-center gap-3">
                      <img src={p.img} alt="" onError={imgFallback} className="h-12 w-12 rounded object-cover" />
                      <div>
                        <Link to={`/product/${p._id}`} className="font-medium hover:text-teal-700">{p.title}</Link>
                        {p.featured && <span className="badge ml-2 bg-teal-100 text-teal-800">Featured</span>}
                      </div>
                    </div>
                  </td>
                  <td className="p-3 text-gray-600">{p.categories.map((s) => categories.find((c) => c.slug === s)?.name || s).join(", ") || "—"}</td>
                  <td className="p-3">{formatPrice(p.price)}</td>
                  <td className="p-3"><StockCell key={`${p._id}-${p.stock}`} product={p} onSaved={replace} /></td>
                  <td className="p-3 text-right">
                    <Link to={`/admin/products/${p._id}/edit`} className="btn-outline btn-sm">Edit</Link>
                    <button type="button" className="btn-ghost btn-sm ml-1 text-red-600" onClick={() => setToDelete(p)}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} totalPages={data.totalPages} onChange={(p) => update({ page: p > 1 ? String(p) : "" })} />

      <ConfirmDialog open={Boolean(toDelete)} title={`Delete ${toDelete?.title}?`}
        message="It will be removed from the store and from customers' carts and wishlists. Past orders keep their copy."
        confirmLabel="Delete product" danger busy={deleting} onConfirm={remove} onClose={() => setToDelete(null)} />
    </div>
  );
};

export default AdminProducts;
