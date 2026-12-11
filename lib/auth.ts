import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

/**
 * Autenticación de un solo usuario: una contraseña en APP_PASSWORD.
 * La cookie guarda un HMAC firmado con AUTH_SECRET (no la contraseña).
 */
const COOKIE = "gastos_session";

function token(): string {
  const secret = process.env.AUTH_SECRET;
  const password = process.env.APP_PASSWORD;
  if (!secret || !password) throw new Error("Faltan AUTH_SECRET o APP_PASSWORD");
  return createHmac("sha256", secret).update(`v1:${password}`).digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export async function isLoggedIn(): Promise<boolean> {
  const value = (await cookies()).get(COOKIE)?.value;
  return !!value && safeEqual(value, token());
}

/** Llamar al inicio de cada página y server action protegida. */
export async function requireAuth() {
  if (!(await isLoggedIn())) redirect("/login");
  await io(); // las páginas leen la fecha actual: renderizar por request
}

export async function login(password: string): Promise<boolean> {
  const expected = process.env.APP_PASSWORD ?? "";
  if (!expected || !safeEqual(password, expected)) return false;
  (await cookies()).set(COOKIE, token(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 90,
  });
  return true;
}

export async function logout() {
  (await cookies()).delete(COOKIE);
}
