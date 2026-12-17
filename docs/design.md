---
name: Família tipográfica, âmbar
colors:
  light:
    background: "#FFFFFF"
    foreground: "#121212"
    card: "#FFFFFF"
    muted: "#F4F4F1"
    muted-foreground: "#6A6A64"
    accent: "#E6E6E1"
    primary: "#854D0E"
    primary-foreground: "#FFFFFF"
    destructive: "#B45309"
    border: "#C9C9C2"
    ring: "#854D0E"
  dark:
    background: "#121212"
    foreground: "#F2F2EE"
    card: "#1D1D1C"
    muted: "#2B2B29"
    muted-foreground: "#B9B9B2"
    accent: "#2B2B29"
    primary: "#E0B05A"
    primary-foreground: "#121212"
    destructive: "#F5A524"
    border: "#3D3D3A"
    ring: "#E0B05A"
typography:
  sans: Archivo
  mono: JetBrains Mono
rounded: 4
shadows: none
---

# Design system do Ankyra: editorial tipográfico

Fonte da verdade do visual do Ankyra. Os tokens do cabeçalho e as regras abaixo valem para todas as telas, e a implementação deve segui-los. No código, eles vivem em `apps/web/src/styles/tokens.css`, e nenhum componente usa valor solto. O arquivo muda por PR, como qualquer documento ([ADR 0009 da fábrica](https://github.com/ftenorio99/fabrica/blob/main/docs/adr/0009-aprovacao-visual-sem-ferramenta-de-design.md)).

Este arquivo resume e organiza o [`DESIGN.md`](../DESIGN.md) da raiz, que continua sendo a referência detalhada (protótipo, componentes e estados). Em caso de conflito entre os dois, vale o `DESIGN.md` até que um PR alinhe este arquivo.

## Marca e estilo

A interface parece uma página bem diagramada, não um painel: calma, tipográfica e sem enfeite. O Ankyra ajuda a decidir; não vende nem recomenda.

- **Hierarquia por tipo:** tamanho, peso e espaço em branco organizam a tela; cards só com borda de 1 px e raio de 4 px; sem selos, ícones decorativos, sombras nem gradientes.
- **Uma conclusão, um número:** cada tela abre com uma frase grande e um número grande; o resto fica em cinza.
- **Estrutura por fios:** seções separadas por fios de 1 px, nunca por sombras ou caixas.
- **Uma cor de marca só:** o âmbar aparece em links, anel de foco, botão principal e item ativo.
- **Sem cor de bom e ruim:** alta e queda, compra e venda são ditas em texto e sinal (`+`, `−`), não em verde ou vermelho.

## Cores

Neutros comuns à família e uma cor de marca (âmbar). Claro e escuro são obrigatórios e equivalentes. Os nomes do cabeçalho seguem o modelo de tokens da fábrica: `primary` e `ring` são `--brand`, `primary-foreground` é `--brand-foreground` e `destructive` é `--warning`. A tabela completa dos treze tokens está no [`DESIGN.md`](../DESIGN.md).

| Uso | Claro | Escuro | Token |
| --- | --- | --- | --- |
| Fundo do app (`background`) | `#FFFFFF` | `#121212` | `--background` |
| Texto principal e barras (`foreground`) | `#121212` | `#F2F2EE` | `--foreground` |
| Texto de apoio e rótulos (`muted-foreground`) | `#6A6A64` | `#B9B9B2` | `--muted-foreground` |
| Fios de 1 px (`border`) | `#C9C9C2` | `#3D3D3A` | `--border` |
| Links, foco e botão principal (`primary`, `ring`) | `#854D0E` | `#E0B05A` | `--brand` |
| Item ativo e etiquetas | `#F7E7C6` | `#3E2810` | `--brand-soft` |

- **Cor de estado:** não existe verde nem vermelho; avisos e erros aparecem como frase. `--warning` só acompanha texto.
- **Contraste:** texto com pelo menos 4,5:1 sobre o fundo, nos dois temas, conferido por teste. No escuro, o botão principal usa o médio `#E0B05A` com texto `#121212`.
- **Modo escuro:** troca os valores, não a estrutura. O tema segue o sistema operacional e pode ser trocado manualmente.

## Tipografia

**Archivo** (pesos 400, 500, 600 e 700) para texto e títulos, e **JetBrains Mono** (400 e 600) para valores, datas, horários e rótulos curtos. As duas são servidas pelo próprio app, sem requisição a terceiros, com `system-ui` e `ui-monospace` de reserva. Números com `font-variant-numeric: tabular-nums`. Conclusão da tela em 40 px (34 px em frases longas), peso 600; número principal de 34 a 40 px; corpo em 15 px, entrelinha 1,55; rótulo de seção em 13 px em `--muted-foreground`.

## Layout e espaçamento

Largura de referência de 390 px (celular), margem lateral de 24 px. A navegação principal fica na base no celular e sobe para o topo a partir de 768 px, quando o conteúdo passa a uma coluna central de até 560 px. Espaçamento em múltiplos de 4 e 8 px: 28 px de respiro acima e abaixo de cada fio de seção, 48 px acima da conclusão da primeira seção, 8 a 16 px entre itens de lista. Área de toque mínima de 44 × 44 px.

## Profundidade

Sem sombras. As camadas se separam por fios de 1 px (`--border`) e por espaço. Menus e modais, quando existirem, usam fundo `--background` e um fio `--border`. O foco do teclado é um contorno de 2 px em `--brand`, deslocado 2 px.

## Formas

Raio de 4 px (`--radius`) em botões, campos e cards. Sem sombra, degradê nem vidro fosco.

## Componentes

Os 13 componentes e seus estados detalhados estão na seção Componentes do [`DESIGN.md`](../DESIGN.md). Em termos de tokens:

### Botão primário e secundário
Primário: fundo `--brand`, texto `--brand-foreground`, raio 4 px. Secundário: borda de 1 px `--foreground`, fundo `--background`. Foco: contorno de 2 px `--brand`. Desabilitado: opacidade reduzida, sem mudança de forma. Erro: frase logo abaixo do controle, em `--muted-foreground`.

### Campo de valor e seletor
Campo: só uma linha inferior de 1 px `--foreground`; prefixo `R$` em `--muted-foreground`; foco com contorno `--brand`. Seletor: opções em texto lado a lado; a ativa é sublinhada; sem pílulas.

### Lista, bloco expansível e barra de alocação
Linha de lista: texto à esquerda, número à direita, divisor `--border`. Bloco expansível: a linha inteira é o botão, com `+` e `−`. Barra: trilho de 2 px `--border`, preenchimento `--foreground`, marca do alvo de 1 × 10 px; sempre com texto equivalente.

### Link de ação
Texto `--brand` com seta `→`.

## Histórico

- 2026-11-11: primeira versão (issue #3), derivada do `DESIGN.md` da raiz.
- 2026-12-17: identidade da família (issue #141): tokens e cor de marca âmbar, Archivo e JetBrains Mono, raio de 4 px.
