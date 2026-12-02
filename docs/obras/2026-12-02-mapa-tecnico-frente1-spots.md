# Mapa técnico da Frente 1 (gestão de SPOTs, "do executado ao faturado"), 02/12/2026

Levantamento **só de leitura** para escrever a spec da Frente 1. Nada foi gravado no banco, nada foi commitado.
Fontes: código do hub antigo (`C:\Users\jguil\claude\wt-obras-fin`, branch `master`), repositório do Financeiro
(`C:\Users\jguil\claude\financeiro`, branch `main`) e o banco de produção `iyytcavcgukfjnjjrerx`, lido só com `SELECT`
(inclusive `pg_proc`, `pg_trigger`, `pg_policies`, `cron.job`) em 02/12/2026. Os números de produção valem para essa data.

Pedido e decisões que esta Frente atende: `docs/cliente/2026-12-01-gestao-spots-pedido-jose.md`,
`docs/cliente/2026-12-01-gestao-spots-retorno-mockup-frente1.md`, `docs/cliente/2026-12-02-gestao-spots-respostas-equipes-prestadores.md`
e o mockup v3 em `docs/obras/mockups/2026-12-01-mockup-frente1-dinheiro.html`.

---

## 0. Os achados que mais mudam a spec (resumo)

1. **`obras_marcar_faturada` só fatura OS em `pendFat`.** OS ligada a uma nota em qualquer outra etapa é "pulada", e a
   pulada **não volta a ser tentada**: `fin_fat_registrar_obras` grava `obras_baixadas_em` mesmo assim. Em produção já
   houve 3 puladas em 64 baixas (OS em andamento, paralisado e cancelado). Ligar a nota da D1000 pelo pedido a uma OS que
   ainda está em `aprovarOS`/`fecharOS` deixaria a OS sem faturar e sem alarme. Hoje há **28 OS D1000 em `aprovarOS`**.
2. **A ligação nota → OS acontece no Financeiro, na criação da nota** (`lib/faturamento/montar-notas.ts`), por chamado
   (= `obras_obra.os`) ou por loja + valor (só OS em `pendFat`). **Não existe ligação por pedido.** Das 58 notas
   "Spot D1000" de produção, **27 estão sem nenhuma OS ligada**, e nenhuma ligação foi feita por loja + valor (só por chamado).
   Ligar pelo pedido é mudança **no repositório do Financeiro** (e provavelmente no check `fin_fat_nota_obras_forma_check`).
3. **Pedido não é 1 para 1 com OS.** 19 pedidos já gravados em `fat_pedido` cobrem mais de uma OS; no consolidado da
   Profarma, 77 dos 227 pedidos têm mais de uma OS. Nota de várias OS SPOT exige a parte de cada OS e a soma igual ao valor
   da nota (trava do Financeiro `045`), senão não aprova. `fat_pedido` às vezes é lista ("4503245122, 4503297999").
4. **O hub não tem como gravar `fat_pedido` pela via com histórico.** `obras_aplicar_alteracao` recusa a coluna (lista
   fechada), e `obras_historico_campo_check` não tem campo para pedido. Gravar o pedido pela conferência pede **schema novo**
   (RPC ou ampliação da RPC + check do histórico) — território de dinheiro, pede o ok do João.
5. **O consolidado da Profarma de 05/11 é um relatório de pagamentos:** 100% das 1.873 linhas já têm NF e data de
   PAGAMENTO; só 477 linhas têm número de OS de 7 dígitos (as outras dizem EXTRA, SPOT, CONTRATO, PROJETO, SEM OS, N/A).
   O cenário "pedido antes da nota" depende de uma versão do consolidado com pedidos ainda não faturados (o Jose disse
   que dá para pedir "os 2 cenários").
6. **O Relatório de Interações tem 1,57 MB;** Server Action aceita 1 MB por padrão (Next 16). Ou sobe direto ao Storage
   pelo navegador (padrão do hub) ou muda `serverActions.bodySizeLimit`.
7. **No desk, a data da ação não tem hora** e 538 chamados têm "Aguardando Aprovação" no mesmo dia da última aprovação.
   A ordem tem que vir da coluna **Sequência** (única por chamado, sempre preenchida); a ordem das linhas não bate com a
   Sequência em 317 chamados. As 2 últimas linhas da planilha são rodapé.
8. **Não há tabela que sirva para as cobranças:** `obras_envio` e `obras_destinatario` são por obra (`obra_id not null`),
   com tipos fechados por check. Extrato semanal por cliente, resumo diário e semanal pedem tabelas novas (contatos e envios).
9. **Não há ambiente de teste do Obras nem redirecionamento de e-mail.** Rodar local com as variáveis de produção grava
   em produção e manda e-mail de verdade. O "ensaio" das 2 semanas precisa ser código (há precedente no Financeiro).
10. **Gabriel:** 1 conta `gabriel*` tem slug `obras` (e `dashboard-manutencao`), não é admin, não tem papel no Financeiro e
    o último login foi em 14/10/2026. A fila dele funciona só com o slug `obras`; restringir a ele exige um papel que hoje não existe.

---

## 1. Etapas e marcos

### 1.1 Colunas de `public.obras_obra` que sustentam etapa, marcos e dinheiro

| Coluna | Tipo | Observação |
|---|---|---|
| `etapa` | text not null, default `'definir'` | check `obras_obra_etapa_check`: `definir, levantamento, andamento, paralisado, relatorio, aprovarOS, fecharOS, pendFat, faturado, cancelado` |
| `desde_etapa` | date | "parada na etapa desde"; zera a cada troca (`_actions.ts:409`) |
| `etapa_por` / `etapa_em` | text / timestamptz | quem e quando trocou (e-mail do usuário, ou `financeiro@hub`, ou `carga-…` nas cargas por SQL) |
| `atualizacao` | date | dia da última mudança |
| `os_aprovada` | boolean not null default false | satélite de `aprovacao` (trio R7) |
| `aprovacao` | date | **a coluna que manda** na aprovação da OS (`_actions.ts:163-170`) |
| `marco_os_aprov` | date | satélite do trio; nunca é gravado pela troca de etapa |
| `marco_exec_fim`, `marco_relatorio`, `marco_fechou_os`, `marco_liberou_fat`, `marco_faturou` | date | marcos da esteira |
| `fat_nfse` | text | NFS-e; no SPOT é **lista** separada por vírgula ("735, 812") |
| `fat_pedido` | text | pedido de compra; pode ser lista |
| `fat_folhas` | text | folhas (DPSP) |
| `fat_enviado_em/por/obs/etapa_anterior` | timestamptz/text | "Enviar para faturamento" (clientes fora DPSP/D1000) |
| `analista_cliente` | text | analista do cliente (texto livre; 689 SPOT preenchidas, **6 valores distintos**) |
| `valor` | numeric | valor receita da OS |
| `cliente` | text | vem do Field (`DPSP`, `D1000`, …) |
| `os` | text | número da OS; **índice único** `obras_obra_os_uniq` (parcial, `os is not null`) |
| `loja` | text | vem do Field |
| `modalidade` | text not null default `'spot'` | `spot` / `obra` |

