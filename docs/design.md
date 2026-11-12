---
name: Editorial tipográfico
colors:
  light:
    background: "#FFFFFF"
    foreground: "#111418"
    card: "#FFFFFF"
    muted: "#F0F1F2"
    muted-foreground: "#6B7177"
    accent: "#1F4FD1"
    primary: "#111418"
    primary-foreground: "#FFFFFF"
    destructive: "#111418"
    border: "#E6E7E9"
    ring: "#1F4FD1"
  dark:
    background: "#0F1113"
    foreground: "#ECEDEE"
    card: "#0F1113"
    muted: "#1C1F22"
    muted-foreground: "#9AA0A6"
    accent: "#9DB8FF"
    primary: "#ECEDEE"
    primary-foreground: "#0F1113"
    destructive: "#ECEDEE"
    border: "#26292D"
    ring: "#9DB8FF"
typography:
  sans: Schibsted Grotesk
  mono: ui-monospace
rounded: 10
shadows: none
---

# Design system da Âncora: editorial tipográfico

Fonte da verdade do visual da Âncora. Os tokens do cabeçalho e as regras abaixo valem para todas as telas, e a implementação deve segui-los. No código, eles vivem em `apps/web/src/styles/tokens.css`, e nenhum componente usa valor solto. O arquivo muda por PR, como qualquer documento ([ADR 0009 da fábrica](https://github.com/ftenorio99/fabrica/blob/main/docs/adr/0009-aprovacao-visual-sem-ferramenta-de-design.md)).

Este arquivo resume e organiza o [`DESIGN.md`](../DESIGN.md) da raiz, que continua sendo a referência detalhada (protótipo, componentes e estados). Em caso de conflito entre os dois, vale o `DESIGN.md` até que um PR alinhe este arquivo.

## Marca e estilo

A interface parece uma página bem diagramada, não um painel: calma, tipográfica e sem enfeite. A Âncora ajuda a decidir; não vende nem recomenda.

- **Hierarquia por tipo:** tamanho, peso e espaço em branco organizam a tela; não há cartões, selos, ícones decorativos nem gradientes.
- **Uma conclusão, um número:** cada tela abre com uma frase grande e um número grande; o resto fica em cinza.
- **Estrutura por fios:** seções separadas por fios de 1 px, nunca por sombras ou caixas.
- **Um destaque só:** o azul é reservado a links e ao anel de foco.
- **Sem cor de bom e ruim:** alta e queda, compra e venda são ditas em texto e sinal (`+`, `−`), não em verde ou vermelho.

## Cores

Uma família neutra e um único destaque. Claro e escuro são obrigatórios e equivalentes. Os nomes do cabeçalho seguem o modelo de tokens da fábrica; a coluna Token traz o nome usado no CSS.

| Uso | Claro | Escuro | Token |
| --- | --- | --- | --- |
| Fundo do app (`background`, `card`, `primary-foreground`) | `#FFFFFF` | `#0F1113` | `--bg` |
| Texto principal, barras e botão primário (`foreground`, `primary`) | `#111418` | `#ECEDEE` | `--ink` |
| Texto de apoio (parágrafos) | `#50565C` | `#B4B9BE` | `--soft` |
| Rótulos, legendas e navegação inativa (`muted-foreground`) | `#6B7177` | `#9AA0A6` | `--mute` |
| Segunda metade de títulos grandes (somente corpo ≥ 24 px) | `#8A9096` | `#7D838A` | `--faint` |
| Barras de comparação terciárias (não é texto) | `#B8BCC0` | `#4A5056` | `--dim` |
| Divisor de seção (`border`) | `#E6E7E9` | `#26292D` | `--line` |
| Divisor de linha de lista (`muted`) | `#F0F1F2` | `#1C1F22` | `--line2` |
| Links e anel de foco (`accent`, `ring`) | `#1F4FD1` | `#9DB8FF` | `--link` |

- **Cor de estado:** não existe. O token `destructive` do cabeçalho repete `--ink`: avisos e erros aparecem como frase, nunca como cor.
- **Contraste:** texto com pelo menos 4,5:1 sobre o fundo (3:1 para texto de 24 px ou mais). Medido: `--ink` 18,5 e 16,1; `--soft` 7,4 e 9,6; `--mute` 4,9 e 7,2; `--link` 6,8 e 9,7; `--faint` 3,2 e 4,9 (claro e escuro). `--dim` (1,9 e 2,3) nunca carrega texto nem informação sozinho.
- **Modo escuro:** troca os valores, não a estrutura. O tema segue o sistema operacional e pode ser trocado manualmente.

## Tipografia

Família única, **Schibsted Grotesk** (pesos 400, 500, 600 e 700), com `system-ui` como reserva; `ui-monospace` aparece só se um dia houver código em tela. Números sempre com `font-variant-numeric: tabular-nums`. Conclusão da tela em 40 px (34 px em frases longas), peso 600; número principal de 34 a 40 px; corpo em 15 px, entrelinha 1,55; rótulo de seção em 13 px em `--mute`. A fonte é servida pelo próprio app, sem requisição a terceiros.

Schibsted Grotesk não está na lista `overused-font` do Impeccable. Serve ao produto por ter números tabulares legíveis, pesos suficientes para a hierarquia sem ornamento e um tom editorial neutro.

## Layout e espaçamento

Largura de referência de 390 px (celular), margem lateral de 24 px. A navegação principal fica na base no celular e sobe para o topo a partir de 768 px, quando o conteúdo passa a uma coluna central de até 560 px. Espaçamento em múltiplos de 4 e 8 px: 28 px de respiro acima e abaixo de cada fio de seção, 48 px acima da conclusão da primeira seção, 8 a 16 px entre itens de lista. Área de toque mínima de 44 × 44 px.

## Profundidade

Sem sombras. As camadas se separam por fios de 1 px (`--line` entre seções, `--line2` entre linhas de lista) e por espaço. Menus e modais, quando existirem, usam fundo `--bg` e um fio `--line`. O foco do teclado é um contorno de 2 px em `--link`, deslocado 2 px.

## Formas

Raio de 10 px, apenas em botões. Nada mais é arredondado.

## Componentes

Os 13 componentes e seus estados detalhados estão na seção Componentes do [`DESIGN.md`](../DESIGN.md). Em termos de tokens:

### Botão primário e secundário
Primário: fundo `--ink`, texto `--bg`, raio 10 px. Secundário: borda de 1 px `--ink`, fundo `--bg`. Foco: contorno de 2 px `--link`. Desabilitado: texto e borda em `--mute`, sem mudança de forma. Erro: frase logo abaixo do controle, em `--soft`.

### Campo de valor e seletor
Campo: só uma linha inferior de 1 px `--ink`; prefixo `R$` em `--faint`; foco com contorno `--link`. Seletor: opções em texto lado a lado; a ativa é sublinhada; sem pílulas.

### Lista, bloco expansível e barra de alocação
Linha de lista: texto à esquerda, número à direita, divisor `--line2`. Bloco expansível: a linha inteira é o botão, com `+` e `−`. Barra: trilho de 2 px `--line`, preenchimento `--ink`, marca do alvo de 1 × 10 px; sempre com texto equivalente.

### Link de ação
Texto `--link` com seta `→`.

## Histórico

- 2026-11-11: primeira versão (issue #3), derivada do `DESIGN.md` da raiz.
