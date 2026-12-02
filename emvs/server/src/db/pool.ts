import mysql from "mysql2/promise";
import { env } from "../env.js";

export const pool = mysql.createPool({
  host: env.databaseHost,
  port: env.databasePort,
  database: env.databaseName,
  user: env.databaseUser,
  password: env.databasePassword,
  waitForConnections: true,
  connectionLimit: 10,
  timezone: "Z",
});

pool.on("connection", (connection) => {
  connection.query("SET time_zone = '+00:00'");
});

// 操作台的「載入首頁材料」會清空選票與操作記錄，但應用帳戶已經沒有這些表的
// 修改與刪除權限（NFR-02），所以維護動作另外用資料庫管理員連一次。
export const maintenancePool = mysql.createPool({
  host: env.databaseHost,
  port: env.databasePort,
  database: env.databaseName,
  user: "root",
  password: process.env.MYSQL_ROOT_PASSWORD ?? "",
  waitForConnections: true,
  connectionLimit: 2,
  timezone: "Z",
});

maintenancePool.on("connection", (connection) => {
  connection.query("SET time_zone = '+00:00'");
});

export async function closePool(): Promise<void> {
  await pool.end();
  await maintenancePool.end();
}
