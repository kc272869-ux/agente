import { CircleCheck, Nfc } from "lucide-react";
import { formatMoney } from "@/lib/dates";

export type CardTag = { text: string; tone: "alert" | "ok" | "plain" };

/**
 * El frente de la tarjeta, como un plástico real. Los primeros 64px (nombre y etiqueta)
 * son lo que se alcanza a ver cuando las tarjetas están apiladas.
 */
export function CardFace({
  name,
  bank,
  last4,
  kind,
  color,
  tag,
  debt,
  utilization,
}: {
  name: string;
  bank: string | null;
  last4: string | null;
  kind: "credito" | "debito";
  color: string;
  tag?: CardTag | null;
  /** Deuda aproximada (solo crédito). */
  debt?: number | null;
  utilization?: number | null;
}) {
  return (
    <div
      className="relative aspect-[1.586] w-full overflow-hidden rounded-[18px] text-left text-white shadow-[0_10px_24px_-14px_rgba(0,0,0,0.6)] ring-1 ring-inset ring-white/15"
      style={{
        background: `radial-gradient(120% 90% at 100% 0%, color-mix(in oklab, ${color} 65%, white) 0%, transparent 55%), linear-gradient(150deg, ${color}, color-mix(in oklab, ${color} 55%, black))`,
      }}
    >
      {/* Brillo diagonal del plástico */}
      <div aria-hidden className="pointer-events-none absolute -left-1/4 top-0 h-full w-1/2 -skew-x-12 bg-white/[0.07]" />

      <div className="relative flex h-16 items-center justify-between gap-3 px-5">
        <div className="min-w-0">
          <p className="truncate text-[17px] font-semibold leading-tight">{name || "Nueva tarjeta"}</p>
          {bank && <p className="truncate text-xs opacity-75">{bank}</p>}
        </div>
        {tag && (
          <span
            className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
              tag.tone === "alert" ? "bg-white text-neutral-900" : "bg-white/15"
            }`}
          >
            {tag.tone === "ok" && <CircleCheck size={13} aria-hidden />}
            {tag.text}
          </span>
        )}
      </div>

      <div aria-hidden className="absolute left-5 top-[44%] flex items-center gap-3">
        <Chip />
        <Nfc size={22} className="opacity-70" />
      </div>

      <div className="absolute inset-x-5 bottom-4 flex items-end justify-between gap-3">
        <div>
          <p className="text-[10px] font-medium uppercase tracking-[0.14em] opacity-70">
            {kind === "credito" ? "Crédito" : "Débito"}
          </p>
          <p className="font-mono text-[15px] tracking-[0.18em] opacity-95">•••• {last4 || "····"}</p>
        </div>
        {kind === "credito" && debt != null && (
          <div className="text-right">
            <p className="text-[10px] font-medium uppercase tracking-[0.14em] opacity-70">Deuda</p>
            <p className="tabular text-lg font-semibold leading-tight">{formatMoney(debt)}</p>
            {utilization != null && (
              <p className="tabular text-[11px] opacity-75">{Math.round(utilization * 100)}% de tu línea</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Chip() {
  return (
    <svg width="38" height="28" viewBox="0 0 38 28" className="drop-shadow-sm">
      <defs>
        <linearGradient id="chip" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#efe0a8" />
          <stop offset="1" stopColor="#b8984a" />
        </linearGradient>
      </defs>
      <rect x="0.5" y="0.5" width="37" height="27" rx="5" fill="url(#chip)" stroke="rgba(0,0,0,0.15)" />
      <path
        d="M0.5 9.5h11M0.5 18.5h11M26.5 9.5h11M26.5 18.5h11M11.5 0.5v27M26.5 0.5v27M11.5 14h15"
        stroke="rgba(80,60,20,0.35)"
        fill="none"
      />
    </svg>
  );
}
