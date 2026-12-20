import { Pool } from "pg";
import { env } from "./env.js";

export const pool = new Pool({
  host: env.DB_HOST,
  port: env.DB_PORT,
  database: env.DB_NAME,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  max: env.DB_POOL_MAX,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  ...(env.dbSsl ? { ssl: { rejectUnauthorized: true } } : {}),
});

pool.on("error", (error) => {
  console.error("Unexpected PostgreSQL pool error:", error.message);
});

export const testDatabaseConnection = async (): Promise<void> => {
  await pool.query("SELECT 1");
  console.info("PostgreSQL connection established.");
};
