# Resumo da madrugada — Ciclo do cliente (SPOTs)

Ramo `feat/spots-ciclo-cliente`, na pasta `C:\Users\jguil\claude\wt-spots-ciclo`. **Nada foi aplicado no banco, nada subiu,
nenhum e-mail saiu, nada foi enviado ao GitHub.** Tudo está pronto e conferido, esperando você.

## O que você precisa decidir ou fazer, nesta ordem

1. **Responder as perguntas da §10 da spec** (`docs/superpowers/specs/2026-12-02-spots-frente1-ciclo-cliente-design.md`):
   - e-mail do Gabriel (resumo diário e ensaio), quem recebe o resumo da diretoria, e para onde vão as respostas do cliente ao extrato;
   - posso ligar as notas da D1000 pelo pedido no Financeiro (mexe no Financeiro, migration própria)?
   - a "data de aprovação do orçamento" do consolidado da D1000 é a mesma aprovação que a analista manda por e-mail?
   - posso mover as 18 OS da D1000 já aprovadas para "Fechar OS" (a faxina, abaixo)?
   - quem recebe o extrato de cada cliente (os contatos começam vazios) e quem cadastra?
   - OS pulada no faturamento (nota emitida com a OS fora de "Pendente faturamento"): quer que vire uma etapa?
2. **Conferir as 13 escolhas da §9 da spec.** As que mais aparecem na tela:
   - a conferência tem dois passos (ler o arquivo, depois aplicar), para não aplicar arquivo errado em dezenas de OS;
   - qualquer usuário do Obras sobe conferência e cadastra contato; só administrador liga o envio ao cliente;
   - uma divergência segura a OS inteira (nada dela é aplicado até alguém resolver);
   - D1000 começa sem cobrar liberação no extrato; horários 7h30 (Gabriel), segunda 8h (extrato), sexta 16h (diretoria).
   Decisões extras tomadas durante a construção, que mudam o que se vê:
   - mais casos viram divergência em vez de andar sozinhos: "resolvido no cliente sem aprovação", "resolvido sem data de
     finalização", cancelada (só gera o aviso de cancelada). Preferimos errar para o lado de segurar;
   - ao aplicar, a OS é **pulada com motivo** se algo estiver fora do esperado (outro cliente, cancelada, aprovação já
     existente ou futura, pedido já gravado, data de fechamento anterior à aprovação). Quem resolve é uma pessoa;
   - OS faturada em partes soma o valor antes de comparar; divergência que você marcou como ignorada não volta com o mesmo texto;
   - extrato sem nenhuma OS a cobrar não sai; OS "pendente faturamento" sem nada a faturar não entra; só cliente em modo
     "ativo" recebe extrato de verdade (o ensaio vai só para o Gabriel e não conta como cobrança);
   - se o envio da prova (e-mail ou PDF) der resposta incerta, o arquivo **não é apagado**: pode sobrar um arquivo solto,
     mas nunca some prova de aprovação;
   - o upload recusa pedido sem tamanho declarado; "hoje" é sempre a data de São Paulo;
   - a tabela de operadores (a lista dos nossos operadores no desk da DPSP, que diz quais registros do desk são nossos)
     não tem tela, só edição por SQL.
3. **Autorizar aplicar o SQL principal** (`sdd-sql-obras-ciclo-cliente.sql`), depois o roteiro de verificação
   (`docs/obras/2026-12-02-verificacao-ciclo-cliente.sql`, roda e desfaz tudo sozinho). Confirmar o projeto `iyytcavcgukfjnjjrerx`.
4. **Deploy do hub** (EasyPanel, clicar em Deploy; conferir o `Last-Modified` dos arquivos, não o painel).
5. **Configurar e-mails e contatos** na tela Cobranças (admin): Gabriel, diretoria, resposta do cliente, contatos por cliente.
6. **Aplicar os jobs** (`sdd-sql-obras-ciclo-cliente-cron.sql`): resumo do Gabriel seg-sex, extrato segunda, diretoria sexta.
   Só depois de 1 a 5; o próprio arquivo aborta se faltar o SQL principal ou o segredo.
7. **Iniciar o ensaio** (botão por cliente na tela Cobranças): 14 dias em que só o Gabriel recebe o que iria ao cliente.

## O que foi construído (uma linha por tela)

- **Produzido e não faturado** (`/obras/ciclo`): painel com a carteira SPOT por etapa, de quem é a vez e faixas de atraso.
- **Fila do Gabriel** (`/obras/ciclo/fila`): lista do que o COP/Gabriel precisa cobrar do cliente, com filtro e botão para registrar aprovação com prova.
- **Registrar aprovação**: grava a data, o texto e o arquivo de prova (`.msg`, `.eml`, `.pdf` ou imagem, até 10 MB), com histórico.
- **Conferência com o cliente** (`/obras/ciclo/conferencia`): lê o relatório do desk da DPSP e o consolidado da D1000, mostra o que será atualizado e as divergências, e aplica em dois passos.
- **Cobranças** (`/obras/ciclo/cobrancas`): ensaio por cliente, contatos, e-mails internos e histórico do que foi (ou não) enviado.
- **E-mails automáticos**: resumo diário do Gabriel, extrato semanal ao cliente (com resposta para o endereço configurado), resumo da diretoria.
- **Ficha da OS**: o bloco Esteira ganhou a fonte e a prova dos marcos aprovada, fechada no cliente e faturada (de onde
  veio a data, ou "manual", e o arquivo que a comprova, que abre no clique). O pedido de faturamento já aparecia.

