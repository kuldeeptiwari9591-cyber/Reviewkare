"use strict";
// Read-only provider comparison; never activates access or issues a refund implicitly.
const { razorpay } = require("../src/server/providers");
const { openReadOnly } = require("./read-db");

async function main() {
  const { db, close } = await openReadOnly();
  try {
    const orders = await db
      .prepare(
        "SELECT id,status,amount,currency FROM orders ORDER BY expires DESC LIMIT 100",
      )
      .all();
    let mismatch = 0;
    for (const order of orders) {
      const actual = await razorpay("orders/" + encodeURIComponent(order.id));
      const matches =
        actual.amount === order.amount &&
        actual.currency === order.currency &&
        (order.status === "paid") === (actual.status === "paid");
      if (!matches) mismatch++;
      console.log(
        JSON.stringify({
          orderId: order.id,
          local: order.status,
          provider: actual.status,
          matches,
        }),
      );
    }
    if (mismatch) process.exitCode = 1;
  } finally {
    await close();
  }
}
main().catch(() => {
  console.error("Reconciliation failed. Check configuration/provider access.");
  process.exitCode = 1;
});
