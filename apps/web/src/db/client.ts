import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { readEnv } from "../server/env";
import * as schema from "./schema";

export type Database = NodePgDatabase<typeof schema>;

const globalForDb = globalThis as unknown as { __ankyraPool?: Pool };

/** Pool único por processo (sobrevive ao recarregamento do `next dev`). */
export function getPool(): Pool {
  globalForDb.__ankyraPool ??= new Pool({
    connectionString: readEnv().DATABASE_URL,
    max: 10,
  });
  return globalForDb.__ankyraPool;
}

let cached: Database | undefined;

export function getDb(): Database {
  cached ??= drizzle({ client: getPool(), schema });
  return cached;
}
