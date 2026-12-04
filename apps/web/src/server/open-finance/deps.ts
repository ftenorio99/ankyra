import { getDb } from "../../db/client";
import { readSessionUserId } from "../auth/session";
import { PluggyClient } from "./client";
import { readPluggyConfig } from "./config";
import type { OpenFinanceDeps } from "./handlers";

/** Dependências reais dos handlers de Open Finance: sessão, config e banco. */
export function openFinanceDeps(request: Request): OpenFinanceDeps {
  return {
    getUserId: () => readSessionUserId(request.headers),
    readConfig: () => readPluggyConfig(),
    createClient: (config) => new PluggyClient(config),
    db: getDb(),
  };
}
