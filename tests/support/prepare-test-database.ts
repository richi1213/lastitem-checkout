import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";

// Creates the test database if it is missing and applies the migrations.
export default async function prepareTestDatabase() {
  const connectionString = process.env.TEST_DATABASE_URL;
  if (!connectionString) {
    throw new Error("TEST_DATABASE_URL is not set. Copy .env.example to .env.");
  }

  const name = new URL(connectionString).pathname.slice(1);
  if (!/^[a-z0-9_]+_test$/.test(name)) {
    throw new Error(`Refusing to use "${name}": the name must end in _test.`);
  }

  const adminUrl = new URL(connectionString);
  adminUrl.pathname = "/postgres";
  const admin = new Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  try {
    const existing = await admin.query(
      "select 1 from pg_database where datname = $1",
      [name],
    );
    if (existing.rowCount === 0) await admin.query(`create database "${name}"`);
  } finally {
    await admin.end();
  }

  const client = new Client({ connectionString });
  await client.connect();
  try {
    // A browser run killed during the error state test leaves the table renamed.
    await client.query(
      "alter table if exists products_hidden rename to products",
    );
    // The same for the unexpected failure tests of orders.
    await client.query(
      "alter table if exists order_items drop constraint if exists order_items_refused",
    );
    // And for the error state test of the confirmation page.
    await client.query("alter table if exists orders_hidden rename to orders");
    await migrate(drizzle(client), { migrationsFolder: "drizzle" });
  } finally {
    await client.end();
  }
}
