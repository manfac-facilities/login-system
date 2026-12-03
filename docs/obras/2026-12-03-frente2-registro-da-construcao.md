# Registro da construção — Frente 2 dos SPOTs (Programação, Batimento, navegação)

Cópia do ledger da execução por subagentes (03/12/2026), guardada antes de apagar o workspace. Traz todas as decisões (Ruling) tomadas sem o Jose, com o custo se estiverem erradas, e os achados menores adiados.

# SDD ledger — plan: C:\Users\jguil\claude\wt-spots-programacao\docs\superpowers\plans\2026-12-03-spots-frente2-programacao.md

Spec: docs/superpowers/specs/2026-12-03-spots-frente2-programacao-design.md (no ramo). Worktree C:\Users\jguil\claude\wt-spots-programacao,
ramo feat/spots-programacao, base 6020a6cb (master). Nada aplicado em produção; SQL fica para o Jose.

## Rulings (antes da execução)
- Ruling: Agenda pinta os dias de trabalho (início a início+dur−1), cartão/filtro/vencimento com o fim da ficha — a Agenda responde ocupação por dia e o fim da ficha (B8) mostraria equipe ocupada num dia livre — se errado, um dia a mais por OS na grade (fácil de reverter numa função pura).

## Pre-flight
Tabelas por par e por tarefa em preflight.md (13 achados). Rulings:
- A1 Ruling: REVERTE o ruling da Agenda — Agenda pinta [início, fim] inclusive (fim da ficha), igual a Quadro/Equipes/ficha; o plano (linhas ~111-116, ~829-830, ~839-841, ~1097-1099) fica valendo no sentido "[início, fim]" e o implementador da T8 recebe isto explícito — pintar só dias de trabalho deixava OS "Em execução" com hoje==fim fora da grade (equipe livre na Agenda e ocupada em Equipes) — se errado, OS de 1 dia ocupa 2 células até a B8 ser decidida (pergunta feita ao Jose em 03/12).
- A2 Ruling: remover o estado `sem-equipe` da caixa "obras grandes paradas" (T6) — inalcançável (sem equipe cai em A programar antes) — custo nulo.
- A3 Ruling: todo teste nomeado no plano precisa de asserção do comportamento do nome (T8 "grupos na ordem", T9 ordenação etc.); vai explícito nas dispatches e o revisor confere — teste vazio é defeito.
- A4 Ruling: reaproveitar `ddmm` existente (`app/obras/_lib/agendamento.ts`), não criar outro em formato.ts — DRY.
- A5 Ruling: lógica compartilhada num lugar só: T3 cria `atividadesDoDia` em `_lib/field.ts`; T6 cria `_lib/ocupacao.ts` com `emExecucaoHoje` e `proximasProgramadas(limite)` (Equipes usa limite 3); T7/T8 consomem — evita 3 cópias divergentes.
- A6 Ruling: T8 ganha teste da porta de acesso (sem acesso → EstadoVazio e nenhuma leitura com service role), como a T7.
- A7 Ruling: `COLUNAS_OBRA` vale para a lista da Programação; o vínculo com o Field lê à parte só `id, field_id, modalidade` com a sessão — coerente com a spec §9.
- A8 Ruling: `salvarNotaAction` valida id uuid e texto string com 1..200 após trim; testes de id inválido e texto não-string.
- A9 Ruling: RF4 do Batimento fica coberto pelo teste puro de `segundaDaSemana` (T3, domingo 23h30 BRT) + T9 usa `segundaDaSemana(hoje)` com `hoje` de SP; mock de `hojeSaoPaulo` na T9 aceito.
- A10 Ruling: atalho Sem data = sem `inicio_plan`; Vencidas = etapa em definir/levantamento/andamento/paralisado e `hoje > fim` (no Batimento conta só essas etapas).
- A11 Ruling: testes da T10 buscam o link por nome com regex (contém), não string exata.
- A12 Ruling: T11 atualiza a spec (§8) com os desvios do plano (replaceState no lugar de router.replace; Agenda [início, fim]).
- A13 Ruling: sem `git add -A`; staging explícito dos arquivos da tarefa.

