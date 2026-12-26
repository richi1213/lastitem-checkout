// Sends simultaneous orders to the running container, then checks the database.
// It resets stock and deletes orders, so it only talks to its own Compose
// project. That project needs port 5432 too, so stop the development database.
// In a POSIX shell, such as Git Bash on Windows:
//
//   docker compose stop db
//   APP_PORT=3300 docker compose -p lastitem-stress up --build -d --wait app
//   node scripts/stress.mjs
//   docker compose -p lastitem-stress down --volumes --rmi local
//   docker compose start db
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

const ROUNDS = 3;

function compose(...args) {
  return execFileSync("docker", ["compose", "-p", "lastitem-stress", ...args], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  }).trim();
}

function query(sql) {
  const psql = ["psql", "-U", "shop", "-d", "shop", "-qtAc"];
  return JSON.parse(compose("exec", "-T", "db", ...psql, sql) || "null");
}

const url = `http://${compose("port", "app", "3000")}/api/orders`;
const prices = query("select json_object_agg(id, price) from products");

function order(lines) {
  const expectedTotal = lines.reduce(
    (sum, line) => sum + prices[line.productId] * line.quantity,
    0,
  );
  return { idempotencyKey: randomUUID(), expectedTotal, lines };
}

async function send(body) {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const { error, orderId } = await response.json();
    return { result: `${response.status} ${error ?? "order"}`, orderId };
  } catch {
    return { result: "no response" };
  }
}

// `expected` lists the only answers that are right. Without it, the load is
// above the limit: orders may fail, and are then sent again with the same key.
async function run(name, stock, orders, expected) {
  for (let round = 1; round <= ROUNDS; round++) {
    query(
      `delete from order_items; delete from orders;
       update products set stock = ${stock}`,
    );

    const bodies = orders();
    const start = performance.now();
    const answers = await Promise.all(bodies.map(send));
    const ms = Math.round(performance.now() - start);

    const counts = countResults(answers);
    let ok = expected
      ? isDeepStrictEqual(counts, expected)
      : hasOnly(counts, ["201 order", "500 internal_error"]);
    let report = `${JSON.stringify(counts)}, ${ms} ms`;

    const failed = bodies.filter((_, index) => !answers[index].orderId);
    const sent = [...bodies];
    if (!expected && failed.length > 0) {
      sent.push(...failed);
      const again = [];
      while (failed.length > 0) {
        again.push(...(await Promise.all(failed.splice(0, 50).map(send))));
      }
      answers.push(...again);
      const countsAgain = countResults(again);
      ok &&= hasOnly(countsAgain, ["201 order", "200 order"]);
      report += `, sent again: ${JSON.stringify(countsAgain)}`;
    }

    ok &&= isConsistent(stock, sent, answers);
    console.log(`${ok ? "ok  " : "FAIL"} ${name}: ${report}`);
    if (!ok) process.exitCode = 1;
  }
}

function hasOnly(counts, allowed) {
  return Object.keys(counts).every((result) => allowed.includes(result));
}

function countResults(answers) {
  const counts = {};
  for (const { result } of answers) counts[result] = (counts[result] ?? 0) + 1;
  return counts;
}

// The database holds exactly the orders that buyers were told about, each with
// the lines and prices that were sent, and the stock is lower by what they hold.
function isConsistent(stock, bodies, answers) {
  const db = query(`select json_build_object(
    'orders', (select count(*) from orders),
    'items', (select coalesce(json_object_agg(order_id, lines), '{}') from (
      select order_id, json_agg(json_build_array(product_id, quantity, unit_price)
        order by product_id) as lines
      from order_items group by order_id) as grouped),
    'stock', (select json_object_agg(id, stock) from products))`);

  const told = {};
  const left = Object.fromEntries(Object.keys(prices).map((id) => [id, stock]));
  answers.forEach(({ orderId }, index) => {
    if (!orderId || told[orderId]) return;
    const lines = bodies[index].lines.toSorted(
      (a, b) => a.productId - b.productId,
    );
    told[orderId] = lines.map(({ productId, quantity }) => {
      left[productId] -= quantity;
      return [productId, quantity, prices[productId]];
    });
  });
  return (
    db.orders === Object.keys(told).length &&
    isDeepStrictEqual(db.items, told) &&
    isDeepStrictEqual(db.stock, left)
  );
}

// Orders of the same five products, every second one in reverse line order.
function mixedOrders(count) {
  return Array.from({ length: count }, (_, index) => {
    const lines = [1, 5, 6, 7, 8].map((productId) => ({
      productId,
      quantity: 1 + ((index + productId) % 3),
    }));
    return order(index % 2 ? lines.reverse() : lines);
  });
}

await run(
  "50 buyers, stock 10",
  10,
  () =>
    Array.from({ length: 50 }, () => order([{ productId: 1, quantity: 1 }])),
  { "201 order": 10, "409 items_unavailable": 40 },
);
await run(
  "Same key 50 times, stock 1",
  1,
  () => Array(50).fill(order([{ productId: 1, quantity: 1 }])),
  { "201 order": 1, "200 order": 49 },
);
await run("200 mixed orders", 10_000, () => mixedOrders(200), {
  "201 order": 200,
});
await run("3000 mixed orders", 10_000, () => mixedOrders(3000));
