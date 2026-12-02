# Gestão de SPOTs, Frente 1 (ciclo com o cliente) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Uma aba "Ciclo do cliente" no Gestão de Obras do hub antigo. Ela mostra o produzido e não faturado e a fila do
Gabriel, aplica as conferências com o relatório do cliente (desk DPSP, consolidado D1000) e manda as cobranças por
e-mail (com modo ensaio).

**Architecture:**
- **Regras puras em `app/obras/ciclo/_lib/`**, testadas com Jest: leitura das planilhas, comparação com o hub, vez,
  painel e e-mails.
- **Escritas por funções SQL novas** (`obras_ciclo_*`), com guarda de estado, histórico e `is not true` na guarda de acesso.
- **Arquivos entram por rotas de API**, por causa do limite de 1 MB da Server Action, e vão para um bucket privado gravado pelo servidor.
- **Cobranças** por uma rota chamada pelo pg_cron, no padrão de `/api/obras/relatorio-diario`.

**Tech Stack:** Next.js 16 (App Router; ler `node_modules/next/dist/docs/` antes de rota/action), Supabase (Postgres, RLS,
Storage, pg_cron), `exceljs`, `nodemailer` (via `enviarEmail`), Jest (`TZ=UTC`, jsdom), Tailwind v4.

**Spec:** `docs/superpowers/specs/2026-12-02-spots-frente1-ciclo-cliente-design.md` (cita o mapa técnico
`docs/obras/2026-12-02-mapa-tecnico-frente1-spots.md` como [mapa §n]). Leia os dois antes da sua tarefa.

## Global Constraints

- Trabalhar só no worktree `C:\Users\jguil\claude\wt-spots-ciclo`, ramo `feat/spots-ciclo-cliente`. Nada de push, merge, deploy.
- **Nunca aplicar SQL em produção** (`iyytcavcgukfjnjjrerx`) e nunca rodar o app local com variáveis de produção (grava em
  produção e manda e-mail de verdade). Consultas `SELECT` para conferir formato são permitidas.
- Responder e escrever em português do Brasil; textos de tela e e-mail em pt-BR, frases curtas, números primeiro.
- Escrita em `etapa`, marcos, `aprovacao`, `os_aprovada`, `marco_os_aprov`, `fat_*` **só por função SQL** com histórico em
  `obras_historico`. Nunca `from('obras_obra').update(...)`.
- Guardas de acesso em função nova: `if public.obras_has_access() is not true then raise exception ...`. Admin: `obras_is_admin() is not true`.
- Toda Server Action e rota autentica (`createClient` de `@/lib/supabase/server`, `auth.getUser()`) e autoriza com
  `hasSystemAccess(supabase, email, 'obras') === true` dentro dela; nunca `throw`, devolve `{ error }`/`{ ok }`.
- Arquivo em `'use server'` só exporta funções async (regressão `__tests__/use-server-exports-async.test.ts`).
- E-mail ao cliente sem margem nem custo interno. Nunca mencionar demissão ou saída de ninguém.
- Tema escuro do hub: fundo `#0a1628`, navy `#0d2050`, laranja `#f05a28`, texto secundário `#94a3b8`, bordas `#1e3a5f`;
  primitivos de `app/obras/_ui/primitivos.tsx`.
- Valores do spec: aviso de conferência DPSP **7 dias**, D1000 **30 dias**; alerta de parada **30 dias**; faixas de espera
  **até 7 / 8 a 30 / mais de 30 / sem data**; tolerância de valor **R$ 0,01**; ensaio **14 dias**; prova até **10 MB**
  (`.msg`, `.eml`, `.pdf`, `.png`, `.jpg`, `.jpeg`); arquivo de conferência até **25 MB**.
- Operadores DPSP iniciais: `EFM`, `EFM OBRAS`, `EFM TEC 2`, `EFM TEC BARRA`, `EFM TEC CENTRO`, `EFM TEC CORRETIVA`,
  `EFM TEC SERRALHERIA`, `MANFAC - 8`.
- Cron (UTC): resumo do Gabriel `33 10 * * 1-5`; extrato `13 11 * * 1`; executivo `3 19 * * 5`.
- Rodar a suíte do Obras ao fim de cada tarefa: `npx jest app/obras app/api/obras __tests__/sql-obras __tests__/use-server-exports-async`.
- Commit por tarefa, mensagem em pt-BR, terminando com:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` e `Claude-Session: https://claude.ai/code/session_016Ez3Nt5ueaYfSgKog6zCK2`.

## Review Focus

1. **Arquivo errado subido** (relatório da D1000 no cartão da DPSP, planilha qualquer, desk sem a aba): a leitura recusa
   com mensagem clara, sem gravar conferência. Teste nas Tasks 5 e 6 e na rota da Task 8.
2. **OS mudou entre "Ler" e "Aplicar"** (alguém moveu a etapa ou aprovou à mão): o item fica `pulado` com "estado mudou",
   e o resto aplica. Teste no SQL (Task 1, roteiro) e na action (Task 8).
3. **Cron rodando duas vezes no mesmo dia** (nova tentativa ou job duplicado): o mesmo extrato não sai duas vezes para o
   mesmo cliente na mesma data. Índice único na Task 1 e teste na Task 10.
4. **Valor do desk em texto torto** ("R$ 2.210,02", ".175,66", vazio): lido certo ou como nulo; nulo nunca gera divergência
   de valor. Teste na Task 5.
5. **Cliente sem contato, sem `responder_para` ou sem o e-mail do Gabriel configurado:** nada vai ao cliente; o ensaio
   avisa, e o resumo do Gabriel lista o que falta. Teste na Task 10.

---

## File Structure

