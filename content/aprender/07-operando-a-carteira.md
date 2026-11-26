---
ordem: 7
titulo: "Operando a carteira"
resumo: "A rotina mensal no Ankyra, o uso prático dos veículos, a disciplina de 36 meses e critérios de v2."
---

A metodologia v1 foi congelada em 04/11/2026 justamente para impedir ajustes emocionais no meio do caminho. Operar a carteira exige uma rotina mensal simples e disciplina para avaliar o resultado no prazo certo.

## A rotina mensal no aplicativo

Nos primeiros dias úteis de cada mês, após o fechamento da série da Selic no mês anterior:

1. **Hoje:** leia a frase de conclusão do mês (se é mês de aporte, rebalanceamento integral ou troca de sinal) e o resumo do plano.
2. **Carteira:** confira e atualize o valor das suas posições caso tenha havido mudança relevante ou algum ativo esteja sem classe mapeada.
3. **Sinais:** veja se o **sinal dos juros** está **dentro** ou **fora** e confira os termômetros (Focus, câmbio e inflação) apenas como contexto.
4. **Plano:** informe o aporte do mês, revise as ordens executáveis (já ajustadas para ordem mínima e múltiplo definidos no Perfil), execute na sua corretora e marque as ordens como concluídas.
5. **Fechamento:** ao concluir o mês, o registro fica gravado como referência imutável da competência.

O aplicativo não envia ordens para a corretora nem recomenda investimentos; ele apenas calcula o plano conforme as regras da metodologia pessoal.

## Os veículos na prática

- **Âncora (40%):** a parte estável fica em LCI ou LCA pós-fixadas isentas de IR, observando prazos de carência e vencimentos alinhados aos trimestres de rebalanceamento. A parcela que entra e sai quando o **sinal dos juros** muda de estado fica em liquidez diária (Tesouro Selic ou LFTS11).
- **Saída do bloco Brasil:** quando o sinal passa para **fora**, os veículos de `IBOV`, `IMAB5P` e `IRFM` são vendidos e o valor vai para a parcela líquida da **Âncora**. A venda de ETFs gera IR de 15% sobre o ganho realizado.
- **Rebalanceamento pelos aportes:** nos oito meses sem rebalanceamento integral, o aporte vai só para quem está abaixo do alvo. Isso reduz vendas e adia imposto.

## A disciplina nos meses difíceis

- **Avalie em 36 meses, não mês a mês:** a janela oficial de avaliação vai de nov/2026 a out/2029. Antes disso, os números na tela Evolução são informativos.
- **Aceite desvios temporários:** quando o real se valoriza forte, o bloco **Mundo** tende a ficar atrás do CDI; quando o Brasil sobe, o bloco **Mundo** pode segurar o retorno. Isso é o funcionamento normal da proteção mútua.
- **Evite trocar de regra na baixa:** mudar a estratégia depois de alguns meses ruins transforma o acompanhamento em mais uma decisão emocional.

## Riscos conhecidos e critérios para uma v2

Cinco riscos precisam estar no radar: valorização prolongada do real, viés de desenho sobre dados de 2012–2026, poucos ciclos de alta da Selic na amostra histórica, mudança na isenção tributária de LCI/LCA e concentração excessiva de risco.

Critérios definidos previamente para abrir uma versão v2 (sempre em novo arquivo de configuração e com nova data de congelamento):

- A carteira ficar abaixo da LCI/LCA a 92% do CDI na janela completa de 36 meses.
- Em um estresse fiscal doméstico, o bloco **Mundo** deixar de compensar o bloco **Brasil** e ambos caírem juntos.
- O **sinal dos juros** errar dois ciclos seguidos, deixando o bloco **Brasil** fora enquanto os ativos locais sobem com força.
- Um dos blocos de risco passar de cerca de 70% do risco total.
- Mudança relevante na tributação de LCI/LCA ou dos ETFs usados.

Um único mês ruim ou uma notícia pontual não justificam abrir uma v2.

## Pontos principais

- A operação mensal leva poucos minutos seguindo o fluxo Hoje → Carteira → Plano.
- Use LCI/LCA para a parcela estável da **Âncora** e liquidez diária para a parte que gira com o sinal.
- Só altere a metodologia por critérios definidos antes do teste, criando uma nova versão congelada.
