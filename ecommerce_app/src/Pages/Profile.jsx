import React, { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { userApi } from "../api";
import { useApi } from "../hooks/useApi";
import { setToken, updateUser } from "../Redux/Useredux";
import { getErrorMessage, getFieldErrors } from "../requestMethod";
import AddressForm, { AddressText } from "../components/AddressForm";
import { toast } from "../components/Toast";
import { ConfirmDialog, EmptyState, Field, LineSkeleton, Spinner } from "../components/ui";
import { compact, normalizeFieldErrors, validateEmail, validatePassword, validateUsername } from "../utils/validation";
import { formatDate } from "../utils/format";

const ProfileForm = () => {
  const dispatch = useDispatch();
  const user = useSelector((s) => s.user.currentUser);
  const [form, setForm] = useState({ firstName: user.firstName || "", lastName: user.lastName || "", username: user.username || "", email: user.email || "" });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setErrors((er) => ({ ...er, [k]: null })); };

  const submit = async (e) => {
    e.preventDefault();
    const found = compact({ username: validateUsername(form.username), email: validateEmail(form.email) });
    setErrors(found || {});
    if (found) return;
    setSaving(true);
    try {
      const updated = await userApi.updateMe({ ...form, email: form.email.trim(), username: form.username.trim() });
      dispatch(updateUser(updated));
      toast.success("Profile updated");
    } catch (err) {
      setErrors(getFieldErrors(err));
      toast.error(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const input = (k, label, props) => (
    <Field label={label} htmlFor={k} error={errors[k]}>
      <input id={k} value={form[k]} onChange={set(k)} className={`input ${errors[k] ? "input-error" : ""}`} {...props} />
    </Field>
  );

  return (
    <form onSubmit={submit} noValidate className="max-w-xl space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {input("firstName", "First name", { autoComplete: "given-name" })}
        {input("lastName", "Last name", { autoComplete: "family-name" })}
      </div>
      {input("username", "Username", { autoComplete: "username" })}
      {input("email", "Email", { type: "email", autoComplete: "email" })}
      <p className="text-xs text-gray-500">Member since {formatDate(user.createdAt)}</p>
      <button type="submit" className="btn-primary" disabled={saving}>{saving && <Spinner className="h-4 w-4" />}Save changes</button>
    </form>
  );
};

const PasswordForm = () => {
  const dispatch = useDispatch();
  const [form, setForm] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setErrors((er) => ({ ...er, [k]: null })); };

  const submit = async (e) => {
    e.preventDefault();
    const found = compact({
      currentPassword: form.currentPassword ? null : "Enter your current password",
      newPassword: validatePassword(form.newPassword),
      confirm: form.confirm !== form.newPassword ? "Passwords don't match" : null,
    });
    setErrors(found || {});
    if (found) return;
    setSaving(true);
    try {
      const { accessToken } = await userApi.changePassword({ currentPassword: form.currentPassword, newPassword: form.newPassword });
      dispatch(setToken(accessToken)); // other devices are signed out; this one stays signed in
      setForm({ currentPassword: "", newPassword: "", confirm: "" });
      toast.success("Password changed. You've been signed out on other devices.");
    } catch (err) {
      setErrors(getFieldErrors(err));
      toast.error(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const input = (k, label, autoComplete, hint) => (
    <Field label={label} htmlFor={k} error={errors[k]} hint={hint}>
      <input id={k} type="password" value={form[k]} onChange={set(k)} autoComplete={autoComplete} className={`input ${errors[k] ? "input-error" : ""}`} />
    </Field>
  );

  return (
    <form onSubmit={submit} noValidate className="max-w-md space-y-4">
      {input("currentPassword", "Current password", "current-password")}
      {input("newPassword", "New password", "new-password", "At least 8 characters, with a letter and a number")}
      {input("confirm", "Confirm new password", "new-password")}
      <button type="submit" className="btn-primary" disabled={saving}>{saving && <Spinner className="h-4 w-4" />}Change password</button>
    </form>
  );
};

const Addresses = () => {
  const { data: addresses, loading, setData } = useApi(userApi.addresses, [], { initialData: [] });
  const [editing, setEditing] = useState(null); // null | "new" | address
  const [busy, setBusy] = useState(false);
  const [serverErrors, setServerErrors] = useState({});
  const [toDelete, setToDelete] = useState(null);

  const save = async (address) => {
    setBusy(true);
    setServerErrors({});
    try {
      const list = editing === "new" ? await userApi.addAddress(address) : await userApi.updateAddress(editing._id, address);
      setData(list);
      setEditing(null);
      toast.success("Address saved");
    } catch (err) {
      setServerErrors(normalizeFieldErrors(getFieldErrors(err)));
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const run = async (fn, message) => {
    setBusy(true);
    try {
      setData(await fn());
      toast.success(message);
      return true;
    } catch (err) {
      toast.error(getErrorMessage(err));
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LineSkeleton rows={2} />;

  if (editing) {
    return (
      <div className="max-w-2xl">
        <h3 className="mb-4 font-semibold">{editing === "new" ? "Add address" : "Edit address"}</h3>
        <AddressForm initial={editing === "new" ? {} : editing} onSubmit={save} onCancel={() => setEditing(null)} busy={busy} serverErrors={serverErrors} />
      </div>
    );
  }

  return (
    <div>
      {addresses.length === 0 ? (
        <EmptyState title="No saved addresses" message="Save an address to check out faster."
          action={<button type="button" className="btn-primary" onClick={() => setEditing("new")}>Add address</button>} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            {addresses.map((a) => (
              <div key={a._id} className={`rounded-lg border p-4 ${a.isDefault ? "border-teal-600" : "border-gray-200"}`}>
                {a.isDefault && <span className="badge mb-2 bg-teal-100 text-teal-800">Default</span>}
                <AddressText address={a} />
                <div className="mt-3 flex flex-wrap gap-3 text-sm">
                  <button type="button" className="link" onClick={() => setEditing(a)} disabled={busy}>Edit</button>
                  {!a.isDefault && (
                    <button type="button" className="link" disabled={busy}
                      onClick={() => run(() => userApi.updateAddress(a._id, { isDefault: true }), "Default address updated")}>
                      Set as default
                    </button>
                  )}
                  <button type="button" className="text-red-600 hover:underline" onClick={() => setToDelete(a)} disabled={busy}>Delete</button>
                </div>
              </div>
            ))}
          </div>
          {addresses.length < 10 && <button type="button" className="btn-outline mt-4" onClick={() => setEditing("new")}>+ Add address</button>}
        </>
      )}
      <ConfirmDialog open={Boolean(toDelete)} title="Delete this address?" message={toDelete ? `${toDelete.fullName}, ${toDelete.line1}, ${toDelete.city}` : ""}
        confirmLabel="Delete" danger busy={busy} onClose={() => setToDelete(null)}
        onConfirm={async () => { if (await run(() => userApi.removeAddress(toDelete._id), "Address deleted")) setToDelete(null); }} />
    </div>
  );
};

const TABS = [
  { key: "profile", label: "Profile", Component: ProfileForm },
  { key: "password", label: "Password", Component: PasswordForm },
  { key: "addresses", label: "Addresses", Component: Addresses },
];

const Profile = () => {
  const [params, setParams] = useSearchParams();
  const tab = TABS.find((t) => t.key === params.get("tab")) || TABS[0];

  return (
    <div className="container-page py-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold sm:text-3xl">My account</h1>
        <Link to="/orders" className="link text-sm">View my orders →</Link>
      </div>
      <div className="card">
        <div className="flex gap-1 overflow-x-auto border-b border-gray-200 px-4" role="tablist">
          {TABS.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={t.key === tab.key}
              onClick={() => setParams(t.key === "profile" ? {} : { tab: t.key })}
              className={`-mb-px whitespace-nowrap border-b-2 px-4 py-3 text-sm font-medium ${t.key === tab.key ? "border-teal-600 text-teal-700" : "border-transparent text-gray-600 hover:text-gray-900"}`}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="p-6" role="tabpanel"><tab.Component /></div>
      </div>
    </div>
  );
};

export default Profile;