Não existe coluna de "quem tem a vez". O dono por etapa está só no código: `CICLO` em `app/obras/_lib/tipos.ts:167-176`
(campo `dono`): `aprovarOS` → "Cliente", `fecharOS` → "Responsável da obra", `pendFat` → "Cliente". A Frente 1 decidiu
outra coisa (Gabriel em `aprovarOS` e `pendFat`, COP em `fecharOS`); a spec precisa dizer se muda o `CICLO` ou cria um mapa próprio.

**Estado de produção (SPOT) em 02/12/2026:**

| Etapa | DPSP | D1000 | Total R$ |
|---|---|---|---|
| `aprovarOS` | 40 OS, R$ 70.843 (só 1 com `aprovacao`) | 28 OS, R$ 6.024 (**18 já com `aprovacao`**) | 76.867 |
| `fecharOS` | 6 OS, R$ 12.792 | 1 OS, R$ 14.133 | 26.925 |
| `pendFat` | 206 OS, R$ 504.866 (192 com `marco_fechou_os`) | 43 OS, R$ 81.445 (**0 com `fat_pedido`**) | 586.311 |
| **Soma** | | | **R$ 690.103** (bate com o "R$ 690 mil" do mockup) |

Observações que entram na spec:
- 18 OS D1000 estão em `aprovarOS` **já aprovadas** (aprovadas antes de chegar lá; o auto-avanço só dispara quando não
  havia aprovação, `_actions.ts:775-776`). A fila "esperando aprovação" não pode olhar só a etapa.
- 7 OS têm o trio divergente (`os_aprovada = true` com `aprovacao` nula), herança de carga antiga.
- `marco_liberou_fat` é nulo em **todas** as OS em `pendFat` de DPSP/D1000: para esses clientes o marco só é carimbado
  quando a OS sai de `pendFat` (vira `faturado`). Não há registro hoje da data de liberação desses dois clientes.
- Faturamento parcial SPOT: 2 OS têm linha "faturamento parcial"; o "não faturado" de uma OS em `pendFat` é
  `valor − obras_spot_faturado_centavos(obra)`, não o `valor` inteiro.

### 1.2 Como a ficha grava (`app/obras/obra/[id]/_actions.ts`)

- **Receita de toda action** (`abrirSessao`, linhas 97-107): `createClient()` → `auth.getUser()` →
  `hasSystemAccess(supabase, email, 'obras') !== true` → erro. Nunca `throw`; devolve `{ error }`/`{ success }`.
- **`colunasDoCampo`** (131-137): o campo de tela `os_aprovada_em` vira 3 colunas (`aprovacao`, `os_aprovada`, `marco_os_aprov`).
- **`PASSOS_MARCO`** (265-270): `relatorio → marco_relatorio`, `fecharOS → marco_fechou_os`, `pendFat → marco_liberou_fat`,
  `faturado → marco_faturou`. `aprovarOS` fica de fora de propósito (decisão de 21/09).
- **`calcularMarcosDaEsteira(obra, novaEtapa, hoje, dataFechamentoOS?)`** (308-338), função pura, pelo estado final:
  marco de passo anterior à nova etapa recebe hoje **só se nulo**; de passo igual ou posterior vira nulo;
  `marco_faturou` só existe em `faturado`; `marco_exec_fim` recebe hoje se a nova etapa é pós-campo.
  `dataFechamentoOS` substitui hoje só no carimbo de `marco_fechou_os`.
- **`mudarEtapaAction(obraId, etapa, dataFechamentoOS?)`** (349-421): recusa obra cancelada e "pendFat → pendFat" com
  `marco_liberou_fat`; valida a data de fechamento (`validarDataFechamentoOS`, só quando esta troca carimba
  `marco_fechou_os` a partir de nulo e a nova etapa é depois de `fecharOS`); monta as linhas de histórico (bloco
  `Esteira`) e grava **etapa + marcos + `desde_etapa` + `atualizacao` + `etapa_por` + `etapa_em` numa chamada só** de
  `gravarComHistorico`. Em `pendFat` com data informada, `desde_etapa` = data de fechamento. **Sem trava por papel.**
- **`corrigirDataFechamentoAction`** (429-476): corrige `marco_fechou_os` já gravado (e `desde_etapa` junto, se a espera
  começou nele).
- **`salvarAutorizacaoAction(obraId, dados, versao)`** (750-808): grava origem, liberado por/em e `os_aprovada_em`;
  exige a versão do bloco (`versaoDoBloco`, conflito de edição). **Se a obra está em `aprovarOS` sem aprovação e passa a
  ter uma, avança sozinha para `fecharOS`** com os marcos de `calcularMarcosDaEsteira(obra, 'fecharOS', hoje)`.
  É o caminho natural para "registrar a aprovação da D1000 que chegou por e-mail", mas pede o formulário inteiro
  (`DadosAutorizacao`) e a versão; uma action própria da fila deve reaproveitar `rascunhoAutorizacao` (173-213) em vez de duplicar.
- **`enviarParaFaturamentoAction`** (1135-1157): chama a RPC `obras_enviar_para_faturamento` (ver 2.1).
- A sincronização do Field **não toca** etapa nem marcos (`app/obras/sincronizar/_sincronizacao.ts:384-410` só escreve
  `os, loja, cliente, descricao, fonte, field_id`).

### 1.3 `gravarComHistorico` e a tabela de histórico

- `app/obras/_lib/historico.ts:228-255`. Antes da rede, **lança** se uma coluna rastreada estiver em `campos` sem a linha
  correspondente (`COLUNA_PARA_CAMPO`, 178-202; olha presença, não mudança). Depois chama a RPC
  `obras_aplicar_alteracao(p_obra_id uuid, p_campos jsonb, p_linhas jsonb)`; erro da RPC vira `{ error }`.
- `linhasDeAlteracao(antes, depois, bloco)` (129-163) gera uma linha por campo que mudou, com `de`/`para` já formatados
  (data dd/mm/aaaa, etapa pelo nome de tela, valor em R$). `motivo` só é preenchido em `inicio_plan`, mas a RPC aceita
  `motivo` em qualquer linha (é onde caberia "fonte: relatório do desk de 02/12").
- **RPC `obras_aplicar_alteracao`** (security invoker, execute para `authenticated` e `service_role`): exige
  `obras_has_access()` e e-mail no JWT; **lista fechada de colunas** (`v_colunas_validas`): `pcm, equipe, prioridade,
  inicio_plan, duracao, liberado_por, liberado_em, aprovacao, os_aprovada, marco_os_aprov, tipo, valor, origem,
  analista_cliente, mau_uso, etapa, desde_etapa, etapa_por, etapa_em, atualizacao, marco_*, bloqueio, pendencia,
  pend_resp, pend_prazo, prox_acao, inicio_real, fim_real, nao_andou_seguidos, bloqueada_dias, cancelado_*,
  diario_agendado_*, modalidade`. **Não aceita `fat_pedido`, `fat_nfse`, `fat_folhas`.** `quem` do histórico = e-mail do JWT.
