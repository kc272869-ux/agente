"use server";

import { redirect } from "next/navigation";
import { login, logout } from "@/lib/auth";

export async function loginAction(_prev: string | null, formData: FormData): Promise<string | null> {
  const ok = await login(String(formData.get("password") ?? ""));
  if (!ok) return "Contraseña incorrecta";
  redirect("/");
}

export async function logoutAction() {
  await logout();
  redirect("/login");
}
