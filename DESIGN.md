# Sistema visual

Referência viva: o protótipo em <https://claude.ai/artifact/BSj4ArUxhqYf6y1PqDx2oY> (fileira clara e fileira escura).

## Direção

**Minimalista e editorial.** A interface parece uma página bem diagramada, não um painel. A hierarquia vem de tamanho de letra, peso e espaço em branco. Não há cartões, sombras, gradientes, selos coloridos nem ícones decorativos.

Frase-guia: *uma conclusão grande, um número grande, o resto em cinza.*

## Tokens de cor

Uma única família neutra e um único destaque (azul, só para links e foco). Claro e escuro são obrigatórios e equivalentes.

| Token | Uso | Claro | Escuro |
|---|---|---|---|
| `--bg` | Fundo | `#FFFFFF` | `#0F1113` |
| `--ink` | Texto principal, barras, botão primário | `#111418` | `#ECEDEE` |
| `--soft` | Texto de apoio (parágrafos) | `#50565C` | `#B4B9BE` |
| `--mute` | Rótulos, legendas, navegação inativa | `#6B7177` | `#9AA0A6` |
| `--faint` | Segunda metade de títulos grandes (somente ≥ 24px) | `#8A9096` | `#7D838A` |
| `--dim` | Barras de comparação terciárias | `#B8BCC0` | `#4A5056` |
| `--line` | Divisor de seção | `#E6E7E9` | `#26292D` |
| `--line2` | Divisor de linha de lista | `#F0F1F2` | `#1C1F22` |
| `--link` | Links e anel de foco | `#1F4FD1` | `#9DB8FF` |

Regras:

- Não existe verde para "bom" nem vermelho para "ruim". Compra e venda, alta e queda são ditas em texto e sinal (`+`, `−`).
- Os quatro blocos **não** têm cor própria. Diferenciam-se por nome e posição.
- Botão primário: fundo `--ink`, texto `--bg` (inverte no escuro). Botão secundário: borda de 1px `--ink`, fundo `--bg`.
- Contraste mínimo: 4,5:1 para texto; `--faint` só em corpo ≥ 24px.
- O tema segue o sistema operacional por padrão e pode ser trocado no Perfil.

## Tipografia

Família única: **Schibsted Grotesk** (400, 500, 600, 700), com `system-ui` como reserva. Números sempre com `font-variant-numeric: tabular-nums`.

| Papel | Tamanho / altura | Peso | Observação |
|---|---|---|---|
| Conclusão da tela | 40px / 1.08 (34px em frases longas) | 600 | `letter-spacing: -0.03em`; segunda frase em `--faint` |
| Número principal | 34–40px | 600 | `-0.02em` |
| Número secundário | 20–28px | 600 | |
| Frase de seção | 20px / 1.35 | 600 + continuação 400 em `--mute` | |
| Corpo | 15px / 1.55 | 400 | `--soft` |
| Lista | 15–16px | 400–600 | |
| Rótulo de seção | 13px | 400 | `--mute`; substitui títulos em caixa |
| Navegação | 13px | 500 (600 ativo) | |

## Espaço e estrutura

- Largura de referência: 390px. Margem lateral: 24px.
- Seções empilhadas, separadas por uma linha de 1px `--line`, com 28px de respiro acima e abaixo.
- A primeira seção de cada tela tem 48px acima da conclusão.
- Raio de canto: 10px, apenas em botões. Nada mais é arredondado.
- Área de toque mínima: 44×44px.
- Em telas largas (≥ 768px) o conteúdo fica em coluna central de até 560px; a navegação sobe para o topo.

## Componentes

| Componente | Especificação |
|---|---|
| **Cabeçalho** | Nome do app à esquerda (14px, 700), competência à direita (13px, `--mute`). |
| **Navegação** | Cinco rótulos de texto na base: Hoje, Carteira, Plano, Sinais, Aprender. Ativo: `--ink`, sublinhado de 2px. Sem ícones. |
| **Barra de alocação** | Trilho de 2px `--line`; preenchimento 2px `--ink`; marca do alvo: traço vertical de 1×10px. Escala fixa de 0 a 50%. |
| **Linha de lista** | Texto à esquerda, número à direita, divisor `--line2`. |
| **Bloco expansível** | Linha inteira é o botão; sinal `+` / `−` à direita; conteúdo abre abaixo, sem caixa. |
| **Seletor** | Opções em texto lado a lado; a ativa é sublinhada. Sem "pílulas". |
| **Campo de valor** | Só uma linha inferior de 1px `--ink`; prefixo `R$` em `--faint`; número a 40px. |
| **Link de ação** | Texto `--link` com seta `→`. |
| **Aviso** | Parágrafo comum em `--soft`. Sem caixa colorida. Avisos críticos (dado desatualizado, fora do calendário) aparecem como a frase logo abaixo do controle que os causa. |

## Estados

- **Carregando:** mantém a estrutura; números viram traços `—`. Sem esqueleto animado chamativo.
- **Vazio:** uma frase dizendo o que falta e um link para resolver ("Informe suas posições →").
- **Erro:** frase em linguagem comum, com o que ainda dá para fazer. Nunca código de erro em destaque.
- **Dado desatualizado:** a data do dado aparece ao lado do número, em `--mute`.

## Movimento

Mínimo. Transições de até 150ms em expandir e trocar seletor. Respeitar `prefers-reduced-motion`.

## Acessibilidade

- Elementos reais: `button`, `a`, `input` com `label`.
- Foco visível: contorno de 2px `--link`, deslocado 2px.
- Barras e gráficos têm equivalente em texto.
- Nada depende só de cor.

## O que evitar

Cartões com borda e sombra, fundos coloridos por seção, emojis, ícones em cada item, selos "pílula", gradientes, tipografia em caixa alta com espaçamento largo, mais de uma cor de destaque, gráficos de pizza.