## Tasks
- Task 1: implementer DONE_WITH_CONCERNS 3d2578bc (observações: verificações mais estritas que o brief; semana sem check de segunda — T9 calcula; lock momentâneo no roteiro; sem grant explícito, conta com default do Supabase). Review dispatched (ab755c2321d119f5e, opus).
- Task 1: complete (commits 6020a6c..3d2578b, review clean). Minors adiados p/ revisão final: (1) roteiro casos 7 anon casar 'permission denied for table obras_batimento_' (herança do ciclo); (2) cabeçalho: ACCESS EXCLUSIVE nas 2 tabelas dura o script inteiro se rodar depois de aplicada; (3) teste estático não fixa os esperados dos casos 6-8; (4) regex morto em __tests__/sql-obras-batimento.test.ts:153.
- Task 2: implementer DONE d92a54d1 (a0585e4fcc026d7ce). Review dispatched (a5cb2df17b61648ec, sonnet).
- Task 2: complete (commits 3d2578b..d92a54d, review clean). ⚠️ conferido pelo controller: somaDias/diasDesde devolvem null com entrada nula (tipos.ts:77-91). Minors: vencidaHa calculado também em A programar — a UI (T6) só mostra "venceu há" em Reprogramar (levar na dispatch da T6); assert solto de HOJE no teste "formato"; Number(valor) sem guarda de NaN (numeric do banco, improvável).
- Task 3: implementer DONE 35fb1293 (a19f5f5f9612f85eb). Observações: canceled filtrado na leitura (T4); intervalo sem de/ate exclui OS sem data. Review dispatched (sonnet).
- Task 3: complete (commits d92a54d..35fb129, review clean). ⚠️ conferidos pelo controller: busca = loja, os, equipe canônica e original, pcm e nome do responsável (classificacao.ts:100); ETAPAS_PROGRAMACAO correto (classificacao.ts:7); canceled vai para a leitura (T4, na dispatch). Minors: field_identifier nulo → "Manutenção – OS " (decidir na revisão final); ordenação de scheduled_at por string ISO; de/ate descartados fora de "intervalo" (coerente com a spec).
- Task 4: implementer DONE cd9089c9 (aeafbbe4fbf98bf9c). Atenção: equipes/obras_pessoa sem paginação (pequenas); OS do hub cancelada com field_id some da lista do Field; janela fixa em -03:00. Review dispatched (opus).
- Task 4: complete (commits 35fb129..cd9089c, review clean). ⚠️ para as páginas (T6-T9, levar nas dispatches): createAdminClient só depois de hasSystemAccess (porta falha fechada); ordem `lerAtividadesField(admin, sb, hoje)` (dois SupabaseClient, tipo não pega troca); null de equipes = sem selos; null do Field = "sem dado do Field hoje"; {error} = mensagem de recarregar. Minors adiados: ramo `estavel`/order('id') sem teste; falta travar "sem in(...)" nas remarcações; obras_pessoa/equipes sem paginação (DIVIDAS na T11); console.error nos ramos null (observabilidade) — avaliar na revisão final.
- Task 5: implementer DONE 28fb0271 (ab4ef211b67dfa151). Sem RED separado (teste e código juntos); rótulo "Atalhos" do mockup. Review dispatched (sonnet).
- Task 5: complete (commits cd9089c..28fb027, review clean). Minors: `passa` sem useCallback (inofensivo hoje); contador de "Mais filtros (N)" sem teste; falta teste do atalho ligado habilitado com (0); digitação em input date frágil; sem RED separado (processo).
- Task 6: implementer DONE_WITH_CONCERNS 29c723e3 (a516513828ad7341d). Interfaces novas p/ T7-T9: PainelOs exige prop `hoje`; agendaDaEquipe(todas, equipe, hoje); obrasGrandesParadas(todas, filtradas, hoje); _ui/equipe-os.tsx (selos sem equipe/prestador sem nome) reutilizável; plural() em formato.ts; Quadro não lê equipes nem Field (sem admin). Omitiu "· N sem valor" da faixa. Review dispatched (sonnet).
- Task 6: complete (commits 28fb027..29c723e, review clean). ⚠️ conferido pelo controller: `Responsavel` só renderiza spans (app/obras/_ui/responsavel.tsx), sem interativo dentro do botão; coluna vem de montarOsSpot com hoje (T2). Minors p/ revisão final: regra do texto de prazo duplicada entre _quadro.tsx:464 e painel-os.tsx:634 (reusar situacoes()); SELO/CONTEINER repetidos; painel-os repete o selo laranja de equipe-os; Quadro não passa `inativas` ao PainelOs (DIVIDAS se mantido); falta teste de situacoes() para paralisada com prazo aberto.
- Task 7: implementer DONE 58432719 (aaa66bec56fb3f981). Atenção: só entram equipes com OS na Programação (equipe sem OS nenhuma não aparece como ociosa). Review dispatched (sonnet).
- Task 7: review Approved (a9c24fce60ab5d315). ⚠️ conferido: proximasProgramadas e o "+N" usam a mesma regra (colunaDa === 'programado', ocupacao.ts:11-17 e equipes-obras.ts:48); canceled excluída na leitura (T4).
- Task 7: Ruling (emenda ao plano): a lista de Equipes passa a incluir equipes SEM OS na Programação — universo = equipes MANFAC das OS ∪ equipes ativas do cadastro `equipes` (código canonizado) ∪ equipes MANFAC com atividade do Field na janela; equipe sem OS aparece com R$ 0 e "ociosa hoje" ou "Manutenção/Obra – OS XXX"; equipe inativa nunca é "ociosa hoje" (tom neutro) e, sem OS nem atividade, não é listada; cadastro `null` → universo só de OS/Field — o objetivo da tela (spec §1: "quais equipes estão ociosas") falhava justo no caso mais óbvio (equipe sem nenhuma OS) — custo se errado: linhas a mais na lista (equipes do cadastro sem uso), reversível.
- Task 7: minor (deferred): soma do bloco "Sem equipe definida" refeita com reduce (usar somaValor) — incluído no round por ser trivial; falta teste do filtro "sem equipe definida" escondendo as listas — incluído; hojeFora calculado p/ prestador (inofensivo); teste "inclusive concluída" não prova status (fixture sem status).
- Task 7: fix round 1/5 (3 addressed, 0 open — emenda equipes sem OS; inativa nunca ociosa; somaValor + teste do filtro sem equipe; commits 5843271..f386945). lerEquipesInativas → lerEquipesCadastro ({ativas, inativas}|null).
- Task 7: complete (commits 29c723e..f386945, review clean após emenda). Minor (deferred): teste do filtro "sem equipe definida" não confere o texto da soma.
- Task 8: implementer DONE d115a1d3 (a2b1d5f25ae48508a). Atenção: grupo "Sem equipe definida" nunca tem dados (sem equipe = A programar, fora da grade); com filtro somem linhas só com Field; cores locais (COR_COLUNA não exportado); colSpan de dias seguidos. Review dispatched (sonnet).
- Task 8: complete (commits f386945..d115a1d, review clean). ⚠️ conferido: semEquipe nunca chega à grade (colunaDa manda sem equipe para A programar antes). Minors (deferred): _agenda.tsx reimplementa ehFimDeSemana (importar de agenda.ts); mensagem "bate com estes filtros" sem filtro ligado; teste de porta não afirma que lerBaseSpot não roda; teste do chip frouxo; grupo "Sem equipe definida" sem teste com dado (inalcançável); cores locais (COR_COLUNA não exportado).
- Task 9: implementer DONE 26d993e3 (ae5c5c4100db6573c). Rulings do controller: (1) "Observação inválida." p/ texto não-string — ok; (2) maxLength do navegador conta emoji como 2 — DIVIDAS na T11; (3) colunas na ordem da spec (Conferida/Observação no fim) — spec acima do mockup; (4) page.test.tsx extra p/ porta — ok. Review dispatched (opus).
- Task 9: review Needs fixes (a11bae65d3258b57b): 1 Important — rejeição da Server Action no cliente deixa a caixa presa marcada/desmarcada sem aviso (sem try/catch/finally em alternar e salvarNota). ⚠️ conferidos: (a) T1 tem policy de UPDATE e gatilho before update (revisão da T1: 8 policies e tgtype 23); (b) diasNaEtapa/Vencidas/Sem data das T2/T3; (c) Ruling: "X de N" conta a lista filtrada pela barra — como no mockup — custo baixo; (d) Ruling: "Observação inválida." ratificado.
- Task 9: minor (deferred): rascunho da nota sobrescrito se a pessoa digitar antes da resposta (DIVIDAS); virada de segunda com a página aberta mostra conferências da semana anterior até recarregar (DIVIDAS); maxLength UTF-16 vs pontos de código (DIVIDAS). Incluído no round por ser trivial: mover semanaAtual() para dentro do try em conferirAction.
- Task 9: fix round 1/5 (2 addressed, 0 open — try/catch/finally nas actions do navegador com aviso de falha de conexão; semanaAtual no try; commits 26d993e..aaf9e0f).
- Task 9: complete (commits d115a1d..aaf9e0f, review clean após rodada 1).
- Task 10: implementer DONE 935127a4 (a5e5864fa64fb1975). abas-obras.tsx apagado; .claude/rules/obras.md atualizado. Review dispatched (sonnet).
- Task 10: complete (commits aaf9e0f..935127a, review clean). ⚠️ conferido pelo controller: grep abas-obras/AbasObras em app/ e lib/ vazio. Minors (deferred): teste do Batimento sem clique; desvios do onClick (ctrl+clique, subaba sem query) sem teste; div espaçador; faixa do nível 2 com -mx-6 dentro de max-w-7xl (conferir visualmente).
- Task 11: implementer DONE 539c90dc (a03c463c1d53fd0e5). Review dispatched (sonnet).
- Task 11: complete (commits 935127a..539c90d, review clean). Minors (deferred): itens de DIVIDAS 03/12 telegráficos (sem motivo/consequência); cruzar a dívida do null sem log com a regra de exibição em obras.md.
## Final review
- Final review: dispatched (opus) sobre 6020a6cb..539c90dc
- Final review (a8b8c2fd9d35a10ec): With fixes. Suíte do controller no head 539c90dc: 235 suítes/3067 testes, tsc 0. FKs conferidas em produção (só leitura): activities.order_id→work_orders e technician_id→technicians existem (embed do PostgREST funciona).
- Final review: Ruling: Importante 2 (atividade do Field ligada a OS SPOT descartada gera "ociosa hoje" falso) — passa a contar para a decisão de ociosa em Equipes (rótulo `SPOT – OS XXX no Field`), sem pintar na Agenda; spec §9 ajustada — resolve a contradição §8×§9 a favor do anti-objetivo (nunca "ociosa" falso; a Base vive desatualizada e o descompasso de datas é provável) — se errado, equipe aparece ocupada pelo Field quando o hub diz outra coisa (conservador).
- Final review: Ruling: Menor 6 — filtro de Período não esconde as equipes sem OS em Equipes × obras (os demais filtros continuam escondendo) — "Período: Hoje" é o filtro natural de quem procura equipe parada — custo baixo.
- Final review: Ruling: Menor 10 — "MANFAC" sem número conta como sem equipe (genérico), até o Jose identificar a OS 3299977 — custo: 1 OS em "A programar".
- Final review: Ruling: Menor 5 (cadastro null → inativa com OS pode virar ociosa) e Menor 7 (voltar do navegador com filtro) — DIVIDAS; não corrigir agora — improváveis.
- Final review: fix wave dispatched (opus) com I1, I2, I3 e menores 4, 6, 8, 9, 10, 11, 12 (prazo e fim de semana), 13, 14.
- Final review: fix wave interrompido por falha de rede (ENOTFOUND) com trabalho sem commit; mesmo agente (af5f15dc49b1353a7) retomado para terminar o DIVIDAS, verificar e commitar. SQL do Batimento aplicado pelo Jose em 03/12 (2ª tentativa; a 1ª não gravou) — verificação 9/9 OK conferida pelo controller no banco.
- Final review: fix wave DONE 219b9fe7 (código/testes) + 8a6ebf37 (docs); suíte 236 suítes/3074 ok, tsc 0. Ruling: Agenda mostra 'livre' num dia que só tem atividade SPOT do Field (Equipes mostra ocupada) — fica registrado em DIVIDAS (e), sem segunda onda — cosmético; a OS SPOT aparece pela data do hub quando bate — custo: um 'livre' indevido na grade em dia de descompasso. Re-review dispatched (sonnet).