```
sdd-sql-obras-ciclo-cliente.sql                 Task 1  migration (tabelas, bucket, funções, RLS, check do histórico, verificação N/N)
sdd-sql-obras-ciclo-cliente-cron.sql            Task 10 jobs do pg_cron (aplicar depois do deploy)
docs/obras/2026-12-02-verificacao-ciclo-cliente.sql   Task 1 roteiro com rollback forçado
docs/obras/2026-12-02-faxina-d1000-aprovadas.sql      Task 13 faxina das 18 OS
__tests__/sql-obras-ciclo-cliente.test.ts       Task 1  teste de texto do SQL
app/obras/ciclo/_lib/tipos.ts                   Task 2  tipos compartilhados
app/obras/ciclo/_lib/vez.ts                     Task 2  vez por etapa, pulada, não faturado
app/obras/ciclo/_lib/painel.ts                  Task 2  números do painel e filtros da fila
app/obras/ciclo/_lib/leitura.ts                 Task 3  leituras do servidor
app/obras/ciclo/_lib/desk-dpsp.ts               Task 5  leitura do Relatório de Interações
app/obras/ciclo/_lib/regras-dpsp.ts             Task 6  comparação DPSP × hub
app/obras/ciclo/_lib/consolidado-d1000.ts       Task 7  leitura e comparação D1000 × hub
app/obras/ciclo/_lib/emails.ts                  Task 9  os três e-mails
app/obras/ciclo/_lib/cobranca.ts                Task 10 decisão de destinatários e modo
app/obras/ciclo/layout.tsx, page.tsx, _painel.tsx            Task 4
app/obras/ciclo/fila/page.tsx, _fila.tsx                     Task 4 (lista) e Task 4b (ação)
app/obras/ciclo/conferencia/page.tsx, _conferencia.tsx, _actions.ts   Task 8
app/obras/ciclo/cobrancas/page.tsx, _cobrancas.tsx, _actions.ts       Task 11
app/api/obras/ciclo/aprovacao/route.ts          Task 4b
app/api/obras/ciclo/conferencia/route.ts        Task 8
app/api/obras/ciclo/cobrancas/route.ts          Task 10
app/obras/_ui/abas-obras.tsx                    Task 4  (modificar: aba nova)
app/obras/obras/_lib/enviar.ts                  Task 9  (modificar: responderPara opcional)
app/obras/obra/[id]/_ficha.tsx, page.tsx        Task 12 (modificar: fonte e prova dos marcos)
app/obras/ciclo/_lib/marcos.ts                  Task 12 fonte do marco a partir do histórico
```

---

### Task 1: Migration, teste de texto e roteiro de verificação

**Files:**
- Create: `sdd-sql-obras-ciclo-cliente.sql`
- Create: `__tests__/sql-obras-ciclo-cliente.test.ts`
- Create: `docs/obras/2026-12-02-verificacao-ciclo-cliente.sql`

**Interfaces:**
- Produces (banco):
  - Tabelas `obras_ciclo_conferencia`, `obras_ciclo_conferencia_item`, `obras_ciclo_operador`, `obras_ciclo_contato`,
    `obras_ciclo_envio`, `obras_ciclo_config` (linha única, `id smallint primary key default 1 check (id = 1)`),
    `obras_ciclo_cliente`, `obras_ciclo_prova`. Colunas conforme a spec §7.1; os nomes de coluna em snake_case abaixo
    são os que as tarefas seguintes usam:
    - conferencia: `id uuid, cliente text check in ('DPSP','D1000'), arquivo text, nome_arquivo text, enviado_por text, criado_em timestamptz, lidas int, cruzadas int, situacao text check in ('lida','aplicada'), aplicada_em timestamptz, aplicada_por text, resumo jsonb`
    - item: `id uuid, conferencia_id uuid fk cascade, obra_id uuid null, os text, tipo text check in ('atualiza','divergencia'), regra text, estado_esperado jsonb, mudanca jsonb, texto text, resultado text default 'pendente' check in ('pendente','aplicado','pulado','ignorado'), motivo_resultado text, resolvido_por text, resolvido_em timestamptz`
    - contato: `id uuid, cliente text, analista_cliente text null, nome text, email text, papeis text[] check <@ '{aprova,libera,copia}', ativo bool default true, criado_em`
    - envio: `id uuid, tipo text check in ('extrato','gabriel','diretoria'), cliente text null, referencia date, modo text check in ('ensaio','ativo','interno'), destinatarios_previstos text[], destinatarios_efetivos text[], itens jsonb, totais jsonb, resultado text check in ('ok','falha','parcial','nao_enviado'), detalhe text, enviado_em timestamptz default now()`
      - índice único parcial `(tipo, coalesce(cliente,''), referencia) where resultado in ('ok','parcial')`
    - config: `email_gabriel text, emails_diretoria text[] default '{}', dias_parada_alerta int default 30`
    - cliente: `cliente text pk, extrato text default 'desligado' check in ('desligado','ensaio','ativo'), ensaio_ate date, inclui_liberacao bool, responder_para text, dias_aviso_conferencia int`
      - carga inicial: `('DPSP', inclui_liberacao true, 7)` e `('D1000', false, 30)`
    - prova: `id uuid, obra_id uuid fk cascade, marco text check in ('aprovacao','fechou_os','faturou'), caminho text, nome text, criado_por text, criado_em`
    - operador: `cliente text, nome text, ativo bool default true, primary key (cliente, nome)`; carga com os 8 operadores DPSP
  - Bucket privado `obras-ciclo` (`file_size_limit` 26214400), sem policy para `authenticated`.
  - `obras_historico_campo_check` ampliado com `'fat_pedido'`, com guarda de estado como em `sdd-sql-obras-spot-financeiro.sql`.
  - Funções (todas `security definer`, `set search_path = public`, `revoke ... from public`, `grant execute ... to authenticated`):
    - `obras_ciclo_gravar_conferencia(p_cliente text, p_arquivo text, p_nome text, p_lidas int, p_cruzadas int, p_resumo jsonb, p_itens jsonb) returns uuid`
      — `p_itens` é um array de `{obra_id, os, tipo, regra, estado_esperado, mudanca, texto}`.
    - `obras_ciclo_aplicar_conferencia(p_conferencia uuid) returns jsonb` → `{aplicados, pulados}`. Recusa se a situação já
      é `aplicada`. Itera `tipo = 'atualiza' and resultado = 'pendente'`; para cada item:
      - trava a OS com `for update`;
      - compara `estado_esperado` (`etapa`, `aprovacao`, `valor`, `fat_pedido`) com o atual; se mudou → `pulado` com
        motivo "estado mudou";
      - senão aplica as chaves de `mudanca`:
        - `aprovacao` (date) → `aprovacao`, `os_aprovada = true`, `marco_os_aprov`; linha "Autorização · os_aprovada_em";
        - `etapa = 'fecharOS'` (só a partir de `aprovarOS`) → `marco_exec_fim` e `marco_relatorio` = `current_date` se
          nulos, `desde_etapa = current_date`;
        - `etapa = 'pendFat'` com `fechou_os` (date) → `marco_fechou_os = coalesce(marco_fechou_os, fechou_os)`, marcos
          anteriores se nulos, `desde_etapa = fechou_os`;
        - `pedido` (text) → `fat_pedido` só se nulo; linha "Esteira · fat_pedido".
      - Toda troca de etapa grava `etapa_por` e `etapa_em`, `atualizacao = current_date` e linhas "Esteira · etapa" e marcos.
      - `motivo` = "Relatório do desk DPSP de dd/mm/aaaa" ou "Consolidado Profarma de dd/mm/aaaa" (data de `criado_em`).
      - `quem` = e-mail do JWT.
    - `obras_ciclo_ignorar_item(p_item uuid, p_motivo text) returns void` (só `divergencia` pendente; motivo obrigatório).
    - `obras_ciclo_registrar_aprovacao(p_obra uuid, p_data date, p_prova_caminho text, p_prova_nome text) returns jsonb`:
      - recusa se: cliente ≠ D1000, etapa ≠ `aprovarOS`, `aprovacao` não nula, data futura ou nula;
      - aplica o mesmo efeito de `aprovacao` + `etapa = fecharOS` acima, com motivo "E-mail da analista D1000";
      - grava `obras_ciclo_prova` quando há caminho.
    - `obras_ciclo_faturado_lote(p_obras uuid[]) returns table(obra_id uuid, faturado_centavos bigint)` usando `obras_spot_faturado_centavos`.
  - RLS:
    - select em todas as tabelas novas com `obras_has_access()`;
    - contato: insert e update com `obras_has_access()`;
    - config e cliente: update com `obras_is_admin()`;
    - as demais tabelas não têm policy de escrita (só funções e service role).
  - Gatilho: `enviado_por` da conferência e `criado_por` da prova = e-mail do JWT.
  - Verificação final no próprio arquivo, com contagem "N/N OK".

