import React, { useState } from "react";
import { useDispatch } from "react-redux";
import { orderApi } from "../api";
import { fetchCart } from "../Redux/Cartredux";
import { getErrorMessage } from "../requestMethod";
import { toast } from "../components/Toast";
import { ConfirmDialog } from "../components/ui";

// Customer actions on an order: cancel (with a confirmation dialog) and retry an
// unfinished card payment. Render `dialog` somewhere in the page.
export const useOrderActions = (onUpdated) => {
  const dispatch = useDispatch();
  const [busy, setBusy] = useState(null);
  const [target, setTarget] = useState(null);
  const [reason, setReason] = useState("");

  const cancel = (order) => {
    setReason("");
    setTarget(order);
  };

  const confirmCancel = async () => {
    setBusy("cancel");
    try {
      const updated = await orderApi.cancel(target._id, reason.trim());
      onUpdated(updated);
      dispatch(fetchCart()); // unpaid card orders put their items back in the cart
      toast.success(updated.paymentStatus === "refunded" ? "Order cancelled and payment refunded" : "Order cancelled");
      setTarget(null);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const pay = async (order) => {
    setBusy("pay");
    try {
      const { checkoutUrl } = await orderApi.pay(order._id);
      window.location.assign(checkoutUrl);
    } catch (err) {
      toast.error(getErrorMessage(err));
      setBusy(null);
    }
  };

  const paid = target?.paymentStatus === "paid";
  const dialog = React.createElement(
    ConfirmDialog,
    {
      open: Boolean(target),
      title: `Cancel order ${target?.orderNumber || ""}?`,
      message: paid ? "Your card payment will be refunded in full." : "This can't be undone.",
      confirmLabel: "Cancel order",
      cancelLabel: "Keep order",
      danger: true,
      busy: busy === "cancel",
      onConfirm: confirmCancel,
      onClose: () => setTarget(null),
    },
    React.createElement(
      "label",
      { className: "block text-sm" },
      React.createElement("span", { className: "label" }, "Reason (optional)"),
      React.createElement("textarea", {
        className: "input", rows: 2, maxLength: 200, value: reason, onChange: (e) => setReason(e.target.value),
      })
    )
  );

  return { cancel, pay, busy, dialog };
};
