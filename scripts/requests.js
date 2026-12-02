"use strict";
const { openReadOnly } = require("./read-db");

async function main() {
  const { db, close } = await openReadOnly();
  try {
    if (process.argv.includes("--details")) {
      // Operator-only command. Do not send this output to public/shared logs.
      console.log(
        JSON.stringify(
          await db
            .prepare(
              "SELECT id,kind,tenant_id,document,created FROM requests ORDER BY created DESC LIMIT 100",
            )
            .all(),
          null,
          2,
        ),
      );
    } else
      console.log(
        JSON.stringify(
          await db
            .prepare("SELECT kind,count(*) AS count FROM requests GROUP BY kind")
            .all(),
        ),
      );
  } finally {
    await close();
  }
}
main().catch(() => {
  console.error("Request summary failed. Check DATABASE_URL or SQLITE_DIR.");
  process.exitCode = 1;
});
