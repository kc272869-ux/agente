/** Lo que manda el atajo de iPhone viene como texto con formato: "$1,245.50", "MX$245.00", "245,50". */
export function cleanAmount(raw: unknown): number | null {
  if (typeof raw === "number") return raw > 0 && raw < 10_000_000 ? Math.round(raw * 100) / 100 : null;
  if (typeof raw !== "string") return null;
  let s = raw.replace(/[^\d.,]/g, "");
  // Coma decimal ("245,50") si no hay punto y quedan 2 dígitos al final.
  if (!s.includes(".") && /,\d{2}$/.test(s)) s = s.replace(",", ".");
  const n = Number(s.replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 && n < 10_000_000 ? Math.round(n * 100) / 100 : null;
}
