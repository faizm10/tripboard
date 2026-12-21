import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "@/lib/db/schema";
import { databaseUrl } from "@/lib/env";

let database: ReturnType<typeof drizzle<typeof schema>> | null = null;

export function getDatabase() {
  const connectionString = databaseUrl();
  if (!connectionString) return null;
  if (!database) {
    // Supabase's transaction pooler (port 6543) doesn't support prepared statements.
    const client = postgres(connectionString, { prepare: false, max: 5, idle_timeout: 20 });
    database = drizzle(client, { schema });
  }
  return database;
}