- **Tabela `public.obras_historico`**: `id uuid`, `obra_id uuid not null` (FK cascade), `bloco text not null`,
  `campo text not null`, `de text`, `para text`, `motivo text`, `quem text not null`, `created_at timestamptz default now()`,
  `seq bigint` (desempate). Checks:
  - `obras_historico_bloco_check`: `Triagem, Autorização, Identificação, Cronograma, Esteira, Cancelamento, Agendamento, Classificação`.
  - `obras_historico_campo_check`: `pcm, equipe, prioridade, inicio_plan, duracao, liberado_por, liberado_em,
    os_aprovada_em, tipo, valor, origem, analista_cliente, mau_uso, etapa, marco_exec_fim, marco_relatorio,
    marco_fechou_os, marco_liberou_fat, marco_faturou, diario_agendado_ate, modalidade, 'faturamento parcial'`.
    O tipo `CampoHistorico` do app (`historico.ts:25-46`) **não** tem `'faturamento parcial'` (só o banco grava).
  - RLS: `obras historico leitura` (select, `obras_has_access()`) e `obras historico escrita` (insert, `obras_has_access()`
    e `quem` = e-mail do JWT). Sem update/delete para `authenticated`: só inserção. Service role/postgres grava `quem` livre.
  - Precedente de ampliar o check com guarda de estado: `sdd-sql-obras-spot-financeiro.sql` (aborta se o check não estiver como esperado).

### 1.4 Gatilhos em `obras_obra` (produção)

| Gatilho | Quando | O que faz |
|---|---|---|
| `obras_obra_touch_updated_at` | before update | `updated_at` |
| `obras_obra_cancelar_envio_faturamento` | before update of `etapa` | etapa muda para algo ≠ `pendFat` → zera os 4 `fat_enviado_*` |
| `obras_obra_transicao_cancelamento` | before update of `etapa`, `cancelado_*` | coerência do cancelamento |
| `obras_obra_parametros_guarda` | before insert/update dos parâmetros da OBRA | só admin |
| `obras_obra_valor_guarda` | before update of `valor` | **só para modalidade `obra`**: com JWT, só admin muda valor. No SPOT, qualquer usuário do Obras muda o valor |
| `obras_obra_delete_guarda` | before delete | guarda de exclusão |

Check `obras_obra_cancelamento_coerente`: cancelamento só a partir de `definir, levantamento, andamento, paralisado`.

**Exposição existente (não é desta Frente, mas é dinheiro):** a policy `obras access` em `obras_obra` é `ALL` para
`authenticated` com `obras_has_access()`, e há grant de UPDATE em todas as colunas. Qualquer usuário do Obras consegue,
pelo PostgREST do navegador, gravar `etapa`, `fat_nfse`, `fat_pedido` ou marcos **sem histórico**. O código novo deve
gravar por RPC; a brecha em si é candidata a `docs/DIVIDAS.md`.

---

## 2. Faturamento (território de dinheiro)

### 2.1 As quatro funções do hub (corpos lidos de `pg_proc`)

| Função | Execute | Quem chama | O que faz |
|---|---|---|---|
| `obras_marcar_faturada(p_obras uuid[], p_nfse text, p_pedido text, p_folhas text, p_data date, p_quem text) returns jsonb` | **só `service_role`** | Financeiro, rodada de entrega (`criarPortaObras`, `lib/faturamento/repositorio-entrega.ts:96-107`, `p_quem = 'financeiro@hub'`) | Por OS, com `for update`: **se a etapa não é `pendFat`, pula** (`puladas`). SPOT com valor: acrescenta a NFS-e à lista `fat_nfse` sem repetir; se `obras_spot_faturado_centavos < valor`, fica em `pendFat` (parcial, linha "faturamento parcial", pedido/folhas = último não vazio). Senão: `etapa = faturado`, `desde_etapa = p_data`, marcos anteriores só se nulos, `marco_faturou = p_data`, `fat_*`. Histórico em `obras_historico` (bloco `Esteira`, motivo "NFS-e … · Pedido … · Folha(s) …"). Devolve `{marcadas, puladas, parciais}` |
| `obras_desmarcar_faturada(p_obras uuid[], p_nfse text, p_quem text) returns jsonb` | só `service_role` | Financeiro, quando a NFS-e foi cancelada no Omie (`devolverObras`, `entregar.ts:107-114`) | Pula OS que não está em `faturado` com aquela NFS-e (OBRA) ou fora de `faturado/pendFat` sem a NFS-e na lista (SPOT). SPOT ainda coberto ou em `pendFat`: só tira a nota da lista. Senão volta para `pendFat`, zera `marco_liberou_fat` e `marco_faturou`; motivo "NFS-e … cancelada no Omie" |
| `obras_enviar_para_faturamento(p_obra_id uuid, p_obs text) returns jsonb` | `authenticated`, `service_role` | hub, botão "Enviar para faturamento" da ficha (`_actions.ts:1135`) | Exige `obras_has_access()` e e-mail do JWT; recusa cancelada, faturada, já enviada, sem cliente e **`DPSP`/`D1000` ("cliente libera por e-mail")**. Põe em `pendFat`, `marco_liberou_fat = hoje`, carimba `fat_enviado_*`. Regra repetida no app em `app/obras/_lib/faturamento-liberado.ts` |
| `obras_devolver_faturamento(p_obra_id uuid, p_motivo text, p_quem text) returns jsonb` | só `service_role` | Financeiro, `devolverObraLiberadaAction` (`lib/faturamento/actions.ts:1132`), só em `FIN_AMBIENTE = producao` | Exige `fat_enviado_em` e `pendFat`; volta à etapa anterior (padrão `fecharOS`), zera `marco_liberou_fat` e `fat_enviado_*`; motivo "Devolvida pelo financeiro: …" |

Observação de guarda: `obras_enviar_para_faturamento` e `obras_aplicar_alteracao` usam `if not public.obras_has_access()`.
Hoje não falha aberto porque `obras_has_access()` é `exists() or exists()` (nunca nulo), mas é o mesmo formato da guarda
que já falhou aberto com NULL (AGENTS.md). Função nova deve usar `is not true`.

Funções auxiliares: `obras_spot_faturado_centavos(p_obra)` (definer, só `service_role`): soma das partes das notas
`producao` em `autorizada/enviada` não devolvidas (parte nula = total da nota) + `obras_nota_externa`.
`obras_reais_txt(bigint)` formata R$.

### 2.2 `fin_fat_nota_obras` (Financeiro, mesmo banco)

- Colunas: `nota_id uuid not null` (FK `fin_fat_notas`, cascade), `obra_id uuid not null`, `os text`, `loja text`,
  `valor_centavos bigint` (a parte da OS; nula = total da nota), `etapa text` (etapa no momento da ligação), `forma text not null`.
- PK `(nota_id, obra_id)`; check `fin_fat_nota_obras_forma_check`: `chamado | loja_valor | manual`. Índice `fin_fat_nota_obras_obra_idx`.
- **Sem FK para `obras_obra`** (padrão do Financeiro) e sem gatilho.
- RLS: só select para quem tem papel `diretor` ou `financeiro` (`financeiro_tem_papel`). O hub lê por
  `obras_fin_notas(p_obra)` (definer; no SPOT qualquer usuário do Obras vê, via `obras_pode_ver_valores`), **uma obra por
  chamada** — um painel de muitas OS faria N chamadas ou precisaria de leitura nova/service role.
