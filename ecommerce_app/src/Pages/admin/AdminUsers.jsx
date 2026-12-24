import React, { useState } from "react";
import { useSelector } from "react-redux";
import { useSearchParams } from "react-router-dom";
import { userApi } from "../../api";
import { useApi } from "../../hooks/useApi";
import { getErrorMessage } from "../../requestMethod";
import { toast } from "../../components/Toast";
import { ConfirmDialog, EmptyState, ErrorState, LineSkeleton, Pagination } from "../../components/ui";
import { formatDate, fullName } from "../../utils/format";

const AdminUsers = () => {
  const me = useSelector((s) => s.user.currentUser);
  const [params, setParams] = useSearchParams();
  const search = params.get("search") || "";
  const page = Math.max(1, parseInt(params.get("page"), 10) || 1);
  const { data, loading, error, reload, setData } = useApi(() => userApi.list({ search, page }), [search, page],
    { initialData: { users: [], totalPages: 1, total: 0 } });
  const [pending, setPending] = useState(null); // { type: "role" | "delete", user }
  const [busy, setBusy] = useState(false);

  const confirm = async () => {
    const { type, user } = pending;
    setBusy(true);
    try {
      if (type === "role") {
        const updated = await userApi.setRole(user._id, !user.isAdmin);
        setData((d) => ({ ...d, users: d.users.map((u) => (u._id === updated._id ? updated : u)) }));
        toast.success(`${user.username} is ${updated.isAdmin ? "now an admin" : "no longer an admin"}`);
      } else {
        await userApi.remove(user._id);
        toast.success(`${user.username} deleted`);
        reload();
      }
      setPending(null);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Users <span className="text-base font-normal text-gray-500">({data.total})</span></h1>
      <form className="card p-4" onSubmit={(e) => { e.preventDefault(); const q = new FormData(e.currentTarget).get("q").trim(); setParams(q ? { search: q } : {}); }}>
        <input name="q" defaultValue={search} key={search} className="input" placeholder="Search by name, username or email, then press Enter" aria-label="Search users" />
      </form>

      {loading ? <LineSkeleton rows={6} /> : error ? <ErrorState message={error} onRetry={reload} /> : data.users.length === 0 ? (
        <EmptyState title="No users found" />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-gray-200 bg-gray-50 text-xs uppercase text-gray-500">
              <tr><th className="p-3">User</th><th className="p-3">Email</th><th className="p-3">Joined</th><th className="p-3">Role</th><th className="p-3 text-right">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {data.users.map((u) => {
                const isMe = u._id === me._id;
                return (
                  <tr key={u._id}>
                    <td className="p-3"><p className="font-medium">{fullName(u)}</p><p className="text-xs text-gray-500">@{u.username}</p></td>
                    <td className="p-3">{u.email}</td>
                    <td className="p-3 text-gray-600">{formatDate(u.createdAt)}</td>
                    <td className="p-3">{u.isAdmin ? <span className="badge bg-teal-100 text-teal-800">Admin</span> : <span className="badge bg-gray-100 text-gray-700">Customer</span>}</td>
                    <td className="p-3 text-right">
                      {isMe ? <span className="text-xs text-gray-400">This is you</span> : (
                        <>
                          <button type="button" className="btn-outline btn-sm" onClick={() => setPending({ type: "role", user: u })}>
                            {u.isAdmin ? "Remove admin" : "Make admin"}
                          </button>
                          <button type="button" className="btn-ghost btn-sm ml-1 text-red-600" onClick={() => setPending({ type: "delete", user: u })}>Delete</button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} totalPages={data.totalPages} onChange={(p) => setParams({ ...(search ? { search } : {}), ...(p > 1 ? { page: String(p) } : {}) })} />

      <ConfirmDialog open={Boolean(pending)} busy={busy} onClose={() => setPending(null)} onConfirm={confirm}
        danger={pending?.type === "delete" || pending?.user?.isAdmin}
        title={pending?.type === "delete" ? `Delete ${pending?.user.username}?` : pending?.user.isAdmin ? `Remove admin access from ${pending?.user.username}?` : `Make ${pending?.user.username} an admin?`}
        message={pending?.type === "delete"
          ? "Their account and cart are deleted. Their orders are kept for your records."
          : pending?.user.isAdmin ? "They will lose access to the admin dashboard immediately." : "They will be able to manage products, orders and users."}
        confirmLabel={pending?.type === "delete" ? "Delete user" : "Confirm"} />
    </div>
  );
};

export default AdminUsers;
