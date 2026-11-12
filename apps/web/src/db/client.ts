import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { readEnv } from "../server/env";
import * as schema from "./schema";

export type Database = NodePgDatabase<typeof schema>;

const globalForDb = globalThis as unknown as { __ancoraPool?: Pool };

/** Pool único por processo (sobrevive ao recarregamento do `next dev`). */
export function getPool(): Pool {
  globalForDb.__ancoraPool ??= new Pool({
    connectionString: readEnv().DATABASE_URL,
    max: 10,
  });
  return globalForDb.__ancoraPool;
}

let cached: Database | undefined;

export function getDb(): Database {
  cached ??= drizzle({ client: getPool(), schema });
  return cached;
}
