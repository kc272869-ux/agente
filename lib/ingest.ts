import "server-only";
import { getCategories, getMerchantRule, insertExpenses } from "./db";
import { todayISO } from "./dates";
import { parseExpenses } from "./parser";

/** Texto libre → gastos guardados. Lo usan el bot y la captura rápida de la web. */
export async function ingestText(text: string, source: "telegram" | "web") {
  const cats = await getCategories();
  const { expenses: parsed, engine } = await parseExpenses(text, cats.map((c) => c.name), todayISO());
  if (parsed.length === 0) return { saved: [], cats, engine };

  // Lo aprendido por comercio tiene prioridad sobre lo que adivinó el parser.
  const items = await Promise.all(
    parsed.map(async (p) => {
      const key = p.merchant || p.description;
      const learned = key ? await getMerchantRule(key) : null;
      const byName = cats.find((c) => c.name.toLowerCase() === p.category.toLowerCase())?.id ?? null;
      return { ...p, category_id: learned ?? byName };
    }),
  );
  const saved = await insertExpenses(items, text, source);
  return { saved, cats, engine };
}
