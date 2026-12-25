const LOW_STOCK = 5;

export function stockText(stock: number): string | null {
  if (stock === 0) return "Out of stock";
  if (stock <= LOW_STOCK) return `Only ${stock} left`;
  return null;
}
