# Produto

## O que é

**Ankyra** é um aplicativo pessoal (PWA, primeiro no celular) que opera a metodologia Carteira Âncora. Ele transforma uma rotina mensal de planilha e script em três respostas diretas: se há algo a fazer, o que comprar ou vender, e como a estratégia está indo contra a régua combinada.

## Para quem

Um investidor pessoa física que já decidiu seguir a metodologia e quer executá-la com disciplina, gastando poucos minutos por mês. No início, um único usuário: o autor. O produto deve funcionar para alguém que não lembra os detalhes da regra, só quer saber o que fazer.

## Problema

- A regra é simples, mas a execução mensal tem atrito: atualizar dados, checar o Copom, calcular quanto falta em cada bloco, lembrar do calendário de rebalanceamento.
- É fácil agir por impulso em mês ruim ou em dia de decisão de juros.
- Sem registro, não dá para julgar a estratégia de forma honesta depois de três anos.

## Proposta

| Pergunta | Onde o app responde |
|---|---|
| Preciso fazer algo este mês? | **Hoje**: uma frase |
| O que comprar ou vender? | **Plano**: ordens por ativo, a partir do valor do aporte |
| Minha carteira está no rumo? | **Carteira**: blocos, atual contra alvo, de onde vem o risco |
| Os juros mudam algo? | **Sinais**: estado da regra e o porquê |
| A estratégia funciona? | **Evolução**: carteira contra CDI e LCI em 36 meses |
| Por que a regra é assim? | **Aprender**: lições curtas |

## Princípios

1. **Decisão primeiro.** Cada tela abre com a conclusão em linguagem comum. Detalhe vem depois, sob demanda.
2. **Uma coisa por tela.** Se uma tela precisa de duas frases principais, são duas telas.
3. **Disciplina embutida.** O app desencoraja agir fora do calendário, explica o custo e nunca dramatiza resultado de curto prazo.
4. **Honestidade.** Mostra quando a régua está na frente. Separa o que é resultado real do que é teste histórico. Marca dado desatualizado.
5. **Calma visual.** Tipografia, linhas finas, uma cor de destaque. Sem cartões coloridos, sem gamificação, sem alertas piscando.
6. **Explicável.** Todo número tem um "por quê" a um toque de distância.

## O que o produto não é

- Não executa ordens em corretora.
- Não recomenda investimentos nem ajusta a metodologia ao perfil do usuário.
- Não é um agregador financeiro geral (contas, cartões, gastos).
- Não é ferramenta de backtest: os testes vivem fora do app; aqui entram só os resultados de referência.

## Medidas de sucesso

- Rotina mensal concluída em menos de 5 minutos.
- 100% dos meses fechados com registro (plano gerado e marcado como concluído).
- Zero divergência entre as ordens do app e os vetores de referência.
- O usuário consegue explicar o estado do sinal dos juros lendo só a tela Sinais.

## Origem e reaproveitamento

O app sucede um sistema anterior do autor, de alocação por cestas com sincronização via Open Finance. A experiência "decisão primeiro" e várias peças técnicas são reaproveitadas (ver `docs/arquitetura/reaproveitamento.md`), mas a metodologia, a linguagem e a identidade visual são novas.
