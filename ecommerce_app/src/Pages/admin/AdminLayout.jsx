import React from "react";
import { NavLink, Outlet } from "react-router-dom";
import { DashboardOutlined, Inventory2Outlined, CategoryOutlined, ReceiptLongOutlined, PeopleOutline } from "@mui/icons-material";

const LINKS = [
  { to: "/admin", label: "Dashboard", Icon: DashboardOutlined, end: true },
  { to: "/admin/products", label: "Products", Icon: Inventory2Outlined },
  { to: "/admin/categories", label: "Categories", Icon: CategoryOutlined },
  { to: "/admin/orders", label: "Orders", Icon: ReceiptLongOutlined },
  { to: "/admin/users", label: "Users", Icon: PeopleOutline },
];

const AdminLayout = () => (
  <div className="container-page py-8">
    <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
      <aside>
        <p className="mb-3 px-3 text-xs font-semibold uppercase tracking-wider text-gray-500">Admin</p>
        <nav className="flex gap-1 overflow-x-auto lg:flex-col" aria-label="Admin">
          {LINKS.map(({ to, label, Icon, end }) => (
            <NavLink key={to} to={to} end={end}
              className={({ isActive }) => `flex items-center gap-3 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium ${isActive ? "bg-teal-600 text-white" : "text-gray-700 hover:bg-gray-100"}`}>
              <Icon fontSize="small" /> {label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <section className="min-w-0"><Outlet /></section>
    </div>
  </div>
);

export default AdminLayout;