## Pré-voo (tabelas)

# Pre-flight do plano — Frente 2 Programação (03/12/2026)

Só leitura. Plano e spec lidos inteiros; helpers conferidos no código (`tipos.ts`, `agendamento.ts`, `ler-paginas.ts`, `dialogo.tsx`, `hoje.ts`, `cobrancas/_actions.ts`). 13 achados (A1–A13).

## Pares de tarefas (arquivo ou interface compartilhada)

| A | B | A produz × B consome | Achado |
|---|---|---|---|
| T1 | T9 | tabelas + gatilhos de autoria × `insert`/`upsert` sem autor/hora; 23505; `delete` por semana | ok. Upsert da nota exige policy update + gatilho em update: T1 tem os dois e o caso 10 do roteiro cobre |
| T1 | T11 | `RESUMO 9/9` (migration) e `13/13` (roteiro) × linha do `sql.md` | ok, números batem |
| T2 | T3 | `OsSpot`, `equipeCanonica`, `normalizarBusca`, `semValor` × filtros | ok |
| T2 | existente | `ddmm(iso: string \| null)` em `formato.ts` × `ddmm(iso: string)` já exportado em `app/obras/_lib/agendamento.ts` | **A4**: mesmo nome, assinaturas diferentes; T9 "consome ddmm" sem dizer qual |
| T2 | T4 | `LinhaObraSpot`, `montarOsSpot`, `equipesInativas` × `lerBaseSpot` | ok. Detalhe: `diasDesde` devolve `number\|null` e `vencidaHa: number`; o plano só protege com `fim &&`; o `tsc` da T10 pega, mas escreva `?? 0` |
| T3 | T4 | `LinhaAtividadeField`, `mapearAtividadesField(linhas, Map)` × `lerAtividadesField` | ok (campos `tecnico`/`identificador` normalizados na leitura). Ver **A7** (colunas lidas de `obras_obra`) |
| T3 | T5 | `Filtros`, `lerFiltros`, `filtrosParaQuery`, `contarAtalhos`, `opcoesDosFiltros` × `useFiltros`/`BarraFiltros` | ok. `intervaloDoPeriodo` consta em Consumes e nenhum passo da T5 o usa de forma explícita |
| T3 | T9 | `segundaDaSemana` × actions | ok. Cobertura do fuso: ver **A9** |
| T4 | T6/T7/T8/T9 | `lerBaseSpot`, `lerEquipesInativas`, `lerAtividadesField` × páginas | ok nas assinaturas. Teste da porta só na T7: **A6** |
| T5 | T6–T9 | `useFiltros`/`BarraFiltros` (`passa`, `filtradas`, `contagens`, `ativo`, `extra`) × telas | ok |
| T6 | T7 | `agendaDaEquipe(todas, equipe)` × `montarEquipesObras` (execução/próximas filtradas, até 3 + `maisProximas`) | **A5**: T7 precisa da versão filtrada e do corte em 3; contrato de `agendaDaEquipe` não diz se corta |
| T6 | T8 | `PainelOs`, `Dialogo lateral`, `Coluna` × Agenda | ok |
| T6 | T9 | `PainelOs`, `useFiltros` × Batimento | ok (`inativas` é opcional, Batimento não passa) |
| T6 | T6 (interno) | `obrasGrandesParadas` (spec: só Reprogramar) × situação `sem-equipe` | **A2**: situação inalcançável |
| T7 | T8 | `montarEquipesObras` × `montarAgenda` (mesmos parâmetros; ambos calculam "atividade do dia = primeira + mais", inativa, equipe com OS) | **A5**: bloco de lógica repetido; **A1**: "em execução" (T7, coluna) × células pintadas (T8) divergem em `fim == hoje` |
| T8 | spec §8 | célula = `[início, início+dur−1]` × spec "intervalo início–fim" | **A1** |
| T10 | T5/T9 | `levaFiltros` lê `window.location.search` × estado por `replaceState` (T5); Batimento não herda | ok |
| T10 | T11 | ambas editam `.claude/rules/obras.md` (T10: linha da barra; T11: seção nova no fim) | ok, regiões diferentes; `git add -A app/obras` da T10 é largo (A13) |
| T10 | existente | apaga `abas-obras.tsx`; só `layout.tsx` o referencia (grep confirmado); não há teste dele | ok |

