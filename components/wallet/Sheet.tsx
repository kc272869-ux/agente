"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";

/**
 * Hoja que sube desde abajo (dialog nativo: atrapa el foco y se cierra con Esc).
 * Se cierra sola al enviar un formulario de adentro.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose(); // toque en el fondo oscuro
      }}
    >
      <div className="sheet-body" onSubmit={() => setTimeout(onClose, 0)}>
        <div aria-hidden className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-line" />
        <div className="flex items-center justify-between gap-3 px-4 pt-2 pb-1">
          <h2 id={titleId} className="text-lg font-semibold">
            {title}
          </h2>
          <button type="button" onClick={onClose} className="btn-quiet !rounded-full !px-0 w-11" aria-label="Cerrar">
            <X size={20} aria-hidden />
          </button>
        </div>
        <div className="px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </dialog>
  );
}
