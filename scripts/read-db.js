"use strict";
const path = require("node:path");

async function openReadOnly() {
  if (process.env.DATABASE_URL) {
    const { createPool, postgresStorage } = require("../src/server/postgres");
    const pool = createPool(process.env.DATABASE_URL, { max: 1 });
    const storage = postgresStorage(pool);
    return { db: storage.db, dialect: storage.dialect, close: () => storage.close() };
  }
  if (!process.env.DATA_DIR)
    throw new Error("Set DATABASE_URL or DATA_DIR.");
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(
    path.join(process.env.DATA_DIR, "reviewkare.sqlite"),
    { readOnly: true },
  );
  return { db, dialect: "sqlite", close: async () => db.close() };
}

module.exports = { openReadOnly };