- [ ] **Step 1: Escrever o teste de texto** `__tests__/sql-obras-ciclo-cliente.test.ts` no padrão de
  `__tests__/sql-obras-enviar-faturamento.test.ts` (helper `corpo(nome)`). Testes:
  - `cria as oito tabelas obras_ciclo_* e o bucket obras-ciclo privado`;
  - `toda função obras_ciclo_* é security definer com search_path e guarda "obras_has_access() is not true"`;
  - `aplicar_conferencia usa for update, recusa conferência aplicada e marca "estado mudou"`;
  - `registrar_aprovacao recusa cliente diferente de D1000, etapa diferente de aprovarOS, aprovação existente e data futura`;
  - `amplia obras_historico_campo_check com fat_pedido mantendo os campos atuais` (confere a lista atual inteira do [mapa §1.3] mais `fat_pedido`);
  - `índice único de envio por tipo, cliente e referência para resultados ok/parcial`;
  - `carga de obras_ciclo_cliente: DPSP inclui_liberacao true 7 dias, D1000 false 30 dias, ambos desligado`;
  - `grants: execute para authenticated, revoke de public, nenhuma policy de insert para authenticated em envio`.
- [ ] **Step 2: Rodar e ver falhar:** `npx jest __tests__/sql-obras-ciclo-cliente` → FAIL (arquivo não existe).
- [ ] **Step 3: Escrever `sdd-sql-obras-ciclo-cliente.sql`.** Seguir `.claude/rules/sql.md`:
  - cabeçalho com o que faz e o rollback;
  - `begin; ... commit;`;
  - guardas de pré-requisito (o check atual do histórico precisa estar como o mapa descreve, senão aborta);
  - verificação "N/N OK" no fim.
- [ ] **Step 4: Rodar e ver passar:** `npx jest __tests__/sql-obras-ciclo-cliente` → PASS.
- [ ] **Step 5: Escrever o roteiro** `docs/obras/2026-12-02-verificacao-ciclo-cliente.sql`, no modelo de
  `docs/obras/2026-11-01-verificacao-obras-spot-financeiro.sql`:
  - a migration dentro da transação;
  - fixture `TESTE-…` com e-mails `.invalid` e `pg_temp.como(role, email)`;
  - casos: aprovação DPSP aplicada; `pendFat` com data de fechamento; item pulado por estado mudado; conferência aplicada duas vezes recusada;
  - aprovação D1000 recusada para DPSP; usuário sem acesso recusado; `fat_pedido` não sobrescreve;
  - envio duplicado barrado pelo índice;
  - o bloco final termina em erro "RESUMO: N/N OK".

  **Não executar.**
- [ ] **Step 6: Commit** `feat(obras): SQL do ciclo do cliente (não aplicado)`.

### Task 2: Tipos, vez por etapa e números do painel (funções puras)

**Files:**
- Create: `app/obras/ciclo/_lib/tipos.ts`, `app/obras/ciclo/_lib/vez.ts`, `app/obras/ciclo/_lib/painel.ts`
- Test: `app/obras/ciclo/__tests__/vez.test.ts`, `app/obras/ciclo/__tests__/painel.test.ts`

**Interfaces:**
- Produces:
  - `type ClienteConferencia = 'DPSP' | 'D1000'`
  - `type EtapaDoCiclo = 'relatorio' | 'aprovarOS' | 'fecharOS' | 'pendFat'`
  - `type OsCiclo = { id: string; os: string | null; loja: string | null; cliente: string | null; etapa: EtapaDoCiclo; valor: number | null; aprovacao: string | null; desdeEtapa: string | null; analistaCliente: string | null; fatPedido: string | null; faturadoCentavos: number }`
  - `type Vez = 'gabriel' | 'cop'`
  - `vezDaOS(o: OsCiclo): { vez: Vez; destrava: string; atrasada: boolean }`:
    - `aprovarOS` sem `aprovacao` → `gabriel`, "aprovação do cliente";
    - `aprovarOS` com `aprovacao` → `cop`, "fechar OS", `atrasada: true`;
    - `fecharOS` → `cop`, "fechar a OS no sistema do cliente";
    - `pendFat` → `gabriel`, "liberação de faturamento";
    - `relatorio` → `cop`, "relatório de entrega".
  - `naoFaturadoCentavos(o: OsCiclo): number` = `max(0, round(valor*100) − faturadoCentavos)` em `pendFat`; senão `round(valor*100)`; `valor` nulo → 0.
  - `estaPulada(o: OsCiclo): boolean` = `faturadoCentavos > 0 && etapa !== 'pendFat'`.
  - `diasNaEtapa(o: OsCiclo, hoje: string): number | null` (nulo sem `desdeEtapa`)
  - `faixaDeEspera(dias: number | null): 'ate7' | 'de8a30' | 'mais30' | 'semData'`
  - `type UltimaConferencia = { cliente: ClienteConferencia; criadoEm: string | null; diasAviso: number }`
  - `montarPainelCiclo(oss: OsCiclo[], conferencias: UltimaConferencia[], hoje: string): PainelCiclo`, sendo
    `PainelCiclo = { total: Soma; porEtapa: Record<EtapaDoCiclo, Soma & { porCliente: Record<'DPSP'|'D1000'|'outros', Soma>; esperaMedia: number | null }>; porVez: Record<Vez, Soma>; porCliente: Record<'DPSP'|'D1000'|'outros', Soma>; faixasPendFat: Record<'ate7'|'de8a30'|'mais30'|'semData', number>; conferencias: { cliente: ClienteConferencia; dias: number | null; vencida: boolean }[]; puladas: OsCiclo[] }`
    e `Soma = { qtd: number; centavos: number }`. A conferência sem data conta como vencida.
  - `type FiltrosFila = { cliente: 'todos' | 'DPSP' | 'D1000'; vez: 'gabriel' | 'cop' | 'todas'; etapa: 'todas' | EtapaDoCiclo; espera: 'todas' | 'ate7' | 'de8a30' | 'mais30' }`
  - `filtrarFila(oss: OsCiclo[], f: FiltrosFila, hoje: string): OsCiclo[]` (padrão `vez: 'gabriel'`; ordena por dias desc, sem data por último)

