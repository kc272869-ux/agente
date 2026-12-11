import "server-only";
import { getCards, getCategories, getMerchantRule, insertExpenses } from "./db";
import { todayISO } from "./dates";
import { parseExpenses } from "./parser";

/** Texto libre → gastos guardados. Lo usan el bot y la captura rápida de la web. */
export async function ingestText(text: string, source: "telegram" | "web") {
  const [cats, cards] = await Promise.all([getCategories(), getCards()]);
  const { expenses: parsed, engine } = await parseExpenses(text, cats.map((c) => c.name), todayISO(), cards);
  if (parsed.length === 0) return { saved: [], cats, cards, engine };

  const creditCards = cards.filter((c) => c.kind === "credito");
  const debitCards = cards.filter((c) => c.kind === "debito");

  const items = await Promise.all(
    parsed.map(async (p) => {
      // Lo aprendido por comercio tiene prioridad sobre lo que adivinó el parser.
      const key = p.merchant || p.description;
      const learned = key ? await getMerchantRule(key) : null;
      const byName = cats.find((c) => c.name.toLowerCase() === p.category.toLowerCase())?.id ?? null;

      // Tarjeta: la mencionada; si no, la única de ese tipo.
      let card = cards.find((c) => c.name === p.card) ?? null;
      if (!card && p.payment_method === "credito" && creditCards.length === 1) card = creditCards[0];
      if (!card && p.payment_method === "debito" && debitCards.length === 1) card = debitCards[0];

      return {
        ...p,
        payment_method: card ? card.kind : p.payment_method,
        category_id: learned ?? byName,
        card_id: card?.id ?? null,
      };
    }),
  );
  const saved = await insertExpenses(items, text, source);
  return { saved, cats, cards, engine };
}
