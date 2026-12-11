"use client";

import { Layers, Pencil, Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Sheet } from "./Sheet";

export type WalletItem = {
  id: number;
  name: string;
  /** El frente de la tarjeta (CardFace). */
  face: ReactNode;
  /** Lo que se muestra debajo al abrirla. */
  detail: ReactNode;
  /** El formulario para editarla (CardEditor). */
  editor: ReactNode;
};

// Alto de la tarjeta: ancho / 1.586 (proporción de una tarjeta real), en unidades del contenedor.
const CARD_H = "63.05cqw";
/** Lo que se ve de cada tarjeta apilada: su nombre y su etiqueta. */
const PEEK = 64;
/** Separación de las tarjetas que quedan atrás cuando abres una. */
const DECK_STEP = 10;
const DECK_SHOW = 56;
const GAP = 16;
const SHADOW_ROOM = 14;

/**
 * Tarjetas apiladas como en una cartera: se ve la parte de arriba de cada una.
 * Al tocar una, sube y se abre su detalle; las demás quedan atrás, abajo de ella.
 */
export function Wallet({ items, adder, overview }: { items: WalletItem[]; adder: ReactNode; overview: ReactNode }) {
  const [selectedId, setSelectedId] = useState<number | null>(items.length === 1 ? items[0].id : null);
  // `sheet` queda con el último valor al cerrar, para no desmontar el formulario justo al enviarlo.
  const [sheet, setSheet] = useState<"add" | "edit">("add");
  const [sheetOpen, setSheetOpen] = useState(false);
  // Cambia cada vez que se abre la hoja, para empezar con el formulario limpio.
  const [sheetKey, setSheetKey] = useState(0);
  const selected = items.find((i) => i.id === selectedId) ?? null;
  const others = selected ? items.filter((i) => i.id !== selected.id) : items;

  const openSheet = (kind: "add" | "edit") => {
    setSheetKey((k) => k + 1);
    setSheet(kind);
    setSheetOpen(true);
  };

  const height = selected
    ? others.length
      ? `calc(${CARD_H} + ${GAP + (others.length - 1) * DECK_STEP + DECK_SHOW}px)`
      : `calc(${CARD_H} + ${SHADOW_ROOM}px)`
    : `calc(${CARD_H} + ${Math.max(0, items.length - 1) * PEEK + SHADOW_ROOM}px)`;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-2">
        <h1 className="flex-1 text-xl font-semibold">Tarjetas</h1>
        {selected && items.length > 1 && (
          <button type="button" onClick={() => setSelectedId(null)} className="btn-quiet !px-3 text-sm">
            <Layers size={18} aria-hidden />
            Todas
          </button>
        )}
        <button type="button" onClick={() => openSheet("add")} className="btn !rounded-full !px-0 w-11" aria-label="Agregar tarjeta">
          <Plus size={22} aria-hidden />
        </button>
      </div>

      {items.length === 0 ? (
        <button
          type="button"
          onClick={() => openSheet("add")}
          className="grid aspect-[1.586] w-full place-items-center rounded-[18px] border-2 border-dashed border-line text-ink-2"
        >
          <span className="flex flex-col items-center gap-2">
            <Plus size={28} aria-hidden />
            <span className="font-medium">Agrega tu primera tarjeta</span>
            <span className="max-w-60 text-sm">Con su día de corte y de pago te digo cuánto pagar y cuándo.</span>
          </span>
        </button>
      ) : (
        <div className="@container">
        <div className="relative overflow-hidden transition-[height] duration-500 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none" style={{ height }}>
          {items.map((item, i) => {
            const isSel = item.id === selected?.id;
            const j = others.indexOf(item);
            const top = !selected ? `${i * PEEK}px` : isSel ? "0px" : `calc(${CARD_H} + ${GAP + j * DECK_STEP}px)`;
            const z = !selected ? i : isSel ? items.length + 1 : j;
            return (
              <button
                key={item.id}
                type="button"
                aria-expanded={isSel}
                aria-label={isSel ? `${item.name}: cerrar y ver todas` : `${item.name}: ver detalle`}
                onClick={() => setSelectedId(isSel && items.length > 1 ? null : item.id)}
                className="absolute inset-x-0 block origin-top transition-[top,transform] duration-500 ease-[cubic-bezier(0.2,0.8,0.2,1)] active:brightness-95 motion-reduce:transition-none"
                style={{ top, zIndex: z, transform: selected && !isSel ? "scale(0.94)" : "none" }}
              >
                {item.face}
              </button>
            );
          })}
        </div>
        </div>
      )}

      {selected ? (
        <div key={selected.id} className="flex flex-col gap-4">
          <button type="button" onClick={() => openSheet("edit")} className="btn-quiet w-full">
            <Pencil size={16} aria-hidden />
            Editar tarjeta
          </button>
          {selected.detail}
        </div>
      ) : (
        items.length > 0 && overview
      )}

      <Sheet open={sheetOpen} onClose={() => setSheetOpen(false)} title={sheet === "edit" ? `Editar ${selected?.name ?? "tarjeta"}` : "Nueva tarjeta"}>
        <div key={sheetKey}>{sheet === "edit" ? selected?.editor : adder}</div>
      </Sheet>
    </div>
  );
}