- [ ] **Step 1: Testes** em `vez.test.ts`:
  - `aprovarOS sem aprovação é do Gabriel`;
  - `aprovarOS aprovada é do COP e atrasada`;
  - `pendFat com faturamento parcial desconta o já faturado`;
  - `pulada: faturado > 0 em fecharOS`.

  Em `painel.test.ts`:
  - `soma por etapa, cliente e vez bate com o total`;
  - `faixas 7/8-30/mais de 30/sem data`;
  - `conferência DPSP de 8 dias atrás vencida com aviso 7; D1000 de 26 dias não vencida com aviso 30; sem conferência = vencida`;
  - `filtrarFila padrão mostra só a vez do Gabriel, mais antigas primeiro`.
- [ ] **Step 2: Rodar** `npx jest app/obras/ciclo/__tests__/vez app/obras/ciclo/__tests__/painel` → FAIL.
- [ ] **Step 3: Implementar** os três arquivos. Datas em `'AAAA-MM-DD'`; dias por diferença de datas UTC (o Jest roda em `TZ=UTC`).
- [ ] **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** `feat(obras): regras do painel do ciclo do cliente`.

### Task 3: Leituras do servidor

**Files:**
- Create: `app/obras/ciclo/_lib/leitura.ts`
- Test: `app/obras/ciclo/__tests__/leitura.test.ts`

**Interfaces:**
- Consumes: `OsCiclo`, `UltimaConferencia` (Task 2); `lerTodasAsLinhas` (`app/obras/_lib/ler-paginas.ts`).
- Produces (todas recebem um `SupabaseClient` já autenticado e devolvem `{ data } | { error: string }`, nunca lançam):
  - `lerOsDoCiclo(sb): Promise<{ data: OsCiclo[] } | { error: string }>`
    - lê `obras_obra` com `modalidade = 'spot'` e `etapa in (relatorio, aprovarOS, fecharOS, pendFat)`, paginando;
    - depois chama a RPC `obras_ciclo_faturado_lote` com os ids; uma OS sem linha devolvida tem faturado 0.
  - `lerUltimasConferencias(sb): Promise<{ data: UltimaConferencia[] } | { error: string }>`: última conferência por
    cliente, mais `dias_aviso_conferencia` de `obras_ciclo_cliente`.
  - `lerContatos(sb)`: contatos ativos.
  - `lerUltimaCobrancaPorObra(sb): Promise<{ data: Map<string, string> } | { error: string }>`: lê os últimos 30 envios
    `tipo = 'extrato'` com `resultado in ('ok','parcial')`; `itens` é um array de `{ obra_id }`. Devolve um mapa de
    `obra_id` para a data `enviado_em` mais recente.
  - `contatoDaOS(o: OsCiclo, contatos: Contato[]): Contato | null`:
    - procura contato do mesmo cliente com `analista_cliente` igual (sem acento, minúsculo, aparado);
    - se não achar, o primeiro contato do cliente com papel `aprova` (em `aprovarOS`) ou `libera` (em `pendFat`).
  - `type Contato = { id: string; cliente: string; analistaCliente: string | null; nome: string; email: string; papeis: ('aprova'|'libera'|'copia')[] }`

- [ ] **Step 1: Testes** com um `sb` falso (objeto com `from().select()...` e `rpc` mockados, padrão de
  `app/obras/obra/[id]/__tests__/_actions.test.ts`):
  - `lerOsDoCiclo junta o faturado do lote e devolve erro sem números quando a RPC falha`;
  - `contatoDaOS prefere o analista da OS, depois o papel da etapa`;
  - `lerUltimaCobrancaPorObra pega a data mais recente por obra`.
- [ ] **Step 2: Rodar** `npx jest app/obras/ciclo/__tests__/leitura` → FAIL.
- [ ] **Step 3: Implementar.** Sem `createAdminClient` aqui: tudo com o cliente do usuário (RLS + RPC definer).
- [ ] **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** `feat(obras): leituras do ciclo do cliente`.

### Task 4: Aba, painel e fila (somente leitura)

**Files:**
- Modify: `app/obras/_ui/abas-obras.tsx` (inserir `{ href: '/obras/ciclo', label: 'Ciclo do cliente' }` depois de "Base SPOT")
- Create: `app/obras/ciclo/layout.tsx` (sub-navegação com Produzido e não faturado, Fila do Gabriel, Conferência com o cliente, Cobranças)
- Create: `app/obras/ciclo/page.tsx` + `app/obras/ciclo/_painel.tsx`
- Create: `app/obras/ciclo/fila/page.tsx` + `app/obras/ciclo/fila/_fila.tsx`
- Test: `app/obras/ciclo/__tests__/_painel.test.tsx`

**Interfaces:**
- Consumes: Task 2 (`montarPainelCiclo`, `filtrarFila`, `vezDaOS`, `faixaDeEspera`, `estaPulada`) e Task 3 (leituras, `contatoDaOS`).
- Produces: rotas `/obras/ciclo` e `/obras/ciclo/fila`. A fila aceita `?vez=&etapa=&cliente=&espera=` para os links do painel.

- [ ] **Step 1: Teste** `_painel.test.tsx` (Testing Library, jsdom):
  - `mostra o total, a divisão Gabriel/COP e as faixas`;
  - `erro de leitura mostra a mensagem e nenhum número`;
  - `OS pulada aparece com o alerta "nota emitida, OS fora de pendente faturamento"`;
  - `conferência vencida aparece com aviso`.
- [ ] **Step 2: Rodar** `npx jest app/obras/ciclo/__tests__/_painel` → FAIL.
- [ ] **Step 3: Implementar** no layout do mockup v3 (`docs/obras/mockups/2026-12-01-mockup-frente1-dinheiro.html`, abas 1 e 2).
  - As páginas são Server Components: conferir o acesso como `app/obras/base/page.tsx:30` e redirecionar sem ele.
  - Os componentes são client só onde há filtro.
  - Valores em R$ pt-BR; dias com a cor da faixa.
  - Cada número do painel é um link para a fila filtrada.
- [ ] **Step 4: Rodar** → PASS, mais a suíte do Obras.
- [ ] **Step 5: Commit** `feat(obras): aba Ciclo do cliente com painel e fila`.

### Task 4b: Registrar aprovação da D1000 pela fila

