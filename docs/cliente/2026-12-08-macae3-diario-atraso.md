# Macaé 3: primeiro diário de obra e o atraso de 12 dias (José, 08/12/2026)

## Mensagens literais do José

> ontem geramos o primeiro diario de obras de MACAE 3 que é de fato o primeiro uso do sistema de obras grandes como falamos na epoca, diferente do spot, avalie esse diario de obras achei estranho estar constando como atrasado 12 dias e 12 da manfac nao entendi o porque... sendo que na verdade a responsabilidade é do cliente

> avalie também porque o diario só veio pra mim por enquanto e ainda nao foi para os clientes

Perguntas feitas a ele: (1) o projeto de piso pode andar antes do relatório de sondagem? (2) o que o cliente fez ou deixou de fazer em 07/12, com ok para registrar direto no banco? (3) quais e-mails do cliente devem receber o diário?

> 1=não poderia andar, 2=pode registrar direto no banco, 3=eu vou incluir depois que corrigirmos o diario de ontem e ai vamos forçar sair o email de ontem e hoje.

> pode fazer as correções sugeridas no sistema

Depois da prévia do diário de 07/12, sobre o selo "Atrasado" com a entrega em dia:

> outra duvida é porque o avanço deveria estar em 45% previsto mas está em 24% se nao tem atraso?

> como que os dias previstos eram 15 se a atividade começou ontem ?

> faz as 2 trocas, e o avanço abaixo do previsto tem que ser por responsabilidade do cliente

(As 2 trocas: "Atrasado" vira "Avanço abaixo do previsto, entrega mantida" quando a data não mudou; e o impedimento encerrado continua no diário do dia.)

Sobre o peso do avanço (a 1ª sondagem, um dia de trabalho em 7 atividades, pesava 7 de 33 dias):

> sobre o avanço das atividades acho que precisamos corrigir, avalie ai como está

> pode fazer a correção do peso e voltar a atividade

(Correção: atividades de 1 dia da mesma etapa no mesmo dia dividem o peso de 1 dia. Em 07/12, de 45% × 24% para 40% × 35%.)

## Causa

- Atividades encadeadas no mesmo dia eram projetadas uma por dia, e o projeto de piso (11 dias) era jogado para depois. Entrega de 21/12 para 08/01, mesmo sem atraso real.
- Dias sem impedimento registrado iam todos para a Manfac. A causa "Cliente / loja" marcada no diário não entrava na conta.
- O único destinatário cadastrado na obra era o José.

## Gravado em produção em 08/12/2026 (obra 1026-014683)

- `obras_impedimento` 06f28763-d175-4894-8a7b-546a7e461c21: cliente, aberto em 07/12, trava a atividade 1, visível ao cliente, `criado_por` do José (inserido pelo Claude com o ok dele). O texto só repete o que está no diário; o motivo concreto ainda falta.
- `obras_obra.atividade_trava`: de 6 para null (sobra do cronograma de outubro).
- `obras_atividade_exec` da atividade 6: de `em_andamento` (0%, sem início) para `nao_iniciado`, mesma sobra.

## Pendente

- Gabriel: nova versão do cronograma com o projeto de piso seguindo o relatório de sondagem e a duração real. Até 6 dias úteis, a entrega de 21/12 se mantém; com os 11 atuais, não.
- José: cadastrar os e-mails dos clientes e enviar os diários de 07/12 e 08/12.
