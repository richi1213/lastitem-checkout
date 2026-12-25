// Whole numbers only: the remainder is taken off before dividing, so the
// division is exact.
export function formatPrice(tetri: number): string {
  const remainder = tetri % 100;
  const lari = (tetri - remainder) / 100;
  return `₾${lari.toLocaleString("en-US")}.${String(remainder).padStart(2, "0")}`;
}
