"use client";

import { useState } from "react";
import {
  ActionLink,
  AllocationBar,
  BigNumber,
  Conclusion,
  ExpandableBlock,
  Header,
  ListRow,
  Navigation,
  PrimaryButton,
  SecondaryButton,
  Section,
  Selector,
  ThemeControl,
  ValueField,
} from "../../components";
import type { Theme } from "../../lib/theme";

const navigation = [
  { href: "/", label: "Hoje" },
  { href: "/carteira", label: "Carteira" },
  { href: "/plano", label: "Plano" },
  { href: "/sinais", label: "Sinais" },
  { href: "/aprender", label: "Aprender" },
];

/** Vitrine dos componentes-base, só em desenvolvimento. Os valores são de exemplo. */
export function Showcase({ theme }: { theme?: Theme }) {
  const [mode, setMode] = useState("aporte");
  const [amount, setAmount] = useState("5.000,00");
  return (
    <main style={{ maxWidth: 560, margin: "0 auto", padding: "0 24px" }}>
      <Header appName="Ankyra" period="nov 2026" />
      <Section label="Controle de tema">
        <ThemeControl initial={theme} />
      </Section>
      <Conclusion
        lead="Mês de aporte."
        rest="Compre o que está abaixo do alvo."
      />
      <Section label="Número principal">
        <BigNumber
          value="R$ 152.340,00"
          caption="patrimônio em 31 de outubro"
        />
      </Section>
      <Section label="Barras de alocação">
        <AllocationBar label="Âncora" current={38.5} target={40} />
        <AllocationBar label="Mundo" current={22} target={20} />
      </Section>
      <Section label="Lista">
        <ListRow label="IMA-B 5" value="R$ 30.120,00" />
        <ListRow label="Ibovespa" value="R$ 15.050,00" />
      </Section>
      <Section label="Bloco expansível">
        <ExpandableBlock title="Por que aporte?" summary="regra do calendário">
          <p>
            Fora de março, junho, setembro e dezembro, o dinheiro novo vai para
            o que está abaixo do alvo.
          </p>
        </ExpandableBlock>
      </Section>
      <Section label="Seletor">
        <Selector
          legend="Modo"
          name="mode"
          value={mode}
          onChange={setMode}
          options={[
            { value: "aporte", label: "Aporte" },
            { value: "integral", label: "Integral" },
          ]}
        />
      </Section>
      <Section label="Campo de valor">
        <ValueField
          label="Quanto vai aportar"
          prefix="R$"
          value={amount}
          onChange={setAmount}
        />
      </Section>
      <Section label="Ações">
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <PrimaryButton>Concluir o mês</PrimaryButton>
          <SecondaryButton>Simular</SecondaryButton>
        </div>
        <ActionLink href="#">Informe suas posições</ActionLink>
      </Section>
      <Navigation items={navigation} activeHref="/" />
    </main>
  );
}
