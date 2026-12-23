import { addMonths } from "@ankyra/core";
import Link from "next/link";
import { Conclusion, ListRow, Section } from "../../../components";
import { formatCompetence } from "../../../lib/format";
import type { EvolutionView } from "../../../server/contracts/evolution";
import { evolutionWindowEnd } from "../../../server/evolution/evolution";
import {
  type SessionEvolution,
  loadSessionEvolution,
} from "../../../server/evolution/session-evolution";
import styles from "../screen.module.css";
import { WhyLink } from "../why-link";
import { BacktestResultsSection } from "./backtest-results-section";
import { WORST_MOMENTS } from "./backtest-results";
import { EvolutionChart } from "./evolution-chart";

export const metadata = { title: "Evolução · Ankyra" };

const oneDecimal = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
  signDisplay: "exceptZero",
});

// Sinal de menos tipográfico, como pede docs/produto/linguagem-e-avisos.md.
const signedPercent = (value: number) =>
  `${oneDecimal.format(value).replace("-", "−")}%`;

/** RN-18: o julgamento é o mês seguinte ao fim da janela. */
const judgementText = (window: EvolutionView["window"]) =>
  formatCompetence(addMonths(window?.end ?? evolutionWindowEnd(), 1));

function WindowOpening({ window }: { window: EvolutionView["window"] }) {
  if (window === null) {
    return <Conclusion lead="A janela começa em nov 2026." />;
  }
  const monthText = `Mês ${window.month} de ${window.of}`;
  return (
    <>
      <Conclusion
        lead={`${monthText}.`}
        rest={`Julgamento em ${judgementText(window)}.`}
      />
      <div
        className={styles.progress}
        role="img"
        aria-label={`${monthText} da janela`}
      >
        <div
          className={styles.progressFill}
          style={{ width: `${(window.month / window.of) * 100}%` }}
        />
      </div>
    </>
  );
}

function ChartArea({ evolution }: { evolution: SessionEvolution }) {
  if (evolution.status === "incomplete") {
    return (
      <p className={styles.plain}>
        Faltam retornos de um mês. O gráfico volta depois da próxima atualização
        dos dados.
      </p>
    );
  }
  const { window, through, points } = evolution.view;
  // Antes da janela não há gráfico; o ponto-base sozinho não forma linha.
  if (window === null) return null;
  if (through === null) {
    return (
      <p className={styles.plain}>
        Faltam retornos mensais da janela. O gráfico volta depois da próxima
        atualização dos dados.
      </p>
    );
  }
  return <EvolutionChart points={points} />;
}

/**
 * Evolução (`/evolucao`), aberta a partir de Hoje: janela, séries em base 100,
 * testes históricos e o combinado da v1. Só lê (RN-20).
 */
export default async function EvolutionPage() {
  const evolution = await loadSessionEvolution();
  const window =
    evolution.status === "ready" ? evolution.view.window : evolution.window;
  return (
    <>
      <Link href="/" className={styles.back}>
        <span aria-hidden="true">←&nbsp;</span>Hoje
      </Link>
      <section className={styles.opening}>
        <p className={styles.label}>Evolução</p>
        <WindowOpening window={window} />
        <ChartArea evolution={evolution} />
      </section>

      <BacktestResultsSection />

      <Section label="Nos piores momentos do teste">
        <ListRow label="Pior mês" value={signedPercent(WORST_MOMENTS.month)} />
        <ListRow
          label="Pior janela de 12 meses"
          value={signedPercent(WORST_MOMENTS.twelveMonths)}
        />
      </Section>

      <Section label="Combinado da v1">
        <ListRow label="Régua" value="LCI/LCA líquida (92% do CDI) e CDI" />
        <ListRow label="Janela" value="36 meses, de nov/2026 a out/2029" />
        <ListRow label="Julgamento" value={judgementText(window)} />
        <p className={styles.plain}>
          Até o julgamento, o acompanhamento é informativo. Resultado de poucos
          meses não muda a v1.
        </p>
        <p className={styles.plain}>
          Sinais de que a hipótese falhou, para abrir uma v2:
        </p>
        <ul className={styles.numbered}>
          <li>
            A carteira fica abaixo da LCI/LCA líquida na janela de 36 meses.
          </li>
          <li>
            Em estresse local, o bloco Mundo deixa de compensar o bloco Brasil.
          </li>
        </ul>
        <p className={styles.plain}>
          Não mexer nas regras durante a janela. Mudança de regra é uma nova
          versão.
        </p>
      </Section>

      <WhyLink screen="evolution" />
    </>
  );
}
