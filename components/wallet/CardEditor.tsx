"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import type { Card } from "@/lib/types";
import { CardFace } from "./CardFace";

export const CARD_COLORS = [
  { value: "#1F6F5C", label: "Verde" },
  { value: "#24408E", label: "Azul" },
  { value: "#6B2FA0", label: "Morado" },
  { value: "#A3262A", label: "Rojo" },
  { value: "#C46A12", label: "Naranja" },
  { value: "#2B2F36", label: "Grafito" },
  { value: "#0E7490", label: "Turquesa" },
  { value: "#9D174D", label: "Rosa" },
];

type Action = (formData: FormData) => Promise<void>;

/** Formulario de tarjeta con vista previa: lo que escribes se ve en el plástico. */
export function CardEditor({ card, save, remove }: { card?: Card; save: Action; remove?: Action }) {
  const [name, setName] = useState(card?.name ?? "");
  const [bank, setBank] = useState(card?.bank ?? "");
  const [last4, setLast4] = useState(card?.last4 ?? "");
  const [kind, setKind] = useState<Card["kind"]>(card?.kind ?? "credito");
  const initialColor = CARD_COLORS.find((c) => c.value.toUpperCase() === card?.color?.toUpperCase())?.value ?? CARD_COLORS[0].value;
  const [color, setColor] = useState(card?.color ?? initialColor);
  const [confirmDelete, setConfirmDelete] = useState(false);

  return (
    <div className="flex flex-col gap-5">
      <div className="mx-auto w-full max-w-sm pt-1">
        <CardFace name={name} bank={bank || null} last4={/^\d{4}$/.test(last4) ? last4 : null} kind={kind} color={color} />
      </div>

      <form action={save} className="grid grid-cols-2 gap-3">
        {card && <input type="hidden" name="id" value={card.id} />}

        <label className="col-span-2 flex flex-col gap-1 text-sm">
          <span className="text-ink-2">Cómo la llamas</span>
          <input name="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Nu, BBVA Azul…" className="field" required />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-ink-2">Banco</span>
          <input name="bank" value={bank} onChange={(e) => setBank(e.target.value)} className="field" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-ink-2">Últimos 4 dígitos</span>
          <input
            name="last4"
            value={last4}
            onChange={(e) => setLast4(e.target.value.replace(/\D/g, "").slice(0, 4))}
            inputMode="numeric"
            pattern="\d{4}"
            maxLength={4}
            className="field font-mono tracking-widest"
          />
        </label>

        <fieldset className="col-span-2">
          <legend className="mb-1 text-sm text-ink-2">Tipo</legend>
          <div className="grid grid-cols-2 gap-1 rounded-[14px] bg-track p-1">
            {(["credito", "debito"] as const).map((k) => (
              <label key={k} className="relative">
                <input
                  type="radio"
                  name="kind"
                  value={k}
                  checked={kind === k}
                  onChange={() => setKind(k)}
                  className="peer sr-only"
                />
                <span className="flex min-h-11 cursor-pointer items-center justify-center rounded-[11px] text-sm font-medium text-ink-2 peer-checked:bg-surface peer-checked:text-ink peer-checked:shadow-sm peer-focus-visible:ring-2 peer-focus-visible:ring-accent">
                  {k === "credito" ? "Crédito" : "Débito"}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        {kind === "credito" && (
          <>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-ink-2">Día de corte</span>
              <input name="cut_day" type="number" inputMode="numeric" min="1" max="31" defaultValue={card?.cut_day ?? ""} className="field" />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-ink-2">Día límite de pago</span>
              <input name="payment_day" type="number" inputMode="numeric" min="1" max="31" defaultValue={card?.payment_day ?? ""} className="field" />
            </label>
            <label className="col-span-2 flex flex-col gap-1 text-sm">
              <span className="text-ink-2">Límite de crédito</span>
              <input name="credit_limit" type="number" inputMode="numeric" min="0" defaultValue={card?.credit_limit ?? ""} placeholder="Opcional" className="field" />
            </label>
            <p className="col-span-2 -mt-1 text-xs text-ink-2">Los dos días vienen en tu estado de cuenta. Con ellos te digo cuánto pagar y cuándo.</p>
          </>
        )}

        <fieldset className="col-span-2">
          <legend className="mb-1.5 text-sm text-ink-2">Color</legend>
          <div className="flex flex-wrap gap-2">
            {CARD_COLORS.map((c) => (
              <label key={c.value} className="relative grid size-11 cursor-pointer place-items-center">
                <input
                  type="radio"
                  name="color"
                  value={c.value}
                  checked={color.toUpperCase() === c.value}
                  onChange={() => setColor(c.value)}
                  className="peer sr-only"
                />
                <span
                  className="block size-9 rounded-full ring-offset-2 ring-offset-paper peer-checked:ring-2 peer-checked:ring-ink peer-focus-visible:ring-2 peer-focus-visible:ring-accent"
                  style={{ background: c.value }}
                />
                <span className="sr-only">{c.label}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <button className="btn col-span-2 mt-1">{card ? "Guardar cambios" : "Agregar tarjeta"}</button>
      </form>

      {card && remove && (
        <form action={remove} className="border-t border-line pt-3">
          <input type="hidden" name="id" value={card.id} />
          {confirmDelete ? (
            <div className="space-y-2">
              <p className="text-sm text-ink-2">Tus gastos con esta tarjeta se conservan, pero sin tarjeta. Sus pagos registrados se borran.</p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setConfirmDelete(false)} className="btn-quiet">
                  Cancelar
                </button>
                <button className="btn !bg-danger">Sí, eliminar</button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)} className="flex min-h-11 w-full items-center justify-center gap-2 text-sm font-medium text-danger">
              <Trash2 size={16} aria-hidden />
              Eliminar tarjeta
            </button>
          )}
        </form>
      )}
    </div>
  );
}
