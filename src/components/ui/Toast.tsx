"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

const ToastContext = createContext<(msg: string) => void>(() => {});

export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [msg, setMsg] = useState<{ text: string; key: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const show = useCallback((text: string) => {
    setMsg({ text, key: Date.now() });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(null), 3200);
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-5 z-[2000] flex justify-center px-4">
        {msg && (
          <div key={msg.key} className="anim-rise rounded-2xl bg-ink px-4 py-2.5 text-sm font-medium text-panel shadow-xl">
            {msg.text}
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}
