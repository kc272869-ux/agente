"use client";

import { CreditCard, LayoutGrid, ReceiptText, Shapes } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/", label: "Resumen", icon: LayoutGrid },
  { href: "/gastos", label: "Gastos", icon: ReceiptText },
  { href: "/tarjetas", label: "Tarjetas", icon: CreditCard },
  { href: "/categorias", label: "Categorías", icon: Shapes },
];

/** Barra inferior en el celular; barra superior en pantallas grandes. */
export function Nav() {
  const path = usePathname();
  if (path === "/login") return null;
  return (
    <nav
      aria-label="Secciones"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:sticky md:top-0 md:bottom-auto md:border-t-0 md:border-b md:pb-0"
    >
      <ul className="mx-auto grid max-w-xl grid-cols-4 md:flex md:max-w-3xl md:gap-1 md:px-4">
        {TABS.map(({ href, label, icon: Icon }) => {
          // Ingresos se abre desde Resumen y Suscripciones desde Categorías: cuentan como parte de esas pestañas.
          const active =
            href === "/"
              ? path === "/" || path.startsWith("/ingresos")
              : path.startsWith(href) || (href === "/categorias" && path.startsWith("/suscripciones"));
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium md:flex-row md:gap-2 md:px-3 md:py-3 md:text-sm ${
                  active ? "text-accent" : "text-ink-2"
                }`}
              >
                <Icon size={22} strokeWidth={active ? 2.25 : 1.75} aria-hidden />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
