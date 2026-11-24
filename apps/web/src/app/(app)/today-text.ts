import { addMonths, competenceFromDate } from "@ankyra/core";
import type { TodayView } from "../../server/contracts/today";
import {
  formatBRLShort,
  formatCivilDate,
  monthAbbreviation,
} from "../../lib/format";
import {
  PLAN_MESSAGES,
  competenceInFull,
  monthNameInFull,
} from "./plano/plan-text";

/** Frase de conclusão, apoio e ação da abertura "Este mês" (RN-25). */
export type CompletionText = {
  headline: string;
  support: string;
  action?: { label: string; href: string };
};

/** Modos com avisos de posições (RN-14, RN-23): sem bloqueio nem fechamento. */
const WARNING_KEYS = ["brazil-out", "brazil-in", "rebalance", "contribution"];

/** Texto de conclusão do mês, pela chave do núcleo (tabela de SPEC-48). */
export function completionText(view: TodayView): CompletionText {
  const completion = view.completion;
  const planAction = { label: "Ver o plano do mês", href: "/plano" };
  switch (completion.key) {
    case "month-closed":
      return {
        headline: "Mês concluído. Nada a fazer.",
        support: `O plano de ${competenceInFull(view.competence)} foi concluído.`,
        action: planAction,
      };
    case "blocked":
      if (completion.params.blocker === "no-positions") {
        return {
          headline: "Informe suas posições para começar.",
          support: "Sem posições, o plano do mês não é calculado.",
          action: { label: "Informar posições", href: "/carteira/posicoes" },
        };
      }
      if (completion.params.blocker === "stale-selic") {
        const coverage = `O plano volta quando a série da Selic cobrir ${competenceInFull(view.end)}.`;
        return {
          headline: "Juros desatualizados.",
          support:
            view.selicLastDate === null
              ? `${coverage} Ainda não há dados da Selic.`
              : `${coverage} Último dado: ${formatCivilDate(view.selicLastDate)}.`,
        };
      }
      return {
        headline: "Mês concluído. Nada a fazer.",
        support: `O plano de ${competenceInFull(view.competence)} foi concluído.`,
        action: planAction,
      };
    case "brazil-out":
      return {
        headline: "Levar o bloco Brasil para a Âncora.",
        support: "A Selic subiu. O valor do bloco Brasil vai para a Âncora.",
        action: planAction,
      };
    case "brazil-in":
      return {
        headline: "Recompor o bloco Brasil.",
        support: "O bloco Brasil volta à carteira com o peso-alvo.",
        action: planAction,
      };
    case "rebalance": {
      const count = completion.params.orderCount;
      const orders =
        count === 0
          ? "Nenhuma ordem."
          : count === 1
            ? "1 ordem."
            : `${count} ordens.`;
      return {
        headline: `Rebalancear a carteira. ${orders}`,
        support: "Mês de rebalanceamento: a carteira volta aos pesos-alvo.",
        action: planAction,
      };
    }
    case "contribution": {
      const cents = completion.params.contributionCents;
      return {
        headline:
          cents === 0
            ? "Nada a aplicar. Nenhuma venda."
            : `Aplicar ${formatBRLShort(cents)}. Nenhuma venda.`,
        support:
          "Mês de aporte: o aporte padrão vai para os blocos abaixo do alvo.",
        action: planAction,
      };
    }
  }
}

/** Avisos de posições da abertura, só nos modos que não são bloqueio nem fechamento. */
export function warningLines(
  view: TodayView,
): Array<{ text: string; link?: { label: string; href: string } }> {
  if (!WARNING_KEYS.includes(view.completion.key)) return [];
  return view.warnings.map((warning) =>
    warning === "stale-positions"
      ? {
          text: PLAN_MESSAGES.stalePositions,
          link: {
            label: PLAN_MESSAGES.stalePositionsLink,
            href: "/carteira/posicoes",
          },
        }
      : { text: PLAN_MESSAGES.pendingPositions },
  );
}

/** Frase e justificativa do sinal dos juros (RN-04, tabela de SPEC-48). */
export function signalText(
  signal: TodayView["signal"],
  end: string,
): { headline: string; reason: string } {
  if (signal.state === "unavailable") {
    return {
      headline: "Sinal indisponível.",
      reason: `A série da Selic ainda não cobre ${competenceInFull(end)}.`,
    };
  }
  if (signal.lastChange === null) {
    return {
      headline: "Brasil dentro.",
      reason: "Nenhuma mudança da Selic na série.",
    };
  }
  const changed = competenceInFull(competenceFromDate(signal.lastChange));
  if (signal.state === "outside") {
    const back = competenceInFull(
      addMonths(competenceFromDate(signal.lastChange), 4),
    );
    return {
      headline: "Brasil fora.",
      reason: `A Selic subiu em ${changed}. Sem nova mudança, o bloco volta no plano de ${back}.`,
    };
  }
  if ((signal.changePp ?? 0) < 0) {
    return {
      headline: "Brasil dentro.",
      reason: `A última mudança da Selic foi um corte, em ${changed}.`,
    };
  }
  return {
    headline: "Brasil dentro.",
    reason: `A última alta da Selic foi em ${changed}, há mais de dois meses.`,
  };
}

/** Texto dos blocos quando não há linhas: sem posições ou sem nenhuma com classe. */
export function blocksEmptyText(view: TodayView): string {
  return view.hasPositions
    ? "Nenhuma posição com classe. Mapeie as posições na carteira."
    : PLAN_MESSAGES.noPositions;
}

/** Datas do Copom: "8 e 9 de dez 2026", "31 de dez 2026 e 1 de jan 2027". */
export function copomText(meeting: {
  start: string;
  end: string;
  inProgress: boolean;
}): string {
  const s = parseCivil(meeting.start);
  const e = parseCivil(meeting.end);
  let dates: string;
  if (meeting.start === meeting.end) {
    dates = `${s.day} de ${monthAbbreviation(s.month)} ${s.year}`;
  } else if (s.year === e.year && s.month === e.month) {
    dates = `${s.day} e ${e.day} de ${monthAbbreviation(s.month)} ${s.year}`;
  } else if (s.year === e.year) {
    dates = `${s.day} de ${monthAbbreviation(s.month)} e ${e.day} de ${monthAbbreviation(e.month)} ${s.year}`;
  } else {
    dates = `${s.day} de ${monthAbbreviation(s.month)} ${s.year} e ${e.day} de ${monthAbbreviation(e.month)} ${e.year}`;
  }
  return meeting.inProgress ? `${dates} · em andamento` : dates;
}

/** Próximo rebalanceamento: "no fechamento de dezembro" (sem ano; o ano é o de `alvo`). */
export function rebalancingText(competence: string): string {
  return `no fechamento de ${monthNameInFull(Number(competence.slice(5, 7)))}`;
}

function parseCivil(date: string): {
  year: number;
  month: number;
  day: number;
} {
  return {
    year: Number(date.slice(0, 4)),
    month: Number(date.slice(5, 7)),
    day: Number(date.slice(8, 10)),
  };
}
