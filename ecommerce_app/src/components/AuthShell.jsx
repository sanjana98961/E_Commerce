import React from "react";
import { Link } from "react-router-dom";
import { STORE_NAME } from "../config";

// Full-page background used by the sign-in and register pages.
const AuthShell = ({ title, subtitle, image, children }) => (
  <div className="flex min-h-screen items-center justify-center bg-cover bg-center px-4 py-10" style={{ backgroundImage: `linear-gradient(rgba(255,255,255,.55), rgba(255,255,255,.55)), url('${image}')` }}>
    <div className="card w-full max-w-md p-6 shadow-xl sm:p-8">
      <Link to="/" className="mb-6 block text-center text-2xl font-bold">{STORE_NAME}</Link>
      <h1 className="text-xl font-semibold">{title}</h1>
      {subtitle && <p className="mt-1 text-sm text-gray-500">{subtitle}</p>}
      <div className="mt-6">{children}</div>
    </div>
  </div>
);

export default AuthShell;