- Em produção: 96 ligações, **todas `forma = 'chamado'`**.
- **Quem grava e quando:** `fin_fat_salvar_nota` (SQL do Financeiro, versão atual no `045_fin_fat_spot_parcial.sql`,
  cópia da `041`), chamado pelo Financeiro ao **criar a nota** (colar a liberação, ler o e-mail pela IA ou faturar da fila
  de liberadas). Depois, ao aprovar, `fin_fat_conferir_e_congelar` confere as travas (2.4).

### 2.3 Como o Financeiro liga a nota à OS hoje

`lib/faturamento/montar-notas.ts`, `montarNotas` (39-115), alimentado por `montarComCadastro` (`actions.ts:265-288`):

1. **Por chamado** (66-76): cada chamado da nota é procurado em `obras_obra.os` (`obrasPorChamado`, `actions.ts:244-256`,
   service role, **sem filtro de etapa**; OS SPOT sem saldo fica de fora). Forma `chamado`.
2. **Por loja + valor** (77-91), só se a nota não tem chamado e tem uma loja: candidatas = OS em `pendFat`
   (`lib/faturamento/obras-pendentes.ts:13`) com a mesma loja normalizada e o mesmo valor; liga só se houver exatamente
   uma. Forma `loja_valor`. Nunca aconteceu em produção.
3. **Manual**: a equipe liga a OS na tela da nota; a fila de liberadas (`faturarObraLiberadaAction`, `actions.ts:1067`)
   usa forma `manual` com `exigir_obra_livre`.
4. Nota de uma OS SPOT só: a parte é o total da nota (96-98).

Notas em produção (por tipo de lote):

| Tipo | Natureza | Notas | Com OS ligada | Com pedido | Com chamado |
|---|---|---|---|---|---|
| Spot DPSP | spot | 36 enviadas + 1 cancelada | 34 | todas (4500…) | todas |
| Spot D1000 | spot | 58 enviadas | **31** | todas (4503…) | 39 |
| Mensal D1000 | mensal | 52 | 0 | todas (4503…) | 0 |
| Mensal DPSP | mensal | 24 | 0 | 0 | 0 |

**IA que lê a liberação (`origem_ia`):** `lib/faturamento/leitura-email.ts` (`processarLeitura`, linha 137; SDK
`@anthropic-ai/sdk`, chave `ANTHROPIC_API_KEY`, linha 145), prompt e esquema em `lib/faturamento/email/ia.ts` (regras por
cliente nas linhas 144-149: "Spot D1000: tabela no CORPO do e-mail … Uma nota por pedido. Não há chamado: as lojas vão em
`lojas`"), conversão para notas em `lib/faturamento/email/para-notas.ts` (`resultadoParaNotas`; `origemIa`,
`observacaoIa`, `cidadeLida`), gravação de `origem_ia` por `fin_fat_anotar_origem_ia` (`actions.ts:516-517`). Os e-mails
ficam no bucket `financeiro-liberacoes`.

**Onde caberia ligar pelo pedido (`fin_fat_notas.pedido`):** no `montarNotas`, um terceiro caminho quando a nota não traz
chamado (ou não achou OS pelo chamado): OS cujo `fat_pedido` (separado por vírgula) contém `c.pedido`. Pontos que a spec
precisa decidir:
- Filtrar só OS em `pendFat` (como o caminho loja + valor) para não cair no "pulada para sempre" do item 2.1; ou mudar
  `obras_marcar_faturada` para aceitar outras etapas (mudança de regra de dinheiro).
- Forma nova (`pedido`) exige alterar o check `fin_fat_nota_obras_forma_check` (migration do Financeiro, próxima seria
  `055_…` em `supabase/hub-install/`) e o tipo `ObraLigada["forma"]`; ou reaproveitar `manual` (perde a rastreabilidade).
- Pedido com várias OS: com mais de uma OS SPOT a parte de cada uma tem que ser informada e somar o valor da nota (2.4),
  senão a nota não aprova. Isso protege, mas trava a nota se a soma das OS do pedido ≠ valor da nota.
- O índice `fin_fat_notas_pedido_idx (ambiente, pedido)` existe; `obras_obra.fat_pedido` não tem índice (744 linhas, irrelevante).

### 2.4 Travas que já existem (não podem ser contornadas)

No banco (Financeiro):
- **Obra já em outra nota:** `fin_fat_obra_livre(obra, ignorar_nota)`; SPOT com valor só entra enquanto
  `fin_fat_saldo_spot > 0` (valor − partes das notas não canceladas, **rascunho conta** − notas externas); demais, nenhuma
  outra nota viva. Usada em `fin_fat_conferir_e_congelar` e, com `pg_advisory_xact_lock('fin_fat_obra_livre:'||obra)`,
  na fila de liberadas.
- **Soma das partes** (`045`, `fin_fat_conferir_e_congelar`): nota com mais de uma OS e ao menos uma SPOT exige
  `valor_centavos > 0` em cada OS e soma = `valor_total_centavos`.
- **Pedido:** mesmo pedido com CNPJs diferentes no lote é recusado; pedido já em outra nota viva exige confirmação de
  duplicidade (`duplicidade_confirmada_em`); NFS-e já existente no Omie (`omie_duplicada`) também.
- **Nota de spot sem OS:** com chamado e sem OS ligada, só aprova depois de "Conferi as OS" (`obras_conferidas_em`).

Na entrega (`lib/faturamento/entregar.ts`):
- `baixarObras` (97-105) só chama `obras_marcar_faturada` em `FIN_AMBIENTE = producao`; em teste registra sem tocar no hub.
- Nota sem número de NFS-e não baixa nem devolve obra (165-167).
- `fin_fat_pegar_entregas` trava a nota por 10 min (`for update skip locked`); devolução só para nota `cancelada` com
  `obras_baixadas_em` e sem `obras_devolvidas_em`.
- `fin_fat_registrar_obras` grava `obras_baixadas_em` **mesmo com puladas** e o texto vai para `fin_fat_eventos`
  ("puladas (fora da etapa esperada): <OS> em andamento").

No hub: `obras_marcar_faturada` só em `pendFat`, `for update`; NFS-e repetida não duplica histórico; valor de OBRA só por
admin (`obras_obra_valor_guarda`); `obras_nota_externa` só admin insere/apaga.

### 2.5 O que as cargas manuais já fizeram (precedente)

- `docs/obras/2026-11-05-faturadas-profarma-consolidado.sql`: gravou direto `etapa = faturado`, `fat_nfse`, `fat_pedido`,
  `marco_faturou` (= emissão no Omie) para 41 OS, com guarda `etapa = 'pendFat' and fat_nfse is null and fat_pedido is null
  and valor = <planilha>` e `row_count = 1`, senão aborta tudo. Não criou `fin_fat_nota_obras`. Conferido no Omie antes.
- `docs/obras/2026-11-06-faturadas-profarma-aprovar-os.sql`: corrigiu as 21 OS da mesma planilha que estavam em
  `aprovarOS` (a carga de 05/11 só olhou `pendFat`; memória do projeto: conferir **todas as etapas exceto faturado** e fechar a conta).
- `docs/obras/2026-11-10-faturadas-profarma-operacao.sql`: linhas "SEM OS/VISA/EMERGENCIAL" casadas por loja + valor + escopo.

---