## Coerência interna por tarefa

| Tarefa | Coerência | Achado |
|---|---|---|
| T1 SQL | ok | Casos do roteiro (13) e verificação (9) contam certo; cabeçalho do teste e do SQL batem |
| T2 Regras I | achado | A3 (ordens e `valor/semValor` com corpo só comentado); A4 (`ddmm`); contas das expectativas conferem (fim 12/01, vencidaHa 2, diasNaEtapa 7) |
| T3 Regras II | achado | A3 (teste "cliente, responsável, equipe, etapa e valor" é só comentário); A10 (atalhos não definidos); contas conferem |
| T4 Leitura | achado | A7; A3 (3 `it` sem corpo); janela `-03:00` bate com spec §9 |
| T5 Barra | achado | A3 (último `it` sem corpo) |
| T6 Quadro | achado | A2; A3 (vários corpos só comentário); A5; A6 |
| T7 Equipes | achado | A5; A3 (3 `it` sem corpo); A6 ok (tem teste de porta) |
| T8 Agenda | achado | A1; A3 (`it('grupos na ordem…', () => {})` vazio); A6 (sem teste de porta, usa service role) |
| T9 Batimento | achado | A3 (`it('ordena por valor…', () => {})` vazio); A8; A9; A4 |
| T10 Navegação | achado | A11; A13 |
| T11 Docs | achado | A13 (Step 4 não verifica nada); A12 (registrar desvios da spec) |