**Files:**
- Create: `app/api/obras/ciclo/aprovacao/route.ts`
- Modify: `app/obras/ciclo/fila/_fila.tsx` (botão "Registrar aprovação do e-mail da analista" só em D1000 + `aprovarOS` sem aprovação; formulário com data e arquivo opcional)
- Test: `app/api/obras/ciclo/aprovacao/__tests__/route.test.ts`

**Interfaces:**
- Consumes: RPC `obras_ciclo_registrar_aprovacao` (Task 1).
- Produces: `POST /api/obras/ciclo/aprovacao`, multipart com `obra_id`, `data` (`AAAA-MM-DD`) e `arquivo` opcional.
  Responde `200 { ok: true, etapa }`, `400 { error }` ou `401/403 { error }`.

- [ ] **Step 1: Testes da rota** (mock de `@/lib/supabase/server`, `@/lib/supabase/admin`, `@/lib/auth/systemAccess`):
  - `sem sessão 401`;
  - `sem acesso ao obras 403`;
  - `arquivo acima de 10 MB ou de tipo fora da lista 400 sem chamar a RPC`;
  - `com arquivo: sobe em obras-ciclo/provas/<obra>/<uuid>-<nome saneado> pelo admin e chama a RPC com o caminho`;
  - `erro da RPC vira 400 com a mensagem e remove o arquivo subido`.
- [ ] **Step 2: Rodar** `npx jest app/api/obras/ciclo/aprovacao` → FAIL.
- [ ] **Step 3: Implementar** a rota:
  - `runtime = 'nodejs'`;
  - a RPC é chamada com o cliente do usuário, para o JWT valer como `quem`;
  - o upload usa o admin client, só depois da checagem de acesso;
  - saneia o nome como `app/obras/obras/_lib/documentos.ts`.

  No `_fila.tsx`, depois do sucesso, `router.refresh()`.
- [ ] **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** `feat(obras): registrar aprovação da D1000 pela fila do Gabriel`.

### Task 5: Leitura do Relatório de Interações do desk (DPSP)

**Files:**
- Create: `app/obras/ciclo/_lib/desk-dpsp.ts`
- Test: `app/obras/ciclo/__tests__/desk-dpsp.test.ts` (monta a planilha em memória com `exceljs`; nada de arquivo real nem nomes de pessoas)

**Interfaces:**
- Produces:
  - `type AcaoDesk = { chamado: string; sequencia: number; dataAcao: string | null; statusAcao: string; operador: string; valorCentavos: number | null }`
  - `type ChamadoDesk = { chamado: string; acoes: AcaoDesk[] /* ordenadas por sequencia */; statusAtual: string; dataFinalizacao: string | null }`
  - `lerDeskDpsp(buffer: ArrayBuffer): Promise<{ chamados: ChamadoDesk[]; lidas: number } | { error: string }>`:
    - aba `RELATORIO EFM ANALISE CUSTOS -`;
    - cabeçalho é a primeira linha (entre as 10 primeiras) com `Nº Chamado` e `Sequência`;
    - colunas localizadas **pelo nome** do cabeçalho;
    - linha de dado = `Nº Chamado` casa `/^\d{4}-\d{6}$/`.
  - `valorDoDesk(texto: unknown): number | null`, em centavos. Aceita "1.234,56", ".175,66", "R$ 2.210,02" e número;
    vazio ou ilegível → null.
  - `aprovacaoValida(c: ChamadoDesk, operadores: Set<string>): { data: string; valorCentavos: number | null } | null`:
    - pega a última `Orçamento Aprovado` por `sequencia`;
    - vale se o último `Aguardando Aprovação` com `sequencia` menor tem operador no conjunto (comparação sem acento,
      maiúscula, aparada);
    - o valor é o desse "Aguardando Aprovação".
  - `chamadoNosso(c: ChamadoDesk, operadores: Set<string>): boolean`

- [ ] **Step 1: Testes:**
  - `acha o cabeçalho na linha 4 e ignora as duas linhas de rodapé`;
  - `ordena pela Sequência mesmo com linhas fora de ordem e mesma data`;
  - `valorDoDesk: "1.234,56"→123456, ".175,66"→17566, "R$ 2.210,02"→221002, ""→null, "abc"→null`;
  - `aprovação com operador vazio vale quando o aguardando anterior é de operador nosso`;
  - `aprovação não vale quando o aguardando anterior é de outra empresa`;
  - `arquivo sem a aba devolve erro "não parece o Relatório de Interações do desk"`.
- [ ] **Step 2: Rodar** `npx jest app/obras/ciclo/__tests__/desk-dpsp` → FAIL.
- [ ] **Step 3: Implementar** com `exceljs` (`new Workbook().xlsx.load(buffer)`). Datas de célula `Date` viram `AAAA-MM-DD` em UTC.
- [ ] **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** `feat(obras): leitura do relatório do desk DPSP`.

### Task 6: Comparação DPSP × hub

**Files:**
- Create: `app/obras/ciclo/_lib/regras-dpsp.ts`
- Test: `app/obras/ciclo/__tests__/regras-dpsp.test.ts`

