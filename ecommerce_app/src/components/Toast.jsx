import React, { useEffect, useState } from "react";
import { CheckCircleOutline, ErrorOutline, InfoOutlined, Close } from "@mui/icons-material";

// Tiny toast system usable from anywhere (components, Redux thunks):
//   toast.success("Saved"); toast.error("Oops"); toast.info("FYI")
let listeners = [];
let nextId = 1;
const emit = (type, message) => {
  if (!message) return;
  const item = { id: nextId++, type, message };
  listeners.forEach((l) => l(item));
};

export const toast = {
  success: (m) => emit("success", m),
  error: (m) => emit("error", m),
  info: (m) => emit("info", m),
};

const STYLES = {
  success: { cls: "border-green-500", Icon: CheckCircleOutline, icon: "text-green-600" },
  error: { cls: "border-red-500", Icon: ErrorOutline, icon: "text-red-600" },
  info: { cls: "border-teal-500", Icon: InfoOutlined, icon: "text-teal-600" },
};

export const ToastContainer = () => {
  const [items, setItems] = useState([]);

  useEffect(() => {
    const add = (item) => {
      setItems((prev) => [...prev.filter((p) => p.message !== item.message), item].slice(-4));
      setTimeout(() => setItems((prev) => prev.filter((p) => p.id !== item.id)), item.type === "error" ? 6000 : 3500);
    };
    listeners.push(add);
    return () => {
      listeners = listeners.filter((l) => l !== add);
    };
  }, []);

  return (
    <div className="fixed bottom-4 right-4 left-4 sm:left-auto z-[1000] flex flex-col gap-2 sm:w-96" aria-live="polite">
      {items.map(({ id, type, message }) => {
        const { cls, Icon, icon } = STYLES[type];
        return (
          <div key={id} role={type === "error" ? "alert" : "status"} className={`flex items-start gap-3 bg-white shadow-lg rounded-lg border-l-4 ${cls} p-3 animate-[fadeIn_.2s_ease-out]`}>
            <Icon className={icon} fontSize="small" />
            <p className="flex-1 text-sm text-gray-800">{message}</p>
            <button type="button" aria-label="Dismiss" onClick={() => setItems((prev) => prev.filter((p) => p.id !== id))} className="text-gray-400 hover:text-gray-600">
              <Close fontSize="small" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