## Achados para decisão

**A1 — Agenda × spec × Equipes (mais grave).** T8 "Regras" e "Decisões registradas": célula pinta `início` a `início+dur−1`; spec §8 Agenda diz "intervalo início–fim" e §6 define `fim = fimCalc`. Além do desvio da spec, cria incoerência visível: OS com `hoje == fim` (ex.: início 02/12, dur 1) é "Em execução" no Quadro e conta como "em execução hoje" na T7 (não é ociosa), mas a Agenda não pinta célula nenhuma (último dia pintado foi ontem, fora da janela) e a equipe aparece `livre` hoje.
- Opção A: voltar à spec, pintar `[início, fim]` clampado à janela (1 dia = 2 células; Quadro, Equipes, Agenda e ficha concordam; remove a linha da DIVIDAS).
- Opção B: manter o ruling e acrescentar regra "Em execução com `fim == hoje` pinta hoje" + teste; atualizar spec §8.
- **Recomendo A** (spec é a autoridade, B8 segue aberta e as telas acompanham `derivar` quando ela for decidida). Se o ruling for do Jose, B, mas com a regra extra e a spec corrigida.

**A2 — T6 `obrasGrandesParadas`.** Teste: "grande sem equipe → `'sem-equipe'`"; Step 4: texto `sem equipe definida`. Spec §8: "para cada obra grande em Reprogramar". Pela ordem da §6, OS sem equipe cai em A programar antes de Reprogramar, então `'sem-equipe'` nunca ocorre se só Reprogramar entra.
- Opção A: só Reprogramar, remover `'sem-equipe'`, o caso de teste e o texto (spec).
- Opção B: incluir também A programar grande (estende a spec; destaque laranja já existe nos cartões).
- **Recomendo A.**

