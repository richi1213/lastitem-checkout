import type { Database } from "./client.ts";
// Node.js runs this file directly, so it needs the extension and no "@/" alias.
import { products } from "./schema.ts";

const seedData: (typeof products.$inferInsert)[] = [
  {
    id: 1,
    name: "Clay ketsi",
    description: "Shallow pan for baking mchadi and mushrooms.",
    price: 1999,
    stock: 24,
  },
  {
    id: 2,
    name: "Drinking horn",
    description: "Polished horn on a brass chain, holds 300 ml.",
    price: 14500,
    stock: 1,
  },
  {
    id: 3,
    name: "Felt slippers",
    description: "Thick sheep's wool felt from Tusheti.",
    price: 4550,
    stock: 3,
  },
  {
    id: 4,
    name: "Walnut board",
    description: "Serving board cut from a single plank.",
    price: 6400,
    stock: 0,
  },
  {
    id: 5,
    name: "Blue tablecloth",
    description: "Cotton printed with fish and deer, 150 by 220 cm.",
    price: 8900,
    stock: 8,
  },
  {
    id: 6,
    name: "Wine jug",
    description: "Glazed clay, pours one litre.",
    price: 3800,
    stock: 15,
  },
  {
    id: 7,
    name: "Kilim rug",
    description: "Flat-woven by hand, 120 by 180 cm.",
    price: 125000,
    stock: 5,
  },
  {
    id: 8,
    name: "Beeswax candles",
    description: "Pack of ten, each burns for about an hour.",
    price: 950,
    stock: 40,
  },
];

// Existing products are left alone, so running it again does not reset stock.
export async function seedProducts(db: Database): Promise<void> {
  await db.insert(products).values(seedData).onConflictDoNothing();
}
