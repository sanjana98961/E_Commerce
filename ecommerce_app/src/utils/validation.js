// Client-side checks that mirror the API's rules, so users see problems before submitting.
// The server validates everything again.
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const validateEmail = (v) => (!v?.trim() ? "Email is required" : EMAIL_RE.test(v.trim()) ? null : "Enter a valid email address");

export const validateUsername = (v) => {
  if (!v?.trim()) return "Username is required";
  return /^[a-zA-Z0-9_.]{3,30}$/.test(v.trim()) ? null : "3-30 characters: letters, numbers, _ or .";
};

export const validatePassword = (v) => {
  if (!v) return "Password is required";
  if (v.length < 8) return "At least 8 characters";
  if (!/[A-Za-z]/.test(v) || !/[0-9]/.test(v)) return "Must contain a letter and a number";
  return null;
};

export const validateAddress = (a) => ({
  fullName: a.fullName?.trim() ? null : "Full name is required",
  phone: !a.phone?.trim() ? "Phone is required" : /^[0-9+\-\s()]{7,20}$/.test(a.phone.trim()) ? null : "Enter a valid phone number",
  line1: a.line1?.trim() ? null : "Address is required",
  city: a.city?.trim() ? null : "City is required",
  state: a.state?.trim() ? null : "State is required",
  postalCode: !a.postalCode?.trim() ? "Postal code is required" : /^[A-Za-z0-9\s-]{3,12}$/.test(a.postalCode.trim()) ? null : "Enter a valid postal code",
});

// Drops empty entries; returns null when there are no errors.
export const compact = (errors) => {
  const e = Object.fromEntries(Object.entries(errors).filter(([, v]) => v));
  return Object.keys(e).length ? e : null;
};

// API field errors for addresses come back as e.g. "addresses.0.phone"; keep the last part.
export const normalizeFieldErrors = (details = {}) =>
  Object.fromEntries(Object.entries(details).map(([k, v]) => [k.split(".").pop(), v]));