**A3 — Testes que não afirmam nada.** `it('…', () => {})` literalmente vazio: T8 "grupos na ordem Equipes, Prestadores, Sem equipe definida"; T9 "ordena por valor (padrão), por início e por dias na etapa". Só nome ou só comentário: T2 ordens (`ordemPorValor`/`ordemPorInicio`), T3 "cliente, responsável, equipe, etapa e valor", T4 (erro nas OS/remarcações, Field erro, equipes inativas), T5 (limpar filtros, Mais filtros), T6 (cartões por valor, ocultar, faixa, obras grandes, tela), T7 (maioria), T8 (Field, `livre`), T9 (tela). Em Jest, `it('nome')` sem função falha ("Missing second argument"); com corpo vazio ou só comentário passa sem afirmar.
- Opção A: acrescentar na seção Global Constraints: "Todo `it` do plano descrito só por nome/comentário deve ser escrito com as asserções descritas; corpo vazio ou sem `expect` é defeito" e, para os dois vazios, escrever os casos no plano.
- Opção B: escrever todos os casos no plano (plano gigante).
- **Recomendo A**, mais os dois vazios com asserções (ex.: grupos `['Equipes','Prestadores','Sem equipe definida']`; ordem por valor/início/dias com 3 OS).

**A4 — `ddmm` duplicado.** `app/obras/_lib/agendamento.ts` já exporta `ddmm(iso: string)`; T2 cria outro em `formato.ts` (aceita nulo, devolve `—`). T9 "consome `ddmm`" sem dizer qual.
- Opção A: `formato.ts` não redefine; usar o existente e tratar nulo no chamador/`intervaloTxt`.
- Opção B: `formato.ts` reexporta/embrulha o existente com nome diferente (`ddmmOuTraco`).
- **Recomendo B** (a spec exige `—` para nulo, usado em cartão e tabela); nomear e dizer no "Produces" qual a T9 usa.

