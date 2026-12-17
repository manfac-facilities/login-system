# Decisões do Jose sobre a OS faturada antes da etapa — 17/12/2026

Resposta do Jose Guilherme no chat, em 17/12/2026, às três perguntas abaixo. Texto literal.

## As perguntas (feitas pelo Claude)

1. **As 68 OS SPOT** que já estão em Faturado, sem data de aprovação e com nota. Pela spec, elas mostram na Base o
   texto "aprovada pela nota · data a confirmar". Mantenho assim, ou o texto aparece só nas OS que ainda não chegaram
   em Faturado?
2. **Os dois ramos** (o do hub e o do Financeiro). Posso juntar no `master` localmente, enviar ao GitHub com um Pull
   Request ou deixar como está. Recomendo deixar como está até o SQL ser aplicado, porque pelas regras do projeto o hub
   só entra no `master` depois disso.
3. **Primeiro passo em produção.** Posso rodar o roteiro de teste no banco de produção (`iyytcavcgukfjnjjrerx`), com
   tudo desfeito no fim? Ele trava por alguns segundos as tabelas de obras, de histórico e de notas externas. Rodo fora
   do minuto da sincronização do Field. O esperado é 32 de 32 certos; com qualquer outro resultado, eu paro.

## A resposta (literal)

> 1= só nas OS que ainda nao chegarem em faturado. 2=pode juntar e manda só apos o sql. 3=pode rodar

## O que isso muda

1. "Aprovação a confirmar" ("aprovada pela nota · data a confirmar") só aparece em OS que ainda não chegaram em
   Faturado (`aprovarOS`, `fecharOS` e `pendFat`). Isso muda o trecho da spec §5.3 que dizia "inclusive em Faturado".
2. Juntar os ramos localmente: hub em `master`, Financeiro em `main`. Enviar ao GitHub só depois de aplicar o SQL.
3. Rodar o roteiro com rollback em produção.
