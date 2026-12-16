# OS faturada antes de chegar em "Pendente faturamento" (Jose, 16/12/2026)

Mensagens do Jose no chat, na ordem, copiadas literalmente. As respostas do Claude entre elas estão resumidas em
itálico só para dar contexto. As decisões estão na spec `docs/superpowers/specs/2026-12-16-faturada-antes-da-etapa-design.md`.

---

**1.** porque as OS que estão sendo faturadas no hub não estão virando para faturada? e ainda seguem em outros status ? isso acaba confundindo e levando ao erro quando vamos cobrar o pendente faturamento

_(Claude: a função do hub que marca faturada só aceita OS em "Pendente faturamento"; as outras ficam "puladas" e só
um texto registra isso. Diagnóstico: 35 OS com nota autorizada fora de Faturado.)_

**2.** chame a skill de brainstorming e vamos pensar em uma forma talvez mais organizada, se faz sentido criar um novo status como "faturado - confirmar execução" algo assim... porque pode acontecer do cliente enviar pra faturamento alguma OS que nao foi finalizada, e ai se considerarmos como faturada vamos acabar perdendo o rastreio de que ainda tem pendencia de execução naquela os me fala sua sugestão e analisa talvez outros casos que aconteceram

_(Claude: análise dos 69 casos desde outubro; três caminhos: etapa nova "Faturado – confirmar execução", selo ao lado da
etapa (recomendado), nota = Faturado direto (descartado).)_

**3.** segue com sua recomendação

_(Claude: mockup publicado com o selo; pergunta se a nota vale como aprovação do cliente quando a OS está em
"Pendente aprovação".)_

**4.** Sim, vale como aprovação do cliente, mas fica pendente a data de aprovação né, não sei como fariamos isso.

_(Claude: das 21 OS em Pend. aprovação quando a nota saiu, 17 ganharam a data real pelo relatório do desk de 15/12
(aprovação 14/12, nota 15/12), 2 à mão pelo Petter, 4 sem data. Proposta A: a data fica em aberto até a conferência do
desk (DPSP) ou o e-mail da analista (D1000) trazer a real; alternativas B (data da nota provisória) e C (data da nota
definitiva) descartadas.)_

**5.** pode seguir

_(Claude: o revisor da spec perguntou o que fazer quando a nota é MAIOR que o valor da OS. Hoje ela vira Faturado e
ninguém decide a diferença: 1226-007971 (nota R$ 715,96 × OS R$ 607,12), 1226-007970, 1226-007967 esta semana; vai
acontecer com a 1226-005600 (R$ 624,15 × R$ 397,12). Opções: a) vira Faturado e a diferença vai para uma lista; b) segura
em Pend. faturamento até alguém corrigir ou aceitar.)_

**6.** vira faturado e altera o valor da OS para o valor faturado, seria bom ter um comentario só pra alguem dar "check" e confirmar no caso essa pessoa seria o gabriel ou qualquer outro, mas o alerta fica para o gabriel naquela tela dele
