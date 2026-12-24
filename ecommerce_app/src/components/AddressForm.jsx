import React, { useState } from "react";
import { Field, Spinner } from "./ui";
import { compact, validateAddress } from "../utils/validation";

export const EMPTY_ADDRESS = { fullName: "", phone: "", line1: "", line2: "", city: "", state: "", postalCode: "", country: "India" };

// Controlled address form. `onSubmit(address)` may return field errors from the server.
const AddressForm = ({ initial, onSubmit, onCancel, submitLabel = "Save address", extra, busy, serverErrors }) => {
  const [address, setAddress] = useState({ ...EMPTY_ADDRESS, ...initial });
  const [errors, setErrors] = useState({});
  const shown = { ...serverErrors, ...errors };

  const set = (key) => (e) => {
    setAddress((a) => ({ ...a, [key]: e.target.value }));
    setErrors((er) => ({ ...er, [key]: null }));
  };

  const submit = (e) => {
    e.preventDefault();
    const found = compact(validateAddress(address));
    setErrors(found || {});
    if (!found) onSubmit(address);
  };

  const input = (key, label, props = {}) => (
    <Field label={label} htmlFor={`addr-${key}`} error={shown[key]}>
      <input id={`addr-${key}`} value={address[key]} onChange={set(key)} className={`input ${shown[key] ? "input-error" : ""}`} {...props} />
    </Field>
  );

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {input("fullName", "Full name", { autoComplete: "name" })}
        {input("phone", "Phone", { type: "tel", autoComplete: "tel" })}
      </div>
      {input("line1", "Address", { autoComplete: "address-line1", placeholder: "House no., street" })}
      {input("line2", "Apartment, landmark (optional)", { autoComplete: "address-line2" })}
      <div className="grid gap-4 sm:grid-cols-3">
        {input("city", "City", { autoComplete: "address-level2" })}
        {input("state", "State", { autoComplete: "address-level1" })}
        {input("postalCode", "Postal code", { autoComplete: "postal-code" })}
      </div>
      {input("country", "Country", { autoComplete: "country-name" })}
      {extra}
      <div className="flex gap-2">
        <button type="submit" className="btn-primary" disabled={busy}>{busy && <Spinner className="h-4 w-4" />}{submitLabel}</button>
        {onCancel && <button type="button" className="btn-outline" onClick={onCancel} disabled={busy}>Cancel</button>}
      </div>
    </form>
  );
};

export const AddressText = ({ address }) => (
  <address className="text-sm not-italic leading-relaxed text-gray-700">
    <span className="font-medium text-gray-900">{address.fullName}</span><br />
    {address.line1}{address.line2 ? `, ${address.line2}` : ""}<br />
    {address.city}, {address.state} {address.postalCode}<br />
    {address.country}<br />
    {address.phone}
  </address>
);

export default AddressForm;
