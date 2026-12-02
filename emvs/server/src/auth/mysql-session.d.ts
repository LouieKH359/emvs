declare module "express-mysql-session" {
  import type { Store } from "express-session";

  type StoreConstructor = new (options: {
    host: string;
    port: number;
    user: string;
    password: string;
    database: string;
  }) => Store;

  export default function MySQLStoreFactory(session: unknown): StoreConstructor;
}
