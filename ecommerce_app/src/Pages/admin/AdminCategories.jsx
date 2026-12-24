import React, { useState } from "react";
import { Link } from "react-router-dom";
import { categoryApi } from "../../api";
import { refreshCategories, useCategories } from "../../hooks/useStoreData";
import { getErrorMessage, getFieldErrors } from "../../requestMethod";
import { toast } from "../../components/Toast";
import { ConfirmDialog, Field, LineSkeleton, Spinner } from "../../components/ui";
import { imgFallback, PLACEHOLDER_IMG } from "../../utils/format";

const EMPTY = { name: "", slug: "", img: "", description: "" };

const CategoryForm = ({ initial, onDone, onCancel }) => {
  const [form, setForm] = useState({ ...EMPTY, ...initial });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setErrors((er) => ({ ...er, [k]: null })); };

  const submit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return setErrors({ name: "Name is required" });
    if (form.img && !/^https?:\/\/\S+$/i.test(form.img.trim())) return setErrors({ img: "Must be an http(s) URL" });
    setSaving(true);
    try {
      const body = { name: form.name.trim(), img: form.img.trim(), description: form.description.trim(), ...(form.slug.trim() ? { slug: form.slug.trim() } : {}) };
      const saved = initial?._id ? await categoryApi.update(initial._id, body) : await categoryApi.create(body);
      toast.success(`Category "${saved.name}" saved`);
      onDone();
    } catch (err) {
      setErrors(getFieldErrors(err));
      toast.error(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="card grid gap-4 p-5 sm:grid-cols-2">
      <Field label="Name" htmlFor="cat-name" error={errors.name}>
        <input id="cat-name" value={form.name} onChange={set("name")} className={`input ${errors.name ? "input-error" : ""}`} autoFocus />
      </Field>
      <Field label="URL slug" htmlFor="cat-slug" error={errors.slug} hint={initial?._id ? "Changing it updates all products in this category." : "Leave empty to generate from the name."}>
        <input id="cat-slug" value={form.slug} onChange={set("slug")} className="input" placeholder="e.g. mens-shirts" />
      </Field>
      <Field label="Image URL" htmlFor="cat-img" error={errors.img}>
        <input id="cat-img" type="url" value={form.img} onChange={set("img")} className={`input ${errors.img ? "input-error" : ""}`} placeholder="https://..." />
      </Field>
      <Field label="Description" htmlFor="cat-desc">
        <input id="cat-desc" value={form.description} onChange={set("description")} className="input" maxLength={300} />
      </Field>
      <div className="flex gap-2 sm:col-span-2">
        <button type="submit" className="btn-primary" disabled={saving}>{saving && <Spinner className="h-4 w-4" />}Save category</button>
        <button type="button" className="btn-outline" onClick={onCancel} disabled={saving}>Cancel</button>
      </div>
    </form>
  );
};

const AdminCategories = () => {
  const { data: categories, loading } = useCategories();
  const [editing, setEditing] = useState(null); // null | "new" | category
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const done = async () => { setEditing(null); await refreshCategories(); };

  const remove = async () => {
    setDeleting(true);
    try {
      await categoryApi.remove(toDelete._id);
      toast.success(`Category "${toDelete.name}" deleted`);
      setToDelete(null);
      await refreshCategories();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Categories</h1>
        {!editing && <button type="button" className="btn-primary" onClick={() => setEditing("new")}>+ Add category</button>}
      </div>
      {editing && <CategoryForm key={editing._id || "new"} initial={editing === "new" ? {} : editing} onDone={done} onCancel={() => setEditing(null)} />}

      {loading ? <LineSkeleton rows={4} /> : categories.length === 0 ? (
        <p className="card p-6 text-sm text-gray-500">No categories yet. Add one so products can be grouped and filtered.</p>
      ) : (
        <div className="card divide-y divide-gray-100">
          {categories.map((c) => (
            <div key={c._id} className="flex flex-wrap items-center gap-4 p-4">
              <img src={c.img || PLACEHOLDER_IMG} alt="" onError={imgFallback} className="h-14 w-14 rounded object-cover" />
              <div className="min-w-0 flex-1">
                <p className="font-medium">{c.name}</p>
                <p className="text-sm text-gray-500">/{c.slug} · <Link to={`/admin/products?category=${c.slug}`} className="link">{c.productCount} products</Link></p>
              </div>
              <button type="button" className="btn-outline btn-sm" onClick={() => setEditing(c)}>Edit</button>
              <button type="button" className="btn-ghost btn-sm text-red-600" onClick={() => setToDelete(c)}>Delete</button>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog open={Boolean(toDelete)} title={`Delete "${toDelete?.name}"?`}
        message={toDelete?.productCount ? `Its ${toDelete.productCount} products stay in the store but will no longer be in this category.` : "No products use this category."}
        confirmLabel="Delete category" danger busy={deleting} onConfirm={remove} onClose={() => setToDelete(null)} />
    </div>
  );
};

export default AdminCategories;
