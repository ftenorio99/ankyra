import { sql } from "drizzle-orm";
import { getDb } from "../src/db/client";

/** Esvazia as tabelas entre os casos de teste. */
export async function resetDb() {
  await getDb().execute(
    sql`TRUNCATE TABLE "rate_limit", "preferences", "verification", "account", "session", "user" CASCADE`,
  );
}
