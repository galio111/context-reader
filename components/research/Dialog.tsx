"use client";
import { useEffect, useRef, type ReactNode } from "react";
export function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="research-dialog"
      onCancel={close}
      aria-label={title}
    >
      <header>
        <h2>{title}</h2>
        <button type="button" aria-label="关闭窗口" onClick={close}>
          ×
        </button>
      </header>
      {children}
    </dialog>
  );
}
