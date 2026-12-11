import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { isLoggedIn } from "@/lib/auth";
import { logoutAction } from "./login/actions";
import "./globals.css";

export const metadata: Metadata = {
  title: "Mis gastos",
  description: "Resumen de gastos personales",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

async function Nav() {
  if (!(await isLoggedIn())) return null;
  return (
    <header className="sticky top-0 z-10 border-b border-line bg-surface/90 backdrop-blur">
      <nav className="mx-auto flex max-w-5xl items-center gap-4 px-4 py-3 text-sm">
        <span className="font-bold">💸 Mis gastos</span>
        <Link href="/" className="text-ink-2 hover:text-ink">Resumen</Link>
        <Link href="/gastos" className="text-ink-2 hover:text-ink">Gastos</Link>
        <Link href="/categorias" className="text-ink-2 hover:text-ink">Categorías</Link>
        <form action={logoutAction} className="ml-auto">
          <button className="text-ink-2 hover:text-ink">Salir</button>
        </form>
      </nav>
    </header>
  );
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className="h-full antialiased">
      <body className="min-h-full">
        <Suspense fallback={null}>
          <Nav />
        </Suspense>
        <main className="mx-auto max-w-5xl px-4 py-6">{children}</main>
      </body>
    </html>
  );
}
