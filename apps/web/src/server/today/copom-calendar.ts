import { type CopomCalendar, loadCopomCalendar } from "@ankyra/core";
import copomJson from "../../../../../config/copom.json";

/** Calendário do Copom de `config/copom.json`, validado uma vez no carregamento. */
export const copomCalendar: CopomCalendar = loadCopomCalendar(copomJson);
