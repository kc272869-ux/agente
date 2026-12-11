/** 2..48 meses, 0 = "a meses" sin número, null = no es a meses. */
export function validMsi(n: number | null | undefined): number | null {
  if (n == null) return null;
  if (n === 0) return 0;
  return Number.isInteger(n) && n >= 2 && n <= 48 ? n : null;
}
