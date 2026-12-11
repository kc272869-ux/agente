"use client";

import { useActionState } from "react";
import { loginAction } from "./actions";

export default function LoginPage() {
  const [error, action, pending] = useActionState(loginAction, null);
  return (
    <div className="mx-auto mt-24 max-w-sm">
      <form action={action} className="card flex flex-col gap-3 p-6">
        <h1 className="text-xl font-bold">💸 Mis gastos</h1>
        <label className="text-sm text-ink-2" htmlFor="password">Contraseña</label>
        <input id="password" name="password" type="password" className="input" autoFocus required />
        {error && <p className="text-sm text-critical" role="alert">{error}</p>}
        <button className="btn" disabled={pending}>{pending ? "Entrando…" : "Entrar"}</button>
      </form>
    </div>
  );
}