## 3. E-mail e comunicação

### 3.1 Tabelas existentes

- **`obras_destinatario`**: `id`, `obra_id uuid not null` (FK cascade), `email text not null`, `nome`, `funcao`, `lado`
  (check `cliente | interno`), `tipos text[] not null` (check `<@ {diario, semanal, mensal, imediato}`), `ativo bool`.
  RLS: select com `obras_has_access()`; insert/update/delete só `obras_is_admin()`. Produção: 3 linhas, 2 obras.
- **`obras_envio`**: `id`, `obra_id uuid not null`, `tipo` (check `diario, ata, imediata, semanal, mensal, fase, entrega,
  faseamento`), `referencia date`, `rdo_id`, `lado`, `enviado_por` (gatilho `obras_envio_autor` = e-mail do JWT, imutável),
  `enviado_em`, `destinatarios text[]`, `resultado` (`ok | falha`), `detalhe`, `registro_id`, `semanal_id`,
  `relatorio_id`, `fase_revisao_id`. Gatilho `obras_envio_guarda`: com JWT, só engenheiro da obra ou admin (faseamento:
  coordenador); **sem JWT (cron/service role) passa**. RLS: select/insert com `obras_has_access()`. Produção: 7 linhas, 1 obra.
- **`obras_cliente_pessoa`** (organograma da OBRA): `obra_id not null`, `nome`, `cargo`, `email`, `ordem`; só admin grava. 1 linha.
- **`obras_pessoa`** (diretório interno usado pelo diário e tarefas): `chave, nome, iniciais, area, funcao, fone, email`,
  RLS `obras access` ALL. Tem dado pessoal.
- Nenhuma delas serve para "contatos do cliente por cliente/analista" nem para envio sem obra. Para a Frente 1: tabela
  nova de contatos (chave natural possível: `cliente` + `analista_cliente`, que tem 6 valores no SPOT) e tabela nova de
  envios das cobranças (com modo ensaio, destinatários efetivos e itens cobrados).

### 3.2 A aba Comunicação (`app/obras/obras/[id]/comunicacao/`)

Só modalidade OBRA. `page.tsx` (permissão: admin ou slug `obras`; enviar = admin ou engenheiro da obra), linha do tempo
(`_regras.ts`, `_linha-do-tempo.tsx`), ata, semanal, relatório de período, comunicação imediata. As actions chamam
`enviarEmail` e registram em `obras_envio`: `comunicacao/_actions.ts:179/183`, `ata` 206, `imediata` 279;
`comunicacao/semanal/_actions.ts:217`; `comunicacao/relatorio/[tipo]/[referencia]/_actions.ts:241`;
`diario/_actions.ts:563`; `faseamento/_actions.ts:289`; portal `app/portal-obra/(obra)/_lib/aviso-mensagem.ts:52`.

### 3.3 Como o hub manda e-mail

- **Provedor:** SMTP da Locaweb via `nodemailer` (`10.0.10`). Função única: `enviarEmail({para, assunto, html, texto, anexos})`
  em `app/obras/obras/_lib/enviar.ts`: um e-mail por destinatário (ninguém vê a lista), timeout 15 s, devolve
  `{ok, aceitos, falhas}` com só o código do erro SMTP; variável faltando → todos falham sem tentar.
