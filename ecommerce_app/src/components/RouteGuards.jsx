import React from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useSelector } from "react-redux";

// Pages that need a logged-in user. Remembers where the user was going.
export const RequireAuth = ({ children }) => {
  const user = useSelector((state) => state.user.currentUser);
  const location = useLocation();
  if (!user) return <Navigate to="/signin" replace state={{ from: location }} />;
  return children || <Outlet />;
};

// Admin pages. The API checks the role on every request too; this only hides the UI.
export const RequireAdmin = ({ children }) => {
  const user = useSelector((state) => state.user.currentUser);
  const location = useLocation();
  if (!user) return <Navigate to="/signin" replace state={{ from: location }} />;
  if (!user.isAdmin) return <Navigate to="/" replace />;
  return children || <Outlet />;
};

// Login/register: a logged-in user is sent on to where they were going.
export const GuestOnly = ({ children }) => {
  const user = useSelector((state) => state.user.currentUser);
  const location = useLocation();
  if (user) {
    const from = location.state?.from;
    const to = from ? `${from.pathname}${from.search || ""}` : "/";
    return <Navigate to={to} replace />;
  }
  return children;
};