## O que NÃO foi aplicado

- `sdd-sql-obras-ciclo-cliente.sql` — tabelas e funções do ciclo (principal).
- `docs/obras/2026-12-02-verificacao-ciclo-cliente.sql` — roteiro de conferência (roda com desfazer forçado).
- `sdd-sql-obras-ciclo-cliente-cron.sql` — os três jobs de e-mail.
- `docs/obras/2026-12-02-faxina-d1000-aprovadas.sql` — a faxina (abaixo).
- Fora desta frente: ligar notas da D1000 pelo pedido no Financeiro (§6.6), e a Frente 2 (equipes e agenda).

## Faxina da D1000 (preparada, não executada)

18 OS SPOT da D1000 estão em "Aprovar OS" já com data de aprovação (17 de 14/10 e 1 de 28/10), todas de R$ 200,80
(R$ 3.614,40 no total). O arquivo move cada uma para "Fechar OS", confere o estado de cada OS antes, grava histórico
("Faxina 02/12: já aprovada") e **aborta tudo se uma só estiver diferente**. A lista foi relida do banco só com consulta
de leitura, e os 18 ids conferem com o arquivo. Ficam de fora (para você decidir): as 7 OS com a aprovação inconsistente
(lista abaixo) e os 384 textos padrão de pendência (isso é da Frente 2).

## Para conferir: 7 OS com aprovação marcada sem data

OS SPOT em etapa do ciclo com "OS aprovada" marcado e sem data de aprovação (spec §6.8). Nada foi corrigido; lidas do
banco em 02/12/2026 só com consulta de leitura.

| OS | Cliente | Etapa |
|---|---|---|
| 1026-007544 | DPSP | Pendente faturamento |
| 2889012 | D1000 | Pendente faturamento |
| 2958522 | D1000 | Pendente faturamento |
| 3158589 | D1000 | Pendente faturamento |
| 3262058 | D1000 | Aprovar OS |
| 3273277 | D1000 | Aprovar OS |
| REPARO DE GERADORES -02 | D1000 | Pendente faturamento |

A mesma consulta sem filtro de etapa devolve 55 OS: além destas 7, 45 já faturadas e 3 canceladas, que ficam fora do
ciclo e não entram na lista. As duas em "Aprovar OS" aparecem na fila como vez do Gabriel (esperando aprovação do cliente).

## Simulação com o relatório real do desk de 27/11 (só leitura, nada gravado)

- 12.180 linhas lidas, 7.919 chamados; 514 OS DPSP no hub, 368 cruzadas com o desk.
- Resultado: **10 atualizações** (só a data de aprovação) e **41 divergências**; nenhuma OS iria sozinha para Fechar OS ou Pendente faturamento.
- Divergências: 16 aprovadas no desk e fora do hub; 9 em que o hub está adiante do desk; 8 aprovadas no hub sem registro no desk; 5 canceladas no hub mas aprovadas no desk; 2 de valor; 1 resolvida antes da execução.
- Exemplos: uma OS de outubro está aprovada no desk em 19/11 e não existe aprovação no hub; uma OS faturada tem R$ 1.847,20 no desk contra R$ 1.754,20 no hub; uma OS cancelada no hub aparece resolvida no desk.
- Leitura: o primeiro dia de uso vai pedir cerca de 50 decisões à mão, metade delas de aprovação que faltou registrar.

## Verificação feita

- Suíte do Obras (`app/obras`, `app/api/obras`, `__tests__/sql-obras`, `__tests__/use-server-exports-async`): **207 suítes, 2.797 testes passaram, 1 pendente (todo), 0 falhas** (depois das correções da revisão final).
- `npx tsc --noEmit -p .`: sem erros.
- Cada tarefa passou por revisão separada, com correções antes de seguir. O SQL ainda não rodou em banco real: por isso o roteiro de verificação do passo 3.

## Pendências e avisos

- **Hub novo:** anotar esta mudança na análise do Obras (`C:\Users\jguil\claude\hub-novo\docs\modulos\obras\`) fica para quando você pedir; aquele repositório só recebe commit com pedido seu.
- **Frente 2 (equipes e agenda):** respostas de 02/12 registradas (20, 26 e 28 só SPOT; a 21 fica inativa; prestador com contrato por obra aprovado pelo Eduardo). Falta você conferir os nomes que não identificamos em `docs/obras/2026-12-01-equipes-prestadores-para-validar.md`.
- **Dívida conhecida e aberta (dinheiro):** qualquer usuário do Obras ainda consegue gravar etapa e marcos direto, sem histórico. Já existia; registrada em `docs/DIVIDAS.md`.
- Dívidas menores da construção também estão em `docs/DIVIDAS.md` (02/12/2026).
- Mockups publicados: Frente 1 v3 https://claude.ai/artifact/XugAoWxSfKDSr9xLe9r6Dt e Frente 2 https://claude.ai/artifact/FY3A2vwGXQNbDMAYdw2Fuo.
