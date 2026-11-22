import { connection } from "next/server";
import { getDb } from "../../../db/client";
import { readFreshness } from "../../../server/market-data/freshness";
import { handleHealth } from "./handler";

/** Rota de saúde (`/api/saude`): dinâmica, lê o frescor das fontes a cada requisição. */
export async function GET(): Promise<Response> {
  await connection();
  return handleHealth({ read: () => readFreshness(getDb()) });
}
