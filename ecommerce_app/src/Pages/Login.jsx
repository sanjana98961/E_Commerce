import React, { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { login } from "../Redux/ApiCallsLogin"
import { clearAuthError } from "../Redux/Useredux";
import AuthShell from "../components/AuthShell";
import { Field, Spinner } from "../components/ui";
import { toast } from "../components/Toast";
import { fullName } from "../utils/format";

const Login = () => {
  const [identifier, setIdentifier] = useState("")
  const [password, setPassword] = useState("")
  const [errors, setErrors] = useState({})
  const dispatch = useDispatch()
  const location = useLocation()
  const { isFetching, error } = useSelector((state) => state.user)

  useEffect(() => { dispatch(clearAuthError()) }, [dispatch])

  const handleLoginClick = async (e) => {
    e.preventDefault()
    const next = {
      identifier: identifier.trim() ? null : "Enter your email or username",
      password: password ? null : "Enter your password",
    }
    setErrors(next)
    if (next.identifier || next.password) return

    const result = await login(dispatch, { identifier: identifier.trim(), password })
    // On success GuestOnly redirects to where the user was going.
    if (result.ok) toast.success(`Welcome back, ${fullName(result.user)}!`)
  }

  return (
    <AuthShell title="Sign in" subtitle="Welcome back! Sign in to your account."
      image="https://images.pexels.com/photos/6984650/pexels-photo-6984650.jpeg?auto=compress&cs=tinysrgb&dpr=2&h=650&w=940">
      <form className="space-y-4" onSubmit={handleLoginClick} noValidate>
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <Field label="Email or username" htmlFor="identifier" error={errors.identifier}>
          <input id="identifier" autoComplete="username" value={identifier} onChange={(e) => setIdentifier(e.target.value)}
            className={`input ${errors.identifier ? "input-error" : ""}`} type="text" autoFocus />
        </Field>
        <Field label="Password" htmlFor="password" error={errors.password}>
          <input id="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)}
            className={`input ${errors.password ? "input-error" : ""}`} type="password" />
        </Field>
        <button type="submit" disabled={isFetching} className="btn-primary w-full py-3">
          {isFetching && <Spinner className="h-4 w-4" />} {isFetching ? "Signing in..." : "Sign in"}
        </button>
        <p className="text-center text-sm text-gray-600">
          New here? <Link to="/register" state={location.state} className="link">Create an account</Link>
        </p>
      </form>
    </AuthShell>
  );
};

export default Login;