- **Variáveis (só nomes):** `SMTP_HOST`, `SMTP_PORTA` (465 = TLS direto), `SMTP_USUARIO`, `SMTP_SENHA`, `SMTP_REMETENTE`
  (mesmas do Compras). Outras do módulo: `OBRAS_CRON_SECRET`, `OBRAS_RELATORIO_SEM_ENVIO`, `FIELD_API_KEY`,
  `OPENAI_API_KEY`, `OPENAI_MODEL`, `PORTAL_OBRA_SEGREDO`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SITE_URL`.
  Tabela das variáveis: `docs/infra/variaveis-e-deploy.md` (variável nova vai lá e no `.env.local.example`).
- IA no hub, se o resumo executivo usar: `pedirAoModelo` em `app/obras/obras/_lib/ia-semanal.ts:21` (OpenAI Responses API).
- **Redirecionamento/teste fora da produção: não existe no hub.** O que há:
  - `app/api/obras/relatorio-diario/route.ts`: corpo `{"previa":true}` devolve o PNG sem enviar; `{"somentePara":"<e-mail
    da lista>"}` manda a uma pessoa só (recusa e-mail fora da lista, linha 124); `OBRAS_RELATORIO_SEM_ENVIO` tira pessoas
    da lista (`lerSemEnvio`, `_email.ts:47`).
  - Precedente de "ensaio" no Financeiro: em `FIN_AMBIENTE = teste` o e-mail vai só a quem criou, com "[TESTE] " no
    assunto (`financeiro/lib/faturamento/enviar.ts:95`).

### 3.4 Envio agendado hoje (`cron.job`)

Jobs do Obras (todos `net.http_post` com `Authorization: Bearer` + segredo `OBRAS_CRON_SECRET` lido de `vault.decrypted_secrets`):

| Job | Agenda (UTC) | Destino | Timeout |
|---|---|---|---|
| `obras-field-incremental` | `*/5 * * * *` | `POST /api/obras/sincronizar` `{"tipo":"incremental"}` | 5 s |
| `obras-field-completa` | `2 6 * * *` | idem `{"tipo":"completa"}` | 5 s |
| `obras-relatorio-diario` | `1 11 * * *` (08:01 BRT) | `POST /api/obras/relatorio-diario` `{}` | 180 s |
| `hub-limpar-historicos-execucao` | `41 7 * * *` | `select public.hub_limpar_historicos_execucao()` | — |

- **Padrão de rota chamada pelo cron:** `app/api/obras/relatorio-diario/route.ts` — `runtime = 'nodejs'`,
  `maxDuration = 180`, segredo conferido por `autorizacaoDoCronValida` (`app/api/obras/sincronizar/route.ts:17`,
  `timingSafeEqual` sobre hash), leitura com `createAdminClient()` (`lib/supabase/admin.ts:4`), destinatários = slug
  `obras` com `has_access` + administradores, menos `OBRAS_RELATORIO_SEM_ENVIO`; falha de leitura → ninguém recebe;
  falha de envio → 1 nova tentativa após 60 s. **Registro só em `net._http_response` (some em ~6 h)** — a Frente 1 precisa
  de tabela de envios própria.
- Armadilhas registradas (`.claude/rules/obras.md`): manter minutos de folga entre jobs (colisão das 06:05 deixou a
  completa sem rodar 4 dias); `origem = 'agendada'` não prova que o cron rodou.
- Outros apps têm jobs no mesmo banco (Financeiro, Compras, Almox, Cockpit); agendas já ocupadas aos minutos 0, 2, 5, 17,
  37, 41, 47, 52 etc. Escolher minuto livre.
- **E-mail do diário (RDO):** não é agendado. Sai na validação do diário da OBRA (`app/obras/obras/[id]/diario/_actions.ts`,
  ~500-597): lê destinatários por lado em `obras_destinatario`, monta com `montarEmailDiario`, envia com `enviarEmail`,
  grava uma linha por lado em `obras_envio` (tipo `diario`) e marca o RDO como `enviado` se o cliente recebeu.
- **Sofia** tem um job escrito e não aplicado (`sofia-alertas-diarios`), padrão igual.

---

## 4. Acesso

- **Porteiro do módulo:** `middleware.ts:96-101` (`isObrasPage` → `hasSystemAccess(supabase, email, 'obras')`, senão
  redireciona ao `/dashboard`); matcher `'/obras/:path*'` (linha 120). Em Next 16 `middleware.ts` está **depreciado e
  renomeado para `proxy.ts`** (funciona igual; não é desta Frente).
- **`hasSystemAccess`** (`lib/auth/systemAccess.ts:4-31`): admin (`isAdmin`, `lib/auth/roles.ts:42`) passa; senão
  `hub_system_access.has_access === true` para o slug; erro de leitura lança (nunca vira acesso).
- **Cada página repete** a checagem (ex.: `app/obras/base/page.tsx:30`, `app/obras/painel/page.tsx:35`) e **cada action**
  também (`abrirSessao`, `!== true`). No banco: `obras_has_access()` (admin **ou** slug `obras`), `obras_is_admin()`
  (`hub_user_roles.nivel = 'administrador'`), `hub_tem_acesso_sistema(slug)`.
- **Papel por pessoa no Obras:** não existe papel para SPOT. O que há é por OBRA: `engenheiro_email` e `coordenador_email`
  (só admin grava), `obras_pode_ver_valores` (no SPOT, qualquer usuário do Obras vê valores), `obras_pode_fasear`,
  `obras_engenheiro_ou_admin`. Telas restritas usam admin (`visao-ceo/_permissao.ts:8`, `podeVerVisaoCeo = isAdmin`).
  `pcm` (responsável) e `analista_cliente` são texto livre, sem ligação confiável com e-mail.
- **Gabriel:** em `hub_system_access` há **1** e-mail `gabriel*`, com `has_access` em `obras` e `dashboard-manutencao`;
  ele existe em `auth.users` (mesma pessoa), **não** está em `hub_user_roles` (não é admin), **não** tem linha em
  `fin_papeis`, último login em 14/10/2026. Total de linhas com slug `obras` e acesso: 5.
  Consequências: a fila dele roda com o slug `obras`; ele não lê `fin_fat_notas` direto (RLS do Financeiro), só via
  `obras_fin_notas` por obra; e não consegue subir arquivo em `obras-docs` (ver 6.2).

---

## 5. Relatórios dos clientes

### 5.1 DPSP: Relatório de Interações do desk (`docs/cliente/2026-11-27-relatorio-interacoes-desk-dpsp.xlsx`, 1,57 MB)

- **Uma aba:** `RELATORIO EFM ANALISE CUSTOS -` (linha 2 é título; **cabeçalho na linha 4**; dado da linha 5 até a
  12.185; **linhas 12.186-12.187 são rodapé**, uma delas com o total "12180" na coluna de data). 12.182 linhas de dado,
  7.919 chamados, ações de 03/07/2023 a 27/11/2026.
- **Colunas (24):** 1 `Nº Chamado` (texto `MMAA-NNNNNN`, mesmo formato de `obras_obra.os` da DPSP) · 2 `Data de Criação da
  Ação` (Date, **sem hora**) · 3 `Data de Finalização do Chamado` (Date; preenchida em todo chamado "Resolvido") ·
  4 `Sobrenome do Solicitante do Chamado` · 5 `Descrição do Chamado` · 6 `Sequência` (número, **único por chamado**) ·
  7 `VALOR TOTAL` (texto "1.234,56", às vezes ".175,66" ou "R$ 2.210,02"; vazio em 3.328 linhas) · 8 `Status Atual do
  Chamado - Nome` (Resolvido, Aguardando Aprovação, Orçamento Aprovado, Aguardando Atendimento, Refazer Orçamento, Spot
  Opex Externo, Andamento, Aguardando Cliente, Solicitação de SR realizada) · 9 `Nome Fantasia do Cliente do Chamado`
  (número da loja) · 10 `Nome da Categoria do Chamado` · 11 `Nome do Operador` (51 valores; os nossos são nomes de equipe:
  EFM, EFM OBRAS, EFM TEC …, MANFAC - 8; há outras empresas, ex. INNOVENT) · 12-13 transferências (vazias) · 14 `First Call
  Resolution` · 15-16 operador responsável/avaliado (nomes de pessoas) · 17 `Nome do Grupo de Empresa` (sempre "EFM ENG.
  RJ ZONA SUL") · 18 `Aprovadores do Chamado` (pessoas do cliente) · 19 função (vazia) · 20 `Status da Ação - Nome`
  (**só** Aguardando Aprovação 8.925, Orçamento Aprovado 3.119, Refazer Orçamento 136) · 21 `Data da Alteração da Ação` ·
  22 `Data da Alteração` (igual em todas as linhas do chamado; não serve como data da ação) · 23 `Data de Criação do
  Chamado` · 24 `Analista` (4 valores).
- **Regras já decididas** (memória `desk-dpsp-relatorio-interacoes` e `docs/obras/2026-11-10-aprovadas-dpsp-fechar-os.sql`):
  OS nossa = ao menos uma linha de operador da lista; "Orçamento Aprovado" vem com operador **vazio** em 2.890 de 3.119
  linhas (não filtrar linhas pelo operador); a aprovação conta se o último "Aguardando Aprovação" antes dela é de operador
  nosso; data = `Data de Criação da Ação` da última aprovação; valor = o do último "Aguardando Aprovação" antes dela;
  "Resolvido" = `Status Atual do Chamado`, não é status de ação; no hub deveria estar em `pendFat` (faturado conta como ok).
- **Achados novos para a spec:** a ordem "antes/depois" tem que usar `Sequência` (sem hora na data; 538 chamados têm
  aguardando e aprovação no mesmo dia; em 317 a ordem das linhas não bate com a Sequência); a data de "fechada no
  cliente" disponível é `Data de Finalização do Chamado`; a lista de operadores nossos muda com o tempo (cadastro ou
  configuração, não constante no código); o relatório traz histórico de 3 anos, então o cruzamento só olha chamados que
  existem no hub.
- **O que já foi feito com ele:** cruzamento manual de 27/11 (memória acima); `docs/obras/2026-11-10-aprovadas-dpsp-fechar-os.sql`
  aplicou 100 aprovações (trio + `etapa = fecharOS` + `marco_exec_fim`/`marco_relatorio` só se nulos, valores corrigidos
  com linha "Identificação · valor", guarda `etapa = 'aprovarOS' and valor = … and aprovacao is not distinct from …`,
  aborta tudo se uma OS estiver fora do estado). `docs/obras/2026-10-30-carga-conciliacao-spot.sql` fez a conciliação de 30/10.

### 5.2 D1000: Consolidado financeiro Profarma (`docs/cliente/2026-11-05-consolidado-financeiro-manfac-profarma.xlsx`, 255 KB)

- **Abas:** `Planilha1` (tabela dinâmica: pagamento × soma, ignorar) e **`DETALHADO`** (cabeçalho na linha 1; 1.873 linhas).
- **Colunas de `DETALHADO` (19):** `Mês` (Date) · `TIPO` · `NUM OS` (número de 7 dígitos em 477 linhas; nas demais
  EXTRA 518, SPOT 344, CONTRATO 259, PROJETO 172, SEM OS 51, N/A 21, vazio 9) · `Bandeira` · `Loja` · `DESCRIÇÃO` ·
  `PRESTADOR` (sempre MANFAC) · `VALOR TOTAL` (número) · `REQUISÇÃO` · `PEDIDO` (número de 10 dígitos, 4503…; 100%
  preenchido) · `NF` (número; 100%) · `PAGAMENTO` (Date; 100%) · `Razão` · `CNPJ` · `CC` · `DESPESA` (OPEX/CAPEX) ·
  `COMPETENCIA` · `DATA DE ENVIO ORÇAMENTO` · `DATA APROVAÇÂO ORÇAMENTO` (1.036 linhas).
- Meses de dez/2025 a out/2026. 227 pedidos distintos, 77 com mais de uma OS.
- **Como o pedido foi gravado** (`docs/obras/2026-11-05-faturadas-profarma-consolidado.sql`): bloco `do $$` com uma lista
  `(os, valor, nf, pedido, emissão)` conferida no Omie (ListarNFSEs, só leitura), `update obras_obra set etapa='faturado',
  fat_nfse, fat_pedido, marco_faturou, etapa_por='carga-05-11 …'` com guarda de estado e `row_count = 1`, mais uma linha
  `Esteira · etapa` com motivo "Consolidado Profarma: NF … de dd/mm no Omie, pedido …". Ou seja, gravou pedido **e** NF
  juntos, porque a planilha já trazia a NF. As correções de 06/11 e 10/11 estão em 2.5.
- **Consequência para a spec:** o fluxo decidido (gravar o pedido antes; a nota que chega com pedido se liga à OS) precisa
  de uma versão do consolidado com linhas **sem NF**. Na versão de 05/11, toda linha já tem NF: o que a conferência faria
  é apontar OS que deveriam estar faturadas (divergência), não gravar pedido para nota futura. Linhas sem OS de 7 dígitos
  só casam por loja + valor + escopo (feito à mão em 10/11): divergência, nunca atualização sozinha.

---

## 6. Peças reutilizáveis no hub

### 6.1 Planilha
- `exceljs ^4.4.0` em `dependencies` (sem `xlsx`/SheetJS). Uso existente: `app/obras/importar/_actions.ts` (Server Action
  que recebe `File` no `FormData`, `wb.xlsx.load(await arquivo.arrayBuffer())`, acha cabeçalho com
  `localizarLinhaCabecalho`, parse puro em `app/obras/_lib/importacao.ts`), `lib/sofia/extratos/ticketlog.ts` (parse puro
  testável a partir de buffer, com teste em `lib/sofia/extratos/__tests__/ticketlog.test.ts`), exportação em
  `app/obras/base/_exportar.ts`.
- **Limite:** Server Action aceita 1 MB por padrão (`node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/serverActions.md`,
  `experimental.serverActions.bodySizeLimit`; o multipart soma 10-20 KB). `next.config.ts` não define o limite. O relatório
  do desk tem 1,57 MB.

### 6.2 Storage
- Buckets privados existentes: `obras-fotos` (sem limite), `obras-docs` (25 MB, qualquer tipo), `financeiro-liberacoes`
  (25 MB, `.msg`/`.eml`/texto), `financeiro-anexos`, `compras-anexos`, etc. Nenhum aceita xlsx com filtro de tipo além
  de `obras-docs`/`obras-fotos` (sem filtro).
- **Padrão de upload do hub:** o navegador sobe direto com a sessão do usuário e a policy decide; depois uma Server
  Action registra o caminho (`app/obras/obras/[id]/configuracoes/_documentos.tsx:36` + `_actions-portal.ts:136`;
  `app/obras/obras/_lib/documentos.ts` saneia nome e caminho, `BUCKET_DOCS = 'obras-docs'`). Fotos idem
  (`app/obras/diario/_foto.tsx:86`). Leitura no servidor com service role quando precisa (diário baixa foto com
  `createAdminClient().storage.from('obras-fotos')`).
- Policies de `obras-docs`: leitura com `obras_has_access()`; escrita/remoção só se `obras_docs_pode_escrever(name)`
  (caminho `<obra uuid>/<uuid>-<nome>` e **engenheiro da obra ou admin**). SPOT não tem engenheiro: **só admin** escreve.
  Arquivo da conferência (sem obra) e prova do marco no SPOT pedem caminho/policy nova.

### 6.3 Telas onde a Frente 1 se encaixa
- Abas do módulo em `app/obras/_ui/abas-obras.tsx` (`ABAS`: Diário do dia, Tarefas, Base SPOT, OBRAS, Painel gerencial).
  Aba nova entra nessa lista. Layout em `app/obras/layout.tsx` (Server Component, cabeçalho escuro).
- **Base SPOT:** `app/obras/base/page.tsx` (Server Component; lê `obras_obra` com `modalidade = 'spot'` em páginas por
  `lerTodasAsLinhas`, porque o PostgREST corta em 1.000; `derivar(o, hoje)`; KPIs sobre a base inteira; erro de leitura =
  sem KPI, nunca zero) → `_visao.tsx` (client: tabela/kanban/filtros), regras puras em `_regras.ts`.
- **Painel gerencial:** `app/obras/painel/page.tsx` → `_leitura.ts` (`lerEntradaDoPainel`, compartilhado com o e-mail das
  08:01; qualquer leitura que falhe derruba o painel) → `_calculos.ts` (`montarPainel`; já tem resumo por etapa com
  quantidade, valor e dias na etapa, `LinhaEtapa`, linha 406, e SLA de `pendFat`) → `_painel.tsx` (client) com peças de
  `_ui.tsx` (`Secao`, `Card`, `CardH`, `Mini`, `Seg`, `Tag`, `TabelaObras`, `colunasObra`).
- **Ficha da OS (SPOT):** `app/obras/obra/[id]/page.tsx` → `_ficha.tsx` (870 linhas). A esteira está em `Esteira`
  (linha 238), com `MARCO_DE` (96-101) e NFS-e/pedido/folhas exibidos no passo faturado (360-365). O histórico aparece em
  `_historico.tsx`. "Quem/fonte" de cada marco já está em `obras_historico` (`quem` + `motivo`); **prova** não tem lugar.
- Primitivos visuais: `app/obras/_ui/primitivos.tsx` (`TEMA`, `Box/BoxH/BoxB`, `Pill`, `PillEtapa`, `KPI`, `EstadoVazio`,
  `Botao`, `Campo(s)`). Tema escuro do hub (`#0a1628`, `#0d2050`, laranja `#f05a28`, `#94a3b8`, bordas `#1e3a5f`); o tema
  claro é só de `/obras/obras/**`.

### 6.4 Testes
- 182 arquivos de teste em `app/obras/**` e `app/api/obras/**`, mais `__tests__/sql-obras-*.test.ts` na raiz.
- **Função pura:** teste direto de módulo `_lib`/`_regras`/`_calculos` (ex.: `app/obras/painel/__tests__/calculos.test.ts`,
  `app/obras/base/__tests__/_exportar.test.ts`).
- **Server Action:** `app/obras/obra/[id]/__tests__/_actions.test.ts` — mocka `@/lib/supabase/server` (`createClient` com
  `auth.getUser`, `from`, `rpc`), `next/cache` e `@/lib/auth/systemAccess`; `historico.ts` roda de verdade (a trava prova a
  coerência entre campos e histórico).
- **Rota do cron:** `app/api/obras/relatorio-diario/__tests__/route.test.ts`.
- **SQL:** teste de texto do arquivo (`__tests__/sql-obras-enviar-faturamento.test.ts` lê o `.sql`, extrai o corpo da
  função e confere guardas e grants) + roteiro de comportamento no banco com rollback forçado (abaixo).
- Regressão obrigatória: `__tests__/use-server-exports-async.test.ts` (nada de `export type` em arquivo `use server`).
- Jest com `TZ=UTC` (`jest.setup.ts`), jsdom, `@/` mapeado.
- **Rodar só o Obras:** `npx jest app/obras app/api/obras __tests__/sql-obras` (conferido em 02/12 com um recorte:
  `npx jest app/obras/painel app/obras/base __tests__/sql-obras` → 9 suítes, 91 testes, 13 s). `npm test` na raiz varre
  `manfac-site/` (7 suítes falham por módulo, não são do hub).

### 6.5 Next 16 — o que importa aqui
- Toda Server Action é endpoint público por POST: autenticar e autorizar dentro dela, validar a entrada, devolver só o
  que a tela usa (`node_modules/next/dist/docs/01-app/02-guides/server-actions.md`, seção Security).
- Limite de 1 MB por Server Action (acima).
- `params`/`searchParams` de página são `Promise` (`03-file-conventions/page.md`), como o hub já faz.
- `maxDuration` no nível da página vale para as Server Actions dela (`02-route-segment-config/maxDuration.md`); rota do
  cron usa `runtime = 'nodejs'` e `maxDuration` próprios.
- `revalidatePath` não lança e re-renderiza a rota na mesma ida (`server-actions.md`, linhas 147-152).
- `middleware.ts` depreciado em favor de `proxy.ts` (só nome).

---

## 7. Ambiente

- **Não há ambiente de teste do Obras.** Há um único projeto Supabase de produção (`iyytcavcgukfjnjjrerx`); o hub não tem
  variável de ambiente (nada como o `FIN_AMBIENTE` do Financeiro); o `.env.production` versionado aponta para produção;
  o worktree não tem `.env.local` (só o `.env.local.example`). Rodar local com as variáveis de produção **lê e grava em
  produção** e **manda e-mail de verdade** pelo SMTP. As tabelas não têm coluna de ambiente (as `fin_fat_*` têm `ambiente`).
- **Prévia visual sem banco** (padrão já usado): rotas `/previa-obras/*` com fixture, 404 em produção
  (`.claude/rules/obras.md`, Leva 1).
- **Formas seguras de testar SQL que o projeto já usa:**
  1. Teste de texto do `.sql` no Jest (`__tests__/sql-obras-*.test.ts`).
  2. **Roteiro de comportamento com rollback forçado** em produção: o arquivo inteiro numa transação, cada caso num
     `do $$ … $$` que termina em erro (esperado ou `raise 'ok:…'`), fixture com nomes `TESTE-…` e e-mails `.invalid`,
     JWT simulado (`pg_temp.jwt`, `pg_temp.como(role, email)` para testar RLS/GRANT), e o bloco final termina em erro com
     "RESUMO: N/N OK". Modelos: `docs/obras/2026-11-01-verificacao-obras-spot-financeiro.sql`,
     `docs/obras/2026-11-01-verificacao-obras-financeiro-bc.sql`.
  3. **PGlite local com stubs** (Postgres em memória): usado nas verificações das levas e do Sofia "só em PGlite local";
     o Financeiro tem o arnês pronto (`financeiro/tests/hub-install-pglite.test.ts` + `tests/stubs/supabase-minimo.sql`,
     `@electric-sql/pglite 0.3.16`, vitest). O hub não tem PGlite no `package.json`.
  4. Verificação pós-aplicação com contagem `N/N OK` (padrão de todas as migrations em `.claude/rules/sql.md`) e cargas
     com guarda de estado + `row_count = 1` que abortam tudo (2.5).
- Escrita em produção só com autorização do João, migrations à mão (sem CLI), e **SQL antes do deploy do app**. O
  Financeiro em `FIN_AMBIENTE = teste` não chama `obras_marcar_faturada` (só registra), o que permite testar a nota sem
  mexer no hub, mas o banco é o mesmo.

---

## 8. Riscos para a spec (principalmente faturamento)

1. **OS pulada para sempre:** ligar nota a OS fora de `pendFat` (pelo pedido ou pelo chamado) faz `obras_marcar_faturada`
   pular e `fin_fat_registrar_obras` encerrar a baixa. A conferência D1000 que grava pedido em OS ainda em `aprovarOS`
   cria exatamente esse caso se a nota chegar antes de a OS andar. Ou a ligação pelo pedido só olha `pendFat`, ou a spec
   precisa de um "re-tentar puladas", ou a conferência avisa.
2. **Pedido com várias OS:** a soma das partes trava a aprovação se a soma das OS do pedido não bater com a nota (bom,
   falha fechada), mas a equipe do Financeiro vai ver nota travada sem saber por quê. A tela precisa dizer de onde veio a ligação.
3. **Duplicidade:** gravar `fat_pedido` numa OS que já tem nota viva com outro pedido, ou usar a lista de pedidos de
   `fat_pedido` sem separar por vírgula, liga a nota errada. `obras_marcar_faturada` sobrescreve `fat_pedido` (OBRA) ou
   mantém o último (SPOT).
4. **Valor:** a conferência do desk pode trazer valor diferente do hub (2 de 103 em 10/11). No SPOT qualquer usuário
   muda o valor e não há guarda; baixar o valor abaixo do já faturado muda o saldo (`fin_fat_saldo_spot`) e pode fazer a
   OS virar "faturada" ou travar nota em rascunho. Mudança de valor pela conferência deveria ser divergência, não automática.
5. **Escrita sem histórico:** a policy `ALL` em `obras_obra` permite `update` direto de qualquer coluna; o código novo
   não pode usar `from('obras_obra').update(...)` para etapa/marcos/`fat_*` (perde histórico e quem).
6. **Atualização em lote:** "o que foi atualizado sozinho" numa conferência são dezenas de OS. As actions atuais são por
   OS (uma RPC por OS, `quem` = usuário que subiu). Falha no meio deixa metade gravada; a spec precisa dizer se é por OS
   (com resultado item a item no histórico da conferência) ou atômico.
7. **Ensaio do e-mail ao cliente:** sem redirecionamento existente, um erro de configuração manda ao cliente na primeira
   semana. O modo ensaio tem que ser fechado por padrão (sem a chave, só o Gabriel recebe).
8. **Cron:** `net._http_response` some em 6 h; sem tabela de envios não há como provar que o extrato saiu. Escolher
   minutos livres e timeout adequado (o relatório usa 180 s).
9. **Gabriel sem login desde 14/10** e sem papel no Financeiro: confirmar o e-mail certo antes de configurar a fila e o
   resumo diário (havia dois e-mails `gabriel.*` com o slug em 18/09; hoje só um).