**A5 — Lógica repetida entre T6/T7/T8.** "Em execução por valor, próximas por início (até 3)" aparece em `agendaDaEquipe` (T6) e de novo em `montarEquipesObras` (T7); "atividade do dia = primeira + `mais`", `inativa` e `ociosa/hojeFora` aparecem em T7 e T8. Nenhuma tarefa produz um helper comum. `agendaDaEquipe` não diz se corta em 3.
- Opção A: T3 (`field.ts`) produz `atividadeDoDia(atividades, equipe, dia): { rotulo; mais } | null`; T6 define `agendaDaEquipe(oss, equipe)` sobre a lista recebida, sem cortar, e T7 chama com `todas` e com `todas.filter(passa)`, cortando em 3 por conta própria.
- Opção B: deixar duplicado e pedir ao revisor.
- **Recomendo A** (3 usos reais, regra do projeto pede abstrair).

**A6 — Porta de acesso sem teste em 3 páginas.** Só a T7 testa "sem acesso: estado vazio e service role nem é criado". T8 também cria service role depois da porta (território de autorização, `AGENTS.md` exceção 4) e não tem teste de página; T6 e T9 também não testam a porta.
- Opção A: T8 ganha `agenda-page.test.tsx` igual ao da T7; T6 e T9 ganham um caso "sem acesso → estado vazio e nenhuma leitura".
- Opção B: só T8.
- **Recomendo A** (4 casos curtos, mesmo molde).

