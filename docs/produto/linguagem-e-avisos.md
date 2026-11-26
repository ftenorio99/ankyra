# Linguagem e avisos

## Linguagem própria

Todo texto do produto (interface, lições, documentação, mensagens de commit) usa vocabulário próprio da Carteira Âncora.

- Não citar, nomear nem reproduzir cursos, apostilas, planilhas ou materiais de terceiros.
- Conceitos de mercado de uso geral (CDI, Selic, IMA-B, rebalanceamento, volatilidade, contribuição de risco) podem ser usados normalmente.
- O nome do método é **Carteira Âncora**. Os blocos são **Âncora**, **Inflação**, **Brasil** e **Mundo**. A regra tática é o **sinal dos juros** (na documentação técnica, "regra do ciclo da Selic").
- O repositório do sistema anterior é citado só em `docs/arquitetura/reaproveitamento.md`, como referência técnica interna.

## Tom

- Frases curtas, voz ativa, português do Brasil.
- Conclusão antes da explicação: "Nada a fazer. O bloco Brasil fica."
- Sem jargão sem explicação; todo termo técnico da interface está no glossário.
- Sem urgência artificial, sem celebração, sem culpa.
- Números com separador brasileiro: `R$ 5.000`, `13,75%`, `−4,9%` (sinal de menos tipográfico).

## Avisos obrigatórios

| Onde | Texto-base |
|---|---|
| Rodapé do Perfil e primeira abertura | "O Ankyra registra uma metodologia pessoal em teste. Não é recomendação de investimento." |
| Tela Plano | "O app não envia ordens. Execute na sua corretora e marque como concluído." |
| Tela Evolução, seção de testes | "Resultados de testes históricos. O que vale é o acompanhamento a partir de nov/2026." |
| Tela Evolução, gráfico com a cota real | "A cota real parte dos fechamentos: resgate ou aporte diferente do plano aparece como retorno." |
| Qualquer valor de IR | "Estimativa. Confira com o seu preço médio." |

## Dados de exemplo

Telas de demonstração e testes usam a carteira fictícia definida em `docs/dominio/vetores-de-teste.md`. Sempre que dados de exemplo aparecerem na interface, o rótulo "valores de exemplo" deve estar visível.