**Interfaces:**
- Consumes: `ChamadoDesk`, `aprovacaoValida`, `chamadoNosso` (Task 5).
- Produces (usados também pela Task 7):
  - `type OsParaConferir = { id: string; os: string; etapa: string /* qualquer etapa do banco */; aprovacao: string | null; valor: number | null; fatPedido: string | null }`
  - `type EstadoEsperado = { etapa: string; aprovacao: string | null; valor: number | null; fat_pedido: string | null }`
  - `type Mudanca = { aprovacao?: string; etapa?: 'fecharOS' | 'pendFat'; fechou_os?: string; pedido?: string }`
  - `type ItemConferencia = { obra_id: string | null; os: string; tipo: 'atualiza' | 'divergencia'; regra: string; estado_esperado: EstadoEsperado | null; mudanca: Mudanca | null; texto: string }`
  - `compararDpsp(chamados: ChamadoDesk[], hub: OsParaConferir[], operadores: Set<string>): ItemConferencia[]`.
    Implementa a tabela da spec §6.4 com os códigos de regra:
    - atualizações: `aprovacao`, `resolvido`;
    - divergências: `div_resolvido_antes_execucao`, `div_valor`, `div_aprovada_hub_sem_desk`, `div_hub_depois_desk_antes`,
      `div_aprovada_fora_do_hub`, `div_cancelada`.
    - **Uma divergência segura a OS inteira:** a atualização vira parte do `texto` da divergência ("seguraria: aprovação
      em dd/mm e ida para Pendente faturamento") e não gera item `atualiza`.
    - `div_aprovada_fora_do_hub` só para aprovação válida desde `2026-08-01` em chamado nosso.
    - Valor só diverge com os dois lados não nulos e diferença maior que 1 centavo.

- [ ] **Step 1: Testes, um por linha da tabela da §6.4, com estes nomes:**
  - `aprova OS sem aprovação e, em aprovarOS, leva a fecharOS`;
  - `Resolvido em fecharOS leva a pendFat com a data de finalização`;
  - `Resolvido com aprovação no mesmo relatório gera uma mudança só com as duas chaves`;
  - `Resolvido em andamento é divergência`;
  - `valor diferente segura a aprovação inteira`;
  - `Resolvido sem aprovação válida com OS aprovada no hub segura a ida para pendFat`;
  - `pendFat com desk ainda Aguardando Aprovação é divergência`;
  - `aprovação desde 01/08 de chamado nosso que não está no hub é divergência; antes de 01/08 é ignorada`;
  - `faturado nunca muda; cancelado com aprovação é divergência`;
  - `valor nulo no desk não gera divergência de valor`.
- [ ] **Step 2: Rodar** `npx jest app/obras/ciclo/__tests__/regras-dpsp` → FAIL.
- [ ] **Step 3: Implementar.** `estado_esperado` sempre com os quatro campos atuais da OS.
- [ ] **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** `feat(obras): regras da conferência DPSP`.

### Task 7: Consolidado da Profarma (D1000): leitura e comparação

**Files:**
- Create: `app/obras/ciclo/_lib/consolidado-d1000.ts`
- Test: `app/obras/ciclo/__tests__/consolidado-d1000.test.ts`

**Interfaces:**
- Consumes: `OsParaConferir`, `ItemConferencia` (Task 6).
- Produces:
  - `type LinhaConsolidado = { numOs: string | null /* 7 dígitos ou null */; pedido: string | null; nf: string | null; pagamento: string | null; valorCentavos: number | null; dataAprovacao: string | null; loja: string | null }`
  - `lerConsolidadoD1000(buffer: ArrayBuffer): Promise<{ linhas: LinhaConsolidado[]; lidas: number; semNumeroDeOs: number } | { error: string }>`
    (aba `DETALHADO`, cabeçalho na linha 1, colunas pelo nome: `NUM OS`, `PEDIDO`, `NF`, `PAGAMENTO`, `VALOR TOTAL`,
    `DATA APROVAÇÂO ORÇAMENTO`, `Loja`).
  - `pedidosDaOs(fatPedido: string | null): string[]` (separa por vírgula, apara, sem vazios)
  - `compararD1000(linhas: LinhaConsolidado[], hub: OsParaConferir[]): ItemConferencia[]`, com as regras:
    - `pedido`: grava se a OS não tem pedido e não está cancelada;
    - `div_pedido_diferente`: a OS já tem outro pedido;
    - `div_faturada_consolidado`: a linha tem NF e a OS não está `faturado`;
    - `div_aprovacao_consolidado`: a linha tem data de aprovação e a OS não tem `aprovacao`;
    - `div_valor`;
    - divergência segura a OS inteira, como na Task 6;
    - várias linhas com a mesma OS: os pedidos distintos viram uma lista, e mais de um pedido é `div_pedido_diferente`.

- [ ] **Step 1: Testes:**
  - `só cruza NUM OS de 7 dígitos e conta as linhas sem número`;
  - `grava pedido em OS sem pedido`;
  - `OS com "4503245122, 4503297999" e linha 4503297999 não é divergência`;
  - `NF com OS em pendFat é divergência e não marca faturada`;
  - `arquivo sem aba DETALHADO devolve erro "não parece o consolidado da Profarma"`.
- [ ] **Step 2: Rodar** `npx jest app/obras/ciclo/__tests__/consolidado-d1000` → FAIL.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** `feat(obras): conferência do consolidado da D1000`.

### Task 8: Conferência com o cliente (rota, actions e tela)

**Files:**
- Create: `app/api/obras/ciclo/conferencia/route.ts`
- Create: `app/obras/ciclo/conferencia/page.tsx`, `_conferencia.tsx`, `_actions.ts`
- Test: `app/api/obras/ciclo/conferencia/__tests__/route.test.ts`, `app/obras/ciclo/__tests__/conferencia-actions.test.ts`

**Interfaces:**
- Consumes: Tasks 5, 6 e 7; RPCs `obras_ciclo_gravar_conferencia`, `obras_ciclo_aplicar_conferencia`, `obras_ciclo_ignorar_item` (Task 1).
- Produces:
  - `POST /api/obras/ciclo/conferencia`, multipart com `cliente` (`DPSP` | `D1000`) e `arquivo`. Responde
    `200 { conferenciaId, lidas, cruzadas, atualizacoes, divergencias }` ou `4xx { error }`.
    - Lê o hub por `os in (...)` (os chamados do arquivo, em lotes de 500).
    - Os operadores vêm de `obras_ciclo_operador`.
  - `aplicarConferenciaAction(id: string): Promise<{ ok: true; aplicados: number; pulados: number } | { error: string }>`
  - `ignorarItemAction(itemId: string, motivo: string): Promise<{ ok: true } | { error: string }>`
  - `linkDoArquivoAction(conferenciaId: string): Promise<{ url: string } | { error: string }>` (URL assinada de 60 s, pelo admin, depois da checagem de acesso)

- [ ] **Step 1: Testes da rota:**
  - `sem sessão 401, sem acesso 403`;
  - `arquivo acima de 25 MB 400`;
  - `desk no cartão da D1000 devolve o erro da leitura e não grava nada`;
  - `grava o arquivo em obras-ciclo/conferencias/<uuid>-<nome> e chama gravar_conferencia com os itens`;
  - `falha da RPC remove o arquivo`.

  Testes das actions:
  - `aplicar devolve aplicados e pulados da RPC`;
  - `ignorar exige motivo`;
  - `sem acesso não chama RPC`.
- [ ] **Step 2: Rodar** `npx jest app/api/obras/ciclo/conferencia app/obras/ciclo/__tests__/conferencia-actions` → FAIL.
- [ ] **Step 3: Implementar.** A tela segue a aba "Conferência com o cliente" do mockup v3:
  - cartões DPSP (sugestão semanal) e D1000 (sugestão mensal), com a última conferência e o aviso de vencida;
  - na D1000, a linha "Pedimos à D1000 o número da OS na liberação; quando vier, a nota liga sozinha";
  - depois de "Ler", os blocos "Vai atualizar" e "Divergências" (com Abrir OS e Ignorar com motivo) e o botão "Aplicar N atualizações";
  - o histórico das conferências com o link do arquivo.
- [ ] **Step 4: Rodar** → PASS, mais a suíte do Obras.
- [ ] **Step 5: Commit** `feat(obras): conferência com o relatório do cliente`.

### Task 9: `responderPara` no envio e os três e-mails

**Files:**
- Modify: `app/obras/obras/_lib/enviar.ts` (parâmetro opcional `responderPara?: string` → `replyTo`; `nomeRemetente?: string` → `from: "<nome>" <SMTP_REMETENTE>` quando o remetente não traz nome)
- Create: `app/obras/ciclo/_lib/emails.ts`
- Test: `app/obras/ciclo/__tests__/emails.test.ts`; o teste existente de `enviar.ts` (se houver) recebe `replyTo só quando informado`

**Interfaces:**
- Consumes: `EmailSimples` de `app/obras/obras/comunicacao/_email.ts` (`{ assunto, html, texto }`) e Task 2.
- Produces:
  - `type ItemExtrato = { obraId: string; os: string; loja: string; etapa: 'aprovarOS' | 'pendFat'; dias: number | null; centavos: number }`
  - `montarExtratoCliente(p: { cliente: string; itens: ItemExtrato[]; ensaio: boolean; iriaPara: string[]; hoje: string }): EmailSimples`
    - assunto: `"[ENSAIO] " +` (no ensaio) `"OS de SPOT aguardando aprovação ou liberação · <cliente> · dd/mm"`;
    - o corpo agrupa "Aguardando aprovação" e "Aguardando liberação de faturamento", com totais;
    - pede para responder com os números das OS aprovadas ou liberadas;
    - no ensaio, um aviso "Ensaio: este extrato iria para <lista>";
    - sem margem nem custo.
  - `montarResumoGabriel(p: { hoje: string; mudancas: { os: string; texto: string }[]; paradas30: ItemExtrato[]; puladas: { os: string; etapa: string }[]; conferenciasVencidas: { cliente: string; dias: number | null }[]; clientesSemContato: string[]; ultimoExtrato: { cliente: string; resultado: string; data: string }[] }): EmailSimples`
  - `montarResumoDiretoria(p: { inicio: string; fim: string; cobrancas: { cliente: string; data: string; modo: string }[]; aprovadas: Soma; faturadas: Soma; atual: Soma; anterior: Soma | null; tempoMedioDias: number | null; top5: { os: string; loja: string; dias: number; dono: string; proximoPasso: string }[] }): EmailSimples`
  - HTML na moldura do Obras (copiar o estilo de `comunicacao/_email.ts`, que é `moldura`, sem exportar dela);
    escapar todo texto vindo do banco.

- [ ] **Step 1: Testes:**
  - `extrato no ensaio tem [ENSAIO] e a lista de quem receberia`;
  - `extrato não mostra margem nem custo, só valor`;
  - `extrato escapa nome de loja com <script>`;
  - `resumo do Gabriel lista conferência vencida e cliente sem contato`;
  - `executivo compara com a semana anterior e diz "sem comparação" quando não há anterior`;
  - `enviarEmail passa replyTo só quando responderPara vem`.
- [ ] **Step 2: Rodar** `npx jest app/obras/ciclo/__tests__/emails app/obras/obras` → FAIL.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** → PASS, mais a suíte do Obras (os envios existentes não mudam).
- [ ] **Step 5: Commit** `feat(obras): e-mails do ciclo do cliente e Reply-To no envio`.

### Task 10: Cobranças agendadas (decisão, rota do cron e SQL dos jobs)

**Files:**
- Create: `app/obras/ciclo/_lib/cobranca.ts`
- Create: `app/api/obras/ciclo/cobrancas/route.ts`
- Create: `sdd-sql-obras-ciclo-cliente-cron.sql`
- Test: `app/obras/ciclo/__tests__/cobranca.test.ts`, `app/api/obras/ciclo/cobrancas/__tests__/route.test.ts`

**Interfaces:**
- Consumes: Tasks 2, 3 e 9; `autorizacaoDoCronValida` (`app/api/obras/sincronizar/route.ts`); `createAdminClient`; `enviarEmail`.
- Produces:
  - `type ConfigCliente = { cliente: string; extrato: 'desligado' | 'ensaio' | 'ativo'; ensaioAte: string | null; incluiLiberacao: boolean; responderPara: string | null }`
  - `decidirExtrato(cfg: ConfigCliente, contatos: Contato[], emailGabriel: string | null, hoje: string): { modo: 'nao_envia'; motivo: string } | { modo: 'ensaio'; para: string[]; iriaPara: string[]; aviso?: string } | { modo: 'ativo'; para: string[]; copia: string[]; responderPara: string }`
    - `desligado` → `nao_envia`;
    - `ensaio` antes de `ensaioAte` → `ensaio` para o Gabriel;
    - `ensaio` a partir de `ensaioAte`, ou `ativo` → `ativo` se há contato `aprova`/`libera` e `responderPara`; senão
      `ensaio` com o aviso do que falta;
    - sem `emailGabriel` em modo ensaio → `nao_envia` "sem e-mail do Gabriel".
  - `itensDoExtrato(oss: OsCiclo[], cfg: ConfigCliente, hoje: string): ItemExtrato[]` (`aprovarOS` sem aprovação, mais
    `pendFat` se `incluiLiberacao`; sem OS pulada; só do cliente)
  - `POST /api/obras/ciclo/cobrancas` com `{"tipo":"extrato"|"gabriel"|"diretoria"}`:
    - `runtime = 'nodejs'`, `maxDuration = 180`;
    - `401` sem o segredo `OBRAS_CRON_SECRET`;
    - lê tudo com o admin client;
    - antes de enviar, confere se já existe envio `ok`/`parcial` do mesmo `(tipo, cliente, referencia = hoje)` e pula;
    - grava cada envio em `obras_ciclo_envio`, com `itens` e `totais`; erro de leitura → nada enviado, linha com `resultado = 'nao_enviado'`;
    - falha de SMTP → uma nova tentativa após 60 s;
    - no executivo, `anterior` vem dos `totais` do último envio `diretoria`.
  - `sdd-sql-obras-ciclo-cliente-cron.sql`: os três `cron.schedule` com os horários das Global Constraints, no padrão do job
    `obras-relatorio-diario` (segredo do vault, `net.http_post`, `timeout_milliseconds` 180000), com o comentário "aplicar
    depois do deploy e do ok do Jose".

- [ ] **Step 1: Testes de `cobranca.test.ts`:**
  - `desligado não envia`;
  - `ensaio antes da data vai só ao Gabriel com iriaPara`;
  - `ensaio vencido vira ativo com contatos e responder_para`;
  - `ensaio vencido sem responder_para continua ensaio com aviso`;
  - `sem e-mail do Gabriel não envia ensaio`;
  - `D1000 com incluiLiberacao false não lista pendFat`;
  - `OS pulada fica fora do extrato`.

  Testes da rota:
  - `sem segredo 401`;
  - `segunda execução no mesmo dia não reenvia o extrato do mesmo cliente`;
  - `erro de leitura grava nao_enviado e não chama enviarEmail`;
  - `ensaio manda para o Gabriel com [ENSAIO]`.
- [ ] **Step 2: Rodar** `npx jest app/obras/ciclo/__tests__/cobranca app/api/obras/ciclo/cobrancas` → FAIL.
- [ ] **Step 3: Implementar.** Dados do resumo do Gabriel e do executivo:
  - mudanças em `obras_historico` dos blocos `Esteira` e `Autorização` nas últimas 24 h, só de OS SPOT;
  - aprovadas na semana = linhas `os_aprovada_em` dos últimos 7 dias;
  - faturadas = `marco_faturou` na semana;
  - tempo médio = média de `marco_faturou − marco_exec_fim` das faturadas nos últimos 30 dias;
  - top 5 = maior `diasNaEtapa`, com `vezDaOS(...).destrava` como próximo passo.
- [ ] **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** `feat(obras): cobranças agendadas do ciclo do cliente`.

### Task 11: Tela de Cobranças (contatos e configuração)

**Files:**
- Create: `app/obras/ciclo/cobrancas/page.tsx`, `_cobrancas.tsx`, `_actions.ts`
- Test: `app/obras/ciclo/__tests__/cobrancas-actions.test.ts`

**Interfaces:**
- Consumes: Tasks 3, 9 e 10 (para a prévia: `montarExtratoCliente`, `itensDoExtrato`, `decidirExtrato`).
- Produces (Server Actions):
  - `salvarContatoAction(c: { id?: string; cliente: 'DPSP'|'D1000'; analistaCliente?: string; nome: string; email: string; papeis: string[] }): Promise<{ ok: true } | { error: string }>` (valida e-mail e papéis)
  - `desativarContatoAction(id: string)`
  - `iniciarEnsaioAction(cliente)`: só admin; `extrato = 'ensaio'`, `ensaio_ate = hoje + 14`
  - `adiarEnsaioAction(cliente, novaData)`: só admin
  - `desligarExtratoAction(cliente)`: só admin
  - `salvarConfigClienteAction(cliente, { incluiLiberacao, responderPara })`: só admin
  - `salvarConfigGeralAction({ emailGabriel, emailsDiretoria })`: só admin
  - Admin = `isAdmin` de `@/lib/auth/roles`.

- [ ] **Step 1: Testes:**
  - `contato com e-mail inválido é recusado`;
  - `não admin não inicia ensaio nem edita config`;
  - `iniciar ensaio grava ensaio_ate = hoje + 14`;
  - `sem acesso ao obras nada é gravado`.
- [ ] **Step 2: Rodar** `npx jest app/obras/ciclo/__tests__/cobrancas-actions` → FAIL.
- [ ] **Step 3: Implementar** a tela como a aba "Cobranças do agente" do mockup v3:
  - os três envios, com quem recebe e quando;
  - faixa do estado de cada cliente (desligado, ensaio até dd/mm, ativo);
  - prévia do extrato com os dados de hoje;
  - histórico dos últimos 30 envios;
  - contatos editáveis;
  - os controles de admin aparecem só para admin.
- [ ] **Step 4: Rodar** → PASS, mais a suíte do Obras.
- [ ] **Step 5: Commit** `feat(obras): tela de cobranças e contatos do ciclo do cliente`.

### Task 12: Fonte e prova dos marcos na ficha da OS

**Files:**
- Create: `app/obras/ciclo/_lib/marcos.ts`
- Modify: `app/obras/obra/[id]/page.tsx` (ler as provas da OS) e `app/obras/obra/[id]/_ficha.tsx` (bloco `Esteira`, ~linha 238)
- Create: action `abrirProvaAction(provaId: string)` em `app/obras/ciclo/_actions-prova.ts` (URL assinada de 60 s)
- Test: `app/obras/ciclo/__tests__/marcos.test.ts`

**Interfaces:**
- Produces: `fonteDoMarco(historico: { campo: string; motivo: string | null; quem: string; created_at: string }[], campo: 'os_aprovada_em' | 'marco_fechou_os' | 'marco_faturou'): { fonte: string; quem: string; em: string } | null`.
  Usa a linha mais recente do campo; sem `motivo`, a fonte é "manual".

- [ ] **Step 1: Testes:**
  - `fonte do desk vem do motivo`;
  - `sem motivo é manual com o e-mail`;
  - `pega a linha mais recente`.
- [ ] **Step 2: Rodar** `npx jest app/obras/ciclo/__tests__/marcos` → FAIL.
- [ ] **Step 3: Implementar.** Na esteira, cada marco do ciclo mostra a data, a fonte e o link "prova" (ou a etiqueta
  "sem prova"). Não mexer em outras partes da ficha.
- [ ] **Step 4: Rodar** → PASS, mais a suíte do Obras.
- [ ] **Step 5: Commit** `feat(obras): fonte e prova dos marcos na ficha da OS`.

### Task 13: Faxina, documentação e resumo para o Jose

**Files:**
- Create: `docs/obras/2026-12-02-faxina-d1000-aprovadas.sql`:
  - as 18 OS D1000 em `aprovarOS` com `aprovacao` vão para `fecharOS`;
  - lista fechada de ids lida por `SELECT` (só leitura) e escrita no arquivo;
  - guarda `etapa = 'aprovarOS' and aprovacao is not null and cliente = 'D1000'`, `row_count = 1`, histórico com motivo "Faxina 02/12: já aprovada";
  - aborta tudo se uma OS falhar;
  - **não executar.**
- Modify: `.claude/rules/obras.md` (seção curta "Ciclo do cliente (SPOT)": rotas, tabelas, funções, o que não é aplicado ainda)
- Modify: `docs/DIVIDAS.md`:
  - a policy `ALL` em `obras_obra` permite update direto sem histórico [mapa §1.4];
  - a nota pulada não volta a ser tentada [mapa §2.1].
- Create: `docs/obras/2026-12-02-resumo-da-madrugada-ciclo.md`:
  - o que foi construído;
  - o que **não** foi aplicado (os dois SQL, a faxina, os jobs);
  - a ordem para ir ao ar: SQL principal → roteiro de verificação → deploy → configurar e-mails e contatos → SQL dos jobs → iniciar o ensaio;
  - as perguntas da spec §10 e as escolhas da §9.

- [ ] **Step 1:** Escrever os arquivos.
- [ ] **Step 2:** Rodar a suíte do Obras inteira e `npx tsc --noEmit -p .` (ou `npm run build` sem variáveis de produção, se o tsc não bastar) e anotar o resultado no resumo.
- [ ] **Step 3: Commit** `docs(obras): faxina, regras e resumo da madrugada do ciclo do cliente`.