**A7 — Constraint Global × T4.** Global: "`obras_obra` é lida só com as colunas `COLUNAS_OBRA`". T4 lê também `obras_obra.select('field_id, modalidade')` para o vínculo do Field (spec §9 prevê o `field_id`).
- Opção A: reescrever a constraint: "…`COLUNAS_OBRA`, e `field_id, modalidade` só no vínculo do Field; nunca `select('*')`".
- **Recomendo A** (é só texto).

**A8 — T9 entrada não confiável.** `salvarNotaAction(obraId, texto)`: teste de id inválido cobre só `conferirAction`/`desconferirAction`; nada testa `texto` não-string (`null`, número), que faria `trim` lançar, contra "nunca lançam". Escrita de dado de cliente (território 3).
- Opção A: acrescentar `typeof texto !== 'string'` → `{ error }` e incluir `salvarNotaAction` no laço de ids inválidos e um caso com `texto` não-string.
- **Recomendo A.**

**A9 — Review Focus 4 supera o que T9 testa.** O foco promete "Batimento no domingo à noite usa a segunda daquela semana, não a da semana UTC seguinte", mas T9 mocka `hojeSaoPaulo` (devolve `2026-12-06`), então o corte UTC×SP não é exercido; T3 testa só `segundaDaSemana` com datas.
- Opção A: ajustar o texto do foco para "a semana vem de `hojeSaoPaulo()` + `segundaDaSemana`" (cada um já testado) ou acrescentar um caso com `jest.useFakeTimers` em `2026-12-07T02:30:00Z` esperando semana `2026-11-30` sem mockar `hojeSaoPaulo`.
- **Recomendo o caso com fake timers** (um teste, fecha o foco).

**A10 — Atalhos sem definição.** Plano não define `Vencidas`, `Sem data`, `Remarcadas 2×+` fora do teste de contagem. `vencidaHa` só é calculado quando `coluna !== null`; no Batimento (etapas relatorio…pendFat) `Vencidas` conta sempre 0.
- Opção A: definir em T3: `vencidas = vencidaHa > 0`; `sem-data = inicio === null`; `remarcadas = remarcacoes >= 2`; `paralisadas = etapa === 'paralisado'`; `sem-equipe = semEquipe`; e anotar que no Batimento `Vencidas` só enxerga as 4 etapas da Programação (ou calcular `vencidaHa` sempre que há `fim`).
- **Recomendo A** com `vencidaHa` calculado sempre que `hoje > fim` e a etapa for anterior a `relatorio`.

**A11 — T10 nomes acessíveis.** Cada item do nível 2 contém rótulo + legenda (+ selo) dentro do `<Link>`; os testes buscam `getByRole('link', { name: 'Programação' })`, `'Agenda'` etc. com string exata, que não casa com "Programação 1 · antes de executar".
- Opção A: legenda e selo com `aria-hidden` (selo com `aria-label`), ou testes com regex de início.
- **Recomendo regex nos testes** (mantém a legenda anunciada) e dizer no Step 3.

**A12 — Desvios da spec só registrados no plano.** (a) `window.history.replaceState` no lugar de `router.replace` (spec §8); (b) Agenda de A1; (c) "próxima programada" = início mais cedo. Os desvios são justificados, mas a spec é a autoridade e ninguém a atualiza.
- Opção A: T11 corrige spec §8 (`router.replace` → `replaceState`, Agenda) no mesmo commit, como o AGENTS.md pede.
- **Recomendo A.**

**A13 — T10/T11 miudezas.** T11 Step 4 roda um teste de SQL "para ver que nada mudou" numa tarefa só de `.md` (não verifica nada); T10 Step 6 usa `git add -A app/obras` (pega qualquer arquivo solto); T11 Step 3 fecha com "mais o que os revisores deixarem", sem conteúdo verificável.
- Opção A: remover o Step 4; trocar por `git add` dos arquivos nomeados; tirar a frase aberta.
- **Recomendo A.**
