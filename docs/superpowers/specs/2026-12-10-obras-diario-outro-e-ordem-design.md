# Diário de obra: motivo do "Outro" obrigatório e atividades na ordem do cronograma

Pedido literal: `docs/cliente/2026-12-10-macae3-diario-ordem-e-outros.md` (José, 10/12/2026).
Mockup: https://claude.ai/artifact/NW9Np77Jxe9VYRYoRqUxLW

## Por quê

No diário de Macaé 3:

1. As atividades saíam fora de ordem. O e-mail, o PDF e a prévia ordenavam pelo número interno da
   atividade. As incluídas depois (97, 98, 99) ficam no meio da etapa, então o diário de 09/12 listou o
   "Ponto 5" depois de "Desmobilização geral". Na tela a ordem já seguia o cronograma, mas cada cartão
   mostrava o número interno (92, 1, 3, 4, 97, 98, 5…), que parece embaralhado.
2. "Não andou" com causa "Outro" saía só como "Outro". Em 08/12, oito atividades foram com "Outro" por
   falta de tempo, e o diário não dizia isso.

## O que muda

- **Ordem (feito, `4f9f1f6d`):** "O que a Manfac fez hoje" e "Não avançou hoje" (e-mail, PDF e prévia)
  seguem a ordem do cronograma (`plano`, já na ordem de exibição). Atividade fora da versão vigente vai
  para o fim.
- **Código na tela:** o cartão do passo "O que andou" e a lista "Incluir outra atividade" mostram o código
  do cronograma ("2.4 · Perfuração e sondagem - Ponto 2"), nunca o número interno. As mensagens de erro do
  passo usam o mesmo código.
- **"Outro" com motivo:** escolher "Outro" numa atividade que não andou abre a caixa "Qual foi o motivo?
  (obrigatório)", com o aviso "Este texto vai no diário do cliente." Sem o texto, o rascunho não salva:
  a tela avisa ("Atividade 3.4: escreva o motivo do "Outro"") e o servidor recusa também.
- **No diário:** a linha fica "Isolamento da área com tapume (0%) — causa: Outro — falta de tempo", **no
  diário do cliente e no interno** (decisão do José: o diário do cliente explica o motivo). O PDF mostra
  o mesmo texto na coluna Causa.

## Fora do escopo

- Ordem do relatório semanal (mesmo problema em `email-semanal.ts`; o José não pediu agora).
- "Outro" do plano da semana (Lookahead), que tem a própria lista de causas.
- Diários já enviados com "Outro" (07, 08 e 09/12) continuam sem o texto.
- Fotos "Por atividade" e o "Vem aí" seguem como estão.

## Abordagens consideradas

1. **Coluna `causa_texto` em `obras_rdo_avanco` (escolhida).** O motivo é por atividade e mora junto da
   causa. Mudança pequena e aditiva (coluna anulável), aprovada pelo José em 10/12/2026.
2. Guardar o texto no RDO (um campo só para o dia): não serve, porque cada atividade pode ter um motivo
   diferente.
3. Obrigar um impedimento quando a causa é "Outro": pesado para o supervisor, e impedimento conta dias de
   atraso, o que muda o painel. Não é o que foi pedido.

## Decisões

- O texto só é guardado quando a causa é "Outro" e a atividade não andou. Com outra causa, o servidor grava
  `null`.
- Limite de 300 caracteres, cortado no servidor; espaços nas pontas removidos.
- **Banco antes do app:** o app novo grava `causa_texto`. SQL `sdd-sql-obras-diario-outro.sql` (só
  `add column if not exists causa_texto text` com o limite de tamanho). Sem RLS nova: as policies da
  tabela valem por linha.

## Fica para quem constrói

- A gravação hoje espalha o objeto do avanço direto na linha (`...a`). Com o campo novo, mapear
  explicitamente para `causa_texto`.
- As leituras usam `select('*')` (`page.tsx`, `_actions.ts`, `_pdf/carregar-rdo.ts`): basta mapear
  `causa_texto` para o campo novo.
