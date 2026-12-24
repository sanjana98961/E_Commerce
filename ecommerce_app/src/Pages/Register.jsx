import React, { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { register } from "../Redux/ApiCallsLogin";
import { clearAuthError } from "../Redux/Useredux";
import AuthShell from "../components/AuthShell";
import { Field, Spinner } from "../components/ui";
import { toast } from "../components/Toast";
import { compact, validateEmail, validatePassword, validateUsername } from "../utils/validation";

const Register = () => {
  const dispatch = useDispatch();
  const location = useLocation();
  const { isFetching, error } = useSelector((state) => state.user);
  const [form, setForm] = useState({ firstName: "", lastName: "", username: "", email: "", password: "", confirmPassword: "" });
  const [errors, setErrors] = useState({});
  const [agreed, setAgreed] = useState(false);

  useEffect(() => { dispatch(clearAuthError()); }, [dispatch]);

  const set = (key) => (e) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    if (errors[key]) setErrors((er) => ({ ...er, [key]: null }));
  };

  const submit = async (e) => {
    e.preventDefault();
    const next = compact({
      firstName: form.firstName.trim() ? null : "First name is required",
      username: validateUsername(form.username),
      email: validateEmail(form.email),
      password: validatePassword(form.password),
      confirmPassword: form.confirmPassword !== form.password ? "Passwords don't match" : null,
      agreed: agreed ? null : "Please accept to continue",
    });
    setErrors(next || {});
    if (next) return;

    const { confirmPassword, ...details } = form;
    const result = await register(dispatch, { ...details, email: details.email.trim(), username: details.username.trim() });
    if (result.ok) toast.success("Account created. Welcome!");
    else setErrors(result.fieldErrors || {});
  };

  const input = (key, props = {}) => (
    <input id={key} value={form[key]} onChange={set(key)} className={`input ${errors[key] ? "input-error" : ""}`} {...props} />
  );

  return (
    <AuthShell title="Create an account" subtitle="It only takes a minute."
      image="https://images.pexels.com/photos/6984661/pexels-photo-6984661.jpeg?auto=compress&cs=tinysrgb&dpr=2&h=650&w=940">
      <form className="space-y-4" onSubmit={submit} noValidate>
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <div className="grid grid-cols-2 gap-3">
          <Field label="First name" htmlFor="firstName" error={errors.firstName}>{input("firstName", { autoComplete: "given-name", autoFocus: true })}</Field>
          <Field label="Last name" htmlFor="lastName" error={errors.lastName}>{input("lastName", { autoComplete: "family-name" })}</Field>
        </div>
        <Field label="Username" htmlFor="username" error={errors.username}>{input("username", { autoComplete: "username" })}</Field>
        <Field label="Email" htmlFor="email" error={errors.email}>{input("email", { type: "email", autoComplete: "email" })}</Field>
        <Field label="Password" htmlFor="password" error={errors.password} hint="At least 8 characters, with a letter and a number">
          {input("password", { type: "password", autoComplete: "new-password" })}
        </Field>
        <Field label="Confirm password" htmlFor="confirmPassword" error={errors.confirmPassword}>
          {input("confirmPassword", { type: "password", autoComplete: "new-password" })}
        </Field>
        <div>
          <label className="flex items-start gap-2 text-xs text-gray-600">
            <input type="checkbox" checked={agreed} onChange={(e) => { setAgreed(e.target.checked); setErrors((er) => ({ ...er, agreed: null })); }} className="mt-0.5 h-4 w-4 accent-teal-600" />
            I consent to the processing of my personal data to create and manage my account and orders.
          </label>
          {errors.agreed && <p className="field-error">{errors.agreed}</p>}
        </div>
        <button type="submit" disabled={isFetching} className="btn-primary w-full py-3">
          {isFetching && <Spinner className="h-4 w-4" />} {isFetching ? "Creating account..." : "Create account"}
        </button>
        <p className="text-center text-sm text-gray-600">
          Already have an account? <Link to="/signin" state={location.state} className="link">Sign in</Link>
        </p>
      </form>
    </AuthShell>
  );
};

export default Register;
