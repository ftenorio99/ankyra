import type { CivilDate, CopomCalendar } from "@ankyra/core";
import {
  type FocusOutlook,
  type FocusSelicRow,
  parseMeeting,
  pickFocusOutlook,
} from "@ankyra/market-data";

/**
 * Último dia da reunião `R<n>/<ano>` do Focus: a n-ésima reunião daquele ano no
 * calendário do Copom, que lista cada ano inteiro. `null` quando o calendário
 * não tem essa reunião.
 */
function meetingEnd(
  meeting: string,
  calendar: CopomCalendar,
): CivilDate | null {
  const { number, year } = parseMeeting(meeting);
  const ofYear = calendar.meetings.filter((item) =>
    item.start.startsWith(`${year}-`),
  );
  return ofYear[number - 1]?.end ?? null;
}

/**
 * Próxima reunião e oitava à frente de uma pesquisa do Focus, para a tela
 * Sinais. A pesquisa é semanal e pode ainda trazer uma reunião que já terminou:
 * as encerradas antes de `today` saem da contagem, e no último dia a reunião
 * ainda é a próxima (a mesma fronteira de RN-06). Reunião que o calendário não
 * tem continua na lista. Sem reunião por vir: `null`. Só informativo (RN-20).
 */
export function upcomingFocusOutlook(
  rows: readonly FocusSelicRow[],
  calendar: CopomCalendar,
  today: CivilDate,
): FocusOutlook | null {
  return pickFocusOutlook(
    rows.filter((row) => {
      const end = meetingEnd(row.meeting, calendar);
      return end === null || end >= today;
    }),
  );
}
