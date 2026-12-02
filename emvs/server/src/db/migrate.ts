import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { pool } from "./pool.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const sqlDirectory = path.resolve(here, "../../sql");

type MigrationRow = RowDataPacket & { filename: string };

function statementsOf(sql: string): string[] {
  return sql
    .split(/;\s*(?:\r?\n|$)/)
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0);
}

async function applyFile(connection: PoolConnection, filename: string, sql: string): Promise<void> {
  await connection.beginTransaction();
  try {
    for (const statement of statementsOf(sql)) {
      await connection.query(statement);
    }
    await connection.query("INSERT INTO schema_migrations (filename) VALUES (?)", [filename]);
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  }
}

export async function migrate(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename VARCHAR(255) NOT NULL,
      applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (filename)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  let filenames: string[] = [];
  try {
    filenames = (await readdir(sqlDirectory)).filter((name) => name.endsWith(".sql")).sort();
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      return;
    }
    throw error;
  }

  for (const filename of filenames) {
    const [rows] = await pool.query<MigrationRow[]>(
      "SELECT filename FROM schema_migrations WHERE filename = ?",
      [filename],
    );
    if (rows.length > 0) {
      continue;
    }
    const sql = await readFile(path.join(sqlDirectory, filename), "utf8");
    const connection = await pool.getConnection();
    try {
      await applyFile(connection, filename, sql);
    } finally {
      connection.release();
    }
  }
}
