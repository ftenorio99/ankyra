# Sistema visual

Identidade da família de apps pessoais: os mesmos neutros, a mesma tipografia e os mesmos componentes, mudando só a cor de marca. A do Ankyra é o âmbar. O pacote de marca (ícones, logotipos e `tokens.css`) fica em `~/projetos/marcas-final/ankyra/`; o código lê os valores em `apps/web/src/styles/tokens.css`.

## Direção

**Minimalista e tipográfico.** A interface parece uma página bem diagramada, não um painel. A hierarquia vem de tamanho de letra, peso e espaço em branco; a estrutura, de fios de 1 px. Sem sombra, degradê nem vidro fosco. Cards, quando existem, são só uma superfície com borda de 1 px e raio de 4 px.

Frase-guia: *uma conclusão grande, um número grande, o resto em cinza.*

## Tokens de cor

Neutros comuns à família e uma cor de marca (âmbar). Claro e escuro são obrigatórios e equivalentes.

| Token | Uso | Claro | Escuro |
|---|---|---|---|
| `--brand-soft` | Superfícies leves da marca: item ativo da navegação, etiquetas | `#F7E7C6` | `#3E2810` |
| `--brand-mid` | Símbolo, gráficos e ilustrações (não é texto) | `#E0B05A` | `#E0B05A` |
| `--brand` | Links, anel de foco e botão principal (claro); cor de ação (escuro) | `#854D0E` | `#E0B05A` |
| `--brand-foreground` | Texto sobre `--brand` | `#FFFFFF` | `#121212` |
| `--background` | Fundo do app | `#FFFFFF` | `#121212` |
| `--card` | Fundo de cards | `#FFFFFF` | `#1D1D1C` |
| `--muted` | Fundo de apoio | `#F4F4F1` | `#2B2B29` |
| `--accent` | Fundo de realce discreto | `#E6E6E1` | `#2B2B29` |
| `--foreground` | Texto principal e barras | `#121212` | `#F2F2EE` |
| `--muted-foreground` | Texto de apoio, rótulos, legendas e navegação inativa | `#6A6A64` | `#B9B9B2` |
| `--border` | Fios de 1 px: divisores de seção e de lista | `#C9C9C2` | `#3D3D3A` |
| `--rule` | Fio forte (linha do campo de valor) | `#121212` | `#F2F2EE` |
| `--warning` | Aviso (sempre acompanhado de frase) | `#B45309` | `#F5A524` |

Regras:

- Não existe verde para "bom" nem vermelho para "ruim". Compra e venda, alta e queda são ditas em texto e sinal (`+`, `−`).
- Os quatro blocos **não** têm cor própria. Diferenciam-se por nome e posição.
- Botão principal: fundo `--brand`, texto `--brand-foreground` (no escuro, o médio `#E0B05A` com texto `#121212`). Botão secundário: borda de 1px `--foreground`, fundo `--background`.
- Links e anel de foco: `--brand`. Item ativo da navegação e etiquetas: fundo `--brand-soft`.
- Contraste mínimo de 4,5:1 para texto, nos dois temas, conferido por teste (`tokens.contrast.test.ts` e `css-rules.test.ts`). Medido: `--foreground` 18,7 e 16,7; `--muted-foreground` 5,4 e 9,5; `--brand` sobre o fundo 6,9 e 9,4; texto do botão principal 6,9 e 9,4.
- O tema segue o sistema operacional por padrão e pode ser trocado no Perfil.

## Tipografia

**Archivo** (400, 500, 600, 700) para texto e títulos, e **JetBrains Mono** (400 e 600) para valores, datas, horários e rótulos curtos. Ambas vêm de pacotes `@fontsource`, servidas pelo próprio app, sem requisição a terceiros; `system-ui` e `ui-monospace` ficam de reserva. Números com `font-variant-numeric: tabular-nums`.

