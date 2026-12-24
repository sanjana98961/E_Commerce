import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { productApi } from "../../api";
import { useApi } from "../../hooks/useApi";
import { useCategories } from "../../hooks/useStoreData";
import { getErrorMessage, getFieldErrors } from "../../requestMethod";
import { toast } from "../../components/Toast";
import { BackLink, ErrorState, Field, PageLoader, Spinner } from "../../components/ui";
import { imgFallback } from "../../utils/format";
import { compact } from "../../utils/validation";

const EMPTY = { title: "", desc: "", img: "", price: "", stock: "0", categories: [], size: "", color: "", featured: false };

// Create (/admin/products/new) or edit (/admin/products/:id/edit) a product.
const AdminProductForm = () => {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const { data: categories } = useCategories();
  const { data: product, loading, error } = useApi(() => productApi.get(id), [id], { enabled: isEdit });
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (product) {
      setForm({
        title: product.title, desc: product.desc, img: product.img, price: String(product.price), stock: String(product.stock),
        categories: product.categories || [], size: (product.size || []).join(", "), color: (product.color || []).join(", "),
        featured: Boolean(product.featured),
      });
    }
  }, [product]);

  const set = (k) => (e) => {
    const value = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    setForm((f) => ({ ...f, [k]: value }));
    setErrors((er) => ({ ...er, [k]: null }));
  };

  const toggleCategory = (slug) => setForm((f) => ({
    ...f, categories: f.categories.includes(slug) ? f.categories.filter((c) => c !== slug) : [...f.categories, slug],
  }));

  const submit = async (e) => {
    e.preventDefault();
    const price = Number(form.price);
    const stock = Number(form.stock);
    const found = compact({
      title: form.title.trim() ? null : "Title is required",
      desc: form.desc.trim() ? null : "Description is required",
      img: !form.img.trim() ? "Image URL is required" : /^https?:\/\/\S+$/i.test(form.img.trim()) ? null : "Must be an http(s) URL",
      price: form.price !== "" && Number.isFinite(price) && price >= 0 ? null : "Enter a price of 0 or more",
      stock: Number.isInteger(stock) && stock >= 0 ? null : "Enter a whole number of 0 or more",
    });
    setErrors(found || {});
    if (found) return;

    const body = { ...form, title: form.title.trim(), desc: form.desc.trim(), img: form.img.trim(), price, stock };
    setSaving(true);
    try {
      const saved = isEdit ? await productApi.update(id, body) : await productApi.create(body);
      toast.success(isEdit ? `${saved.title} updated` : `${saved.title} created`);
      navigate("/admin/products");
    } catch (err) {
      setErrors(getFieldErrors(err));
      toast.error(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (isEdit && loading) return <PageLoader />;
  if (isEdit && error) return <ErrorState message={error} />;

  const input = (k, label, props = {}, hint) => (
    <Field label={label} htmlFor={k} error={errors[k]} hint={hint}>
      <input id={k} value={form[k]} onChange={set(k)} className={`input ${errors[k] ? "input-error" : ""}`} {...props} />
    </Field>
  );

  return (
    <div className="space-y-4">
      <BackLink to="/admin/products">Products</BackLink>
      <h1 className="text-2xl font-bold">{isEdit ? `Edit ${product?.title}` : "Add product"}</h1>
      <form onSubmit={submit} noValidate className="card grid gap-6 p-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {input("title", "Title")}
          <Field label="Description" htmlFor="desc" error={errors.desc}>
            <textarea id="desc" rows={5} value={form.desc} onChange={set("desc")} className={`input ${errors.desc ? "input-error" : ""}`} />
          </Field>
          {input("img", "Image URL", { type: "url", placeholder: "https://..." }, "Link to an image hosted online (for example on your CDN or image host).")}
          <div className="grid gap-4 sm:grid-cols-2">
            {input("price", "Price", { type: "number", min: "0", step: "0.01" })}
            {input("stock", "Stock", { type: "number", min: "0", step: "1" })}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {input("size", "Sizes", { placeholder: "S, M, L" }, "Comma separated. Leave empty if not applicable.")}
            {input("color", "Colours", { placeholder: "black, white" }, "Comma separated. Leave empty if not applicable.")}
          </div>
          <fieldset>
            <legend className="label">Categories</legend>
            {categories.length === 0 ? (
              <p className="text-sm text-gray-500">No categories yet. <Link to="/admin/categories" className="link">Create one</Link>.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {categories.map((c) => (
                  <label key={c._id} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${form.categories.includes(c.slug) ? "border-teal-600 bg-teal-50" : "border-gray-300"}`}>
                    <input type="checkbox" checked={form.categories.includes(c.slug)} onChange={() => toggleCategory(c.slug)} className="accent-teal-600" />
                    {c.name}
                  </label>
                ))}
              </div>
            )}
            {errors.categories && <p className="field-error">{errors.categories}</p>}
          </fieldset>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.featured} onChange={set("featured")} className="h-4 w-4 accent-teal-600" />
            Feature on the homepage
          </label>
        </div>
        <div className="space-y-4">
          <p className="label">Preview</p>
          <div className="aspect-square overflow-hidden rounded-lg bg-gray-100">
            {form.img && <img src={form.img} alt="Preview" onError={imgFallback} className="h-full w-full object-cover" />}
          </div>
          <button type="submit" className="btn-primary w-full" disabled={saving}>{saving && <Spinner className="h-4 w-4" />}{isEdit ? "Save changes" : "Create product"}</button>
        </div>
      </form>
    </div>
  );
};

export default AdminProductForm;
