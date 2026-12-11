"use client";

import { useActionState } from "react";
import { loginAction } from "./actions";

export default function LoginPage() {
  const [error, action, pending] = useActionState(loginAction, null);
  return (
    <div className="mx-auto mt-[18vh] max-w-sm">
      <form action={action} className="flex flex-col gap-4">
        <h1 className="text-2xl font-semibold">Mis gastos</h1>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm text-ink-2">Contraseña</span>
          <input name="password" type="password" className="field" autoComplete="current-password" autoFocus required />
        </label>
        {error && (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        )}
        <button className="btn" disabled={pending}>
          {pending ? "Entrando…" : "Entrar"}
        </button>
      </form>
    </div>
  );
}