| Papel | Tamanho / altura | Peso | Observação |
|---|---|---|---|
| Conclusão da tela | 40px / 1.08 (34px em frases longas) | 600 | `letter-spacing: -0.03em` |
| Número principal | 34–40px | 600 | JetBrains Mono |
| Número secundário | 20–28px | 600 | JetBrains Mono |
| Frase de seção | 20px / 1.35 | 600 | |
| Corpo | 15px / 1.55 | 400 | |
| Lista | 15–16px | 400–600 | valor à direita em JetBrains Mono |
| Rótulo de seção | 13px | 400 | `--muted-foreground` |
| Navegação | 13px | 500 (600 ativo) | |

## Espaço e estrutura

- Largura de referência: 390px. Margem lateral: 24px.
- Seções empilhadas, separadas por uma linha de 1px `--border`, com 28px de respiro acima e abaixo.
- A primeira seção de cada tela tem 48px acima da conclusão.
- Raio de canto: 4px (`--radius`) em botões, campos e cards.
- Área de toque mínima: 44×44px.
- Em telas largas (≥ 768px) o conteúdo fica em coluna central de até 560px; a navegação sobe para o topo.

## Marca

- Símbolo: colunas sobre uma base firme. O logotipo do cabeçalho é `ankyra-logo.svg` no claro e `ankyra-logo-escuro.svg` no escuro (em `apps/web/public/`), trocados por CSS conforme o tema.
- Ícones do PWA, favicon e apple-touch-icon vêm do pacote (`apps/web/public/icons/` e `favicon.ico`). O manifest usa `#F7E7C6` em `theme_color` e `background_color`.

## Componentes

| Componente | Especificação |
|---|---|
| **Cabeçalho** | Logotipo à esquerda, competência à direita (13px, JetBrains Mono, `--muted-foreground`). |
| **Navegação** | Cinco rótulos de texto na base: Hoje, Carteira, Plano, Sinais, Aprender. Ativo: `--foreground`, fundo `--brand-soft`, sublinhado de 2px `--brand`. Sem ícones. |
| **Barra de alocação** | Trilho de 2px `--border`; preenchimento 2px `--foreground`; marca do alvo: traço vertical de 1×10px. Escala fixa de 0 a 50%. |
| **Linha de lista** | Texto à esquerda, número à direita (JetBrains Mono), divisor `--border`. |
| **Bloco expansível** | Linha inteira é o botão; sinal `+` / `−` à direita; conteúdo abre abaixo, sem caixa. |
| **Seletor** | Opções em texto lado a lado; a ativa é sublinhada. Sem "pílulas". |
| **Campo de valor** | Só uma linha inferior de 1px `--foreground`; prefixo `R$` e número a 40px em JetBrains Mono. |
| **Link de ação** | Texto `--brand` com seta `→`. |
| **Aviso** | Parágrafo comum em `--muted-foreground`. Sem caixa colorida. Avisos críticos aparecem como a frase logo abaixo do controle que os causa. |

## Estados

- **Carregando:** mantém a estrutura; números viram traços `—`. Sem esqueleto animado chamativo.
- **Vazio:** uma frase dizendo o que falta e um link para resolver ("Informe suas posições →").
- **Erro:** frase em linguagem comum, com o que ainda dá para fazer. Nunca código de erro em destaque.
- **Dado desatualizado:** a data do dado aparece ao lado do número, em `--muted-foreground`.

## Movimento

Mínimo. Transições de até 150ms em expandir e trocar seletor. Respeitar `prefers-reduced-motion`.

## Acessibilidade

- Elementos reais: `button`, `a`, `input` com `label`.
- Foco visível: contorno de 2px `--brand`, deslocado 2px.
- Barras e gráficos têm equivalente em texto.
- Nada depende só de cor.

## O que evitar

Sombras, gradientes, vidro fosco, fundos coloridos por seção, emojis, ícones em cada item, selos "pílula", tipografia em caixa alta com espaçamento largo, mais de uma cor de marca, gráficos de pizza.
