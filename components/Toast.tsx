"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { CheckCircleIcon, ExclamationTriangleIcon, XMarkIcon } from "@heroicons/react/24/outline";

type ToastKind = "success" | "error" | "info";
interface ToastItem {
  id: number;
  kind: ToastKind;
  text: string;
}

const ToastContext = createContext<(text: string, kind?: ToastKind) => void>(() => {});

/** Avisos rápidos no canto da tela (substituem os alert()) */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number) => setItems((list) => list.filter((t) => t.id !== id)), []);
  const show = useCallback(
    (text: string, kind: ToastKind = "success") => {
      const id = Date.now() + Math.random();
      setItems((list) => [...list.slice(-2), { id, kind, text }]);
      setTimeout(() => dismiss(id), kind === "error" ? 6000 : 3500);
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        aria-live="polite"
        className="fixed z-[60] left-4 right-4 bottom-20 md:bottom-6 md:left-auto md:right-6 md:w-96 flex flex-col gap-2 pointer-events-none"
      >
        {items.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-2 rounded-lg px-4 py-3 shadow-lg text-sm border ${
              t.kind === "error"
                ? "bg-red-50 border-red-200 text-red-800"
                : t.kind === "info"
                ? "bg-white border-gray-200 text-gray-800"
                : "bg-green-50 border-green-200 text-green-800"
            }`}
          >
            {t.kind === "error" ? (
              <ExclamationTriangleIcon className="h-5 w-5 shrink-0" />
            ) : (
              <CheckCircleIcon className="h-5 w-5 shrink-0" />
            )}
            <span className="flex-1">{t.text}</span>
            <button onClick={() => dismiss(t.id)} aria-label="Fechar aviso" className="shrink-0 opacity-60 hover:opacity-100">
              <XMarkIcon className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
