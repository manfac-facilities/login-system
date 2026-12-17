# OS faturada antes da etapa — plano de construção

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a nota do Financeiro vira um selo ao lado da etapa (sem mover a OS), a OS SPOT que chega em Pendente faturamento
com a nota cobrindo o valor vira Faturado sozinha, nota maior ajusta o valor com check na Fila do Gabriel, e as telas
(Base, ficha, Programação, Ciclo, Financeiro) mostram tudo isso.

**Architecture:** banco primeiro: um SQL novo do hub recria `obras_marcar_faturada`/`obras_desmarcar_faturada`, cria a
regra `obras_faturar_se_coberta` (gatilho de restrição adiado em `obras_obra` + gatilho em `obras_nota_externa`) e a
tabela `obras_valor_pela_nota` com o RPC do check. No app, uma função pura de selo (`app/obras/_lib/nota-selo.ts`) é
lida por todas as telas a partir de `etapa`, `valor`, `fat_nfse` e da soma de `obras_ciclo_faturado_lote`. O Financeiro
ganha só o texto do evento (SQL 060), o `com_selo` no retorno e os textos da tela.

**Tech Stack:** Next.js (ler `node_modules/next/dist/docs/` antes de código novo), Supabase Postgres (migrations à mão),
Tailwind v4; hub com Jest + Testing Library; Financeiro (repo separado) com Vitest + PGlite.

**Spec:** `docs/superpowers/specs/2026-12-16-faturada-antes-da-etapa-design.md` (aprovada pelo Jose em 16/12/2026).
Mockup aprovado (versão 4): `docs/obras/mockups/2026-12-16-mockup-faturada-antes-da-etapa.html`. Pedido literal:
`docs/cliente/2026-12-16-faturada-antes-da-etapa.md`.

## Global Constraints

- Português do Brasil em tela, comentário, mensagem de erro e commit. Commits terminam com
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Só SPOT (`modalidade = 'spot'`). OBRA continua exatamente como hoje (sem selo, sem regra, sem ajuste de valor).
- Território dinheiro e dado de cliente: **na dúvida, a OS não vira Faturado e nada é escrito.**
- A nota nunca muda a etapa. A única mudança automática é `pendFat` → `faturado` quando a soma cobre o valor.
- Nunca gravar a data da nota em `aprovacao`/`os_aprovada`/`marco_os_aprov`.
- Leitura que falha nunca vira zero, "sem nota" nem "coberta": sem a soma, o selo mostra só `Faturada · NF …` pela lista.
- SQL: guardas com `is not true`; `security definer` sempre com `search_path` fixo; função interna sem execute para
  `public`/`anon`/`authenticated`; arquivo idempotente com seção 0, `begin;`…`commit;`, verificação `N/N OK` e rollback
  (`.claude/rules/sql.md`).
- Textos de tela (mockup v4, aprovados, não reescrever): `Faturada · NF 1831` · `Faturada em parte · falta R$ 113,00` ·
  `Cancelada com nota · NF 1710` · `nota maior: R$ 624,15` · `aprovada pela nota · data a confirmar` ·
  `Já faturadas, esperando a etapa` · `Faturadas em parte` · `Canceladas com nota` · `Valor ajustado pela nota — conferir` ·
  `Conferido` · `Faturadas sem execução` · `Faturadas com pendência` · `Aprovação a confirmar`.
- Cores: selo cheio branco preenchido (texto `#0a1628`), em parte com borda tracejada branca, cancelada `#ff4d6d`, nota maior
  `#f4b73f`; resto do tema do hub (`#0a1628`, `#0d2050`, `#f05a28`, `#94a3b8`, `#1e3a5f`).
- Nenhum `export type` em arquivo `'use server'` (derruba a tela em runtime; `.claude/rules/obras.md`, armadilha 1).
- Testes do hub: `npx jest <caminho>` (o `npm test` da raiz varre `manfac-site/`, que tem 7 suítes quebradas que não são
  do hub). Financeiro: `npx vitest run <arquivo>`.
- **Nada em produção sem o ok explícito do Jose:** nem o roteiro com rollback, nem o SQL, nem a carga, nem deploy.
  Subagente nunca escreve no banco e nunca publica mockup.
- No Financeiro, trabalhar num worktree novo; não tocar nos PDFs não commitados do checkout principal
  (`C:/Users/jguil/claude/financeiro`).

## Review Focus

1. **Nota autorizada à noite** (`autorizada_em` = 16/12 01:30 UTC, 22:30 de 15/12 em São Paulo): `marco_faturou` e
   `desde_etapa` = 15/12, não 16/12. Caso 13 do roteiro (Task 4).
2. **A soma não pôde ser lida** (`obras_ciclo_faturado_lote` falha) na Base, ficha ou Programação: o selo aparece como
   `Faturada · NF …` pela lista, o indicador diz "soma indisponível", nada some e nada vira zero. Testes nas Tasks 7 e 9.
3. **Duas pessoas clicam "Conferido" no mesmo ajuste** (ou duas abas): a segunda vê "Este ajuste já foi conferido por X em
   dd/mm/aaaa." e a fila relê, sem erro genérico. Caso 23 do roteiro e teste da action (Task 11).
4. **Alguém devolve uma OS de Faturado para Pendente faturamento na ficha** com nota que cobre: ela volta a Faturado no fim
   da gravação, com a linha da ida e a da volta no histórico, em ordem. Caso 14 do roteiro (Task 4).
5. **`fat_nfse` sujo** (`"0000000001831, ,1874 "`): a tela mostra `NF 1831, 1874`. Teste de `numerosDaNota` (Task 6).

---

## Mapa de arquivos

**Hub (`C:/Users/jguil/claude/login-system`, ramo `feat/obras-faturada-antes-da-etapa`)**

| Arquivo | Papel |
|---|---|
| `sdd-sql-obras-faturada-antes-da-etapa.sql` (novo) | Toda a mudança de banco do hub |
| `__tests__/sql-obras-faturada-antes-da-etapa.test.ts` (novo) | Teste de texto do SQL e da cópia no roteiro |
| `docs/obras/2026-12-16-verificacao-faturada-antes-da-etapa.sql` (novo) | Roteiro de comportamento com rollback |
| `docs/obras/2026-12-16-faturada-antes-da-etapa-carga.sql` (novo) | Carga inicial (roda uma vez, com ok) |
| `app/obras/_lib/nota-selo.ts` (novo) + `app/obras/__tests__/nota-selo.test.ts` | Regra pura do selo |
| `app/obras/_ui/selo-nota.tsx` (novo) | Pílula do selo e do aviso "nota maior" |
| `app/obras/base/{page.tsx,_regras.ts,_etiquetas.tsx,_filtros.tsx,_visao.tsx,_table.tsx,_kanban.tsx}` | Base |
| `app/obras/obra/[id]/{page.tsx,_ficha.tsx,_bloco-autorizacao.tsx}` + `_nota-emitida.tsx` (novo) | Ficha |
| `app/obras/programacao/_lib/{classificacao.ts,leitura.ts,filtros.ts}`, `_ui/painel-os.tsx`, `_quadro.tsx` | Programação |
| `app/obras/ciclo/_lib/{tipos.ts,leitura.ts,vez.ts,painel.ts}`, `_painel.tsx`, `page.tsx` | Ciclo |
| `app/obras/ciclo/fila/{page.tsx,_fila.tsx}` + `_ajustes.tsx`, `_actions.ts` (novos) | Fila do Gabriel |
| `docs/DIVIDAS.md`, `.claude/rules/sql.md`, `.claude/rules/obras.md` | Registro |

**Financeiro (worktree novo `C:/Users/jguil/claude/financeiro-faturada-antes-da-etapa`, ramo `feat/faturada-antes-da-etapa`)**

| Arquivo | Papel |
|---|---|
| `supabase/hub-install/060_fin_fat_texto_obras_selo.sql` (novo) + `tests/fat-texto-obras-selo-sql.test.ts` | Texto do evento |
| `lib/faturamento/etapas-obras.ts` (novo) | Etapas antes de `pendFat` e nomes de tela |
| `lib/faturamento/{repositorio-entrega.ts,entregar.ts,tela-envio.ts,conferir.ts,tipos.ts}` | `com_selo`, selo na tela, textos |
| `components/faturamento/tabela-notas.tsx` | Vermelho e rótulo do botão quando há cancelada |
| `docs/DIVIDAS.md` | Repescagem redundante |

---

## Banco do hub (Tasks 1–5)

As quatro primeiras tasks escrevem **um arquivo só**, `sdd-sql-obras-faturada-antes-da-etapa.sql`, em seções numeradas.
Modelo de forma e de teste: `sdd-sql-obras-spot-financeiro.sql` e `__tests__/sql-obras-spot-financeiro.test.ts` (as
funções de `marcar`/`desmarcar` desse arquivo são **idênticas** às de produção, conferido por md5 em 16/12/2026).

### Task 1: SQL — seção 0, campos do histórico, notas da OS, tabela e check do valor

**Files:**
- Create: `sdd-sql-obras-faturada-antes-da-etapa.sql` (seções 0 a 4)
- Create: `__tests__/sql-obras-faturada-antes-da-etapa.test.ts`

**Interfaces:**
- Produces:
  - `public.obras_spot_notas(p_obra uuid) returns table(nfse text, data date, centavos bigint)`: as mesmas notas que
    `obras_spot_faturado_centavos` soma, uma linha por nota. Financeiro: `nfse = btrim(n.nfse_numero)`,
    `data = coalesce((n.autorizada_em at time zone 'America/Sao_Paulo')::date, <hoje SP>)`,
    `centavos = coalesce(nob.valor_centavos, n.valor_total_centavos)`; externa: `nfse`, `emitida_em`, `valor_centavos`.
    `stable security definer`, `search_path = pg_catalog, public`; execute só `service_role`.
  - `public.obras_registrar_valor_pela_nota(p_obra uuid, p_antes numeric, p_depois numeric, p_nfse text, p_quem text, p_quando timestamptz) returns void`:
    grava a linha de histórico (bloco `Esteira`, campo `valor`, `de = obras_reais_txt(round(p_antes*100))`,
    `para = obras_reais_txt(round(p_depois*100))`, motivo `'NFS-e ' || p_nfse || ' maior que o valor da OS: valor passa a ser o faturado'`)
    e a linha em `obras_valor_pela_nota`. **Não** faz o `update` do valor (quem chama faz, no mesmo update da etapa).
    `security definer`; execute só `service_role`.
  - Tabela `public.obras_valor_pela_nota`: `id uuid pk default gen_random_uuid()`, `obra_id uuid not null references
    public.obras_obra(id) on delete cascade`, `nfse text not null`, `valor_antes numeric not null`,
    `valor_depois numeric not null`, `ajustado_em timestamptz not null default now()`, `conferido_por text`,
    `conferido_em timestamptz`; checks `obras_valor_pela_nota_sobe (valor_depois > valor_antes)` e
    `obras_valor_pela_nota_conferencia ((conferido_por is null) = (conferido_em is null))`; índice em `obra_id` e índice
    parcial `where conferido_em is null`. RLS ligada; `revoke all ... from anon, authenticated`; `grant select ... to
    authenticated`; uma policy só, `for select to authenticated using ((select public.obras_has_access()))`.
  - `public.obras_conferir_valor_pela_nota(p_id uuid) returns jsonb` (`{id, conferido_por, conferido_em}`): `security
    definer`, `search_path = public`; guarda `obras_has_access() is not true` → `'OBRAS_VALOR_NOTA: sem acesso ao Gestão de
    Obras'` (42501); e-mail do JWT (`nullif(lower(trim(auth.jwt() ->> 'email')), '')`) nulo → `'OBRAS_VALOR_NOTA: sessão
    sem e-mail'` (28000); `update ... where id = p_id and conferido_em is null`; sem linha: se o id existe →
    `'OBRAS_VALOR_NOTA: Este ajuste já foi conferido por <quem> em dd/mm/aaaa.'` (22023), senão `'OBRAS_VALOR_NOTA: ajuste
    não encontrado'` (P0002). Execute: `authenticated`; revoke de `public, anon`.
  - `obras_historico_campo_check` = a lista de hoje (23 valores, ver consulta abaixo) + `'nota antes da etapa'` +
    `'faturado automático'`.

- [ ] **Step 1: Escreva o teste de texto que falha**

Em `__tests__/sql-obras-faturada-antes-da-etapa.test.ts`, com os helpers `corpo(nome)` e `tabela(nome)` copiados de
`__tests__/sql-obras-batimento.test.ts`:
- `o arquivo existe e é uma transação` → contém `begin;` e `commit;`, e a seção 0 tem `'Nada foi alterado'`.
- `seção 0 confere marcar e desmarcar antes de recriar` → o arquivo contém os md5 `7b5a3997818d6ced3408d7a4f318a2d3`
  (marcar) e `fedd19ec239062da68f034dd15d9c2d2` (desmarcar) e o marcador `faturada-antes-da-etapa`.
- `o check do histórico aceita os dois campos novos e mantém os 23` → o `add constraint obras_historico_campo_check`
  contém `'nota antes da etapa'`, `'faturado automático'`, `'faturamento parcial'`, `'fat_pedido'` e `'pcm'`.
- `obras_valor_pela_nota: colunas, checks e RLS só de leitura` → `tabela('obras_valor_pela_nota')` tem as 8 colunas e os
  dois checks; o arquivo tem `enable row level security`, `grant select on public.obras_valor_pela_nota to
  authenticated`, a policy `for select` com `(select public.obras_has_access())` e **nenhuma** policy `for insert`,
  `for update`, `for delete` ou `for all` nessa tabela.
- `obras_conferir_valor_pela_nota: guarda, e-mail e uma vez só` → `corpo(...)` contém `security definer`,
  `obras_has_access() is not true`, `auth.jwt() ->> 'email'`, `conferido_em is null`; grant para `authenticated`.
- `funções internas só para service_role` → para `obras_spot_notas` e `obras_registrar_valor_pela_nota`:
  `security definer`, `revoke execute ... from public, anon, authenticated` e `grant execute ... to service_role`.

- [ ] **Step 2: Rode e veja falhar**

Run: `npx jest __tests__/sql-obras-faturada-antes-da-etapa.test.ts`
Expected: FAIL (arquivo não existe).

- [ ] **Step 3: Escreva as seções 0 a 4 do SQL**

Cabeçalho no padrão dos `sdd-sql-obras-*.sql`: "NÃO APLICADO", o que muda, ordem de deploy da spec §5.6, rollback no fim.
Seção 0 (aborta, nada alterado) quando faltar `obras_has_access()`, `obras_spot_faturado_centavos(uuid)`,
`obras_reais_txt(bigint)`, `obras_ciclo_faturado_lote(uuid[])`, `obras_marcar_faturada(uuid[],text,text,text,date,text)`,
`obras_desmarcar_faturada(uuid[],text,text)`, `obras_nota_externa`, `fin_fat_notas`, `fin_fat_nota_obras`; quando o check
do histórico não estiver nos 23 valores de hoje nem na lista nova (reaplicação); e quando o corpo de
`obras_marcar_faturada`/`obras_desmarcar_faturada` (`md5(regexp_replace(prosrc, '\s+', '', 'g'))`) não for o md5 de
hoje **nem** contiver o marcador `faturada-antes-da-etapa` (alguém mudou a função depois de 16/12: parar). Os 23 valores
de hoje: `select pg_get_constraintdef(oid) from pg_constraint where conname = 'obras_historico_campo_check'`.

- [ ] **Step 4: Rode e veja passar**

Run: `npx jest __tests__/sql-obras-faturada-antes-da-etapa.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add sdd-sql-obras-faturada-antes-da-etapa.sql __tests__/sql-obras-faturada-antes-da-etapa.test.ts
git commit -m "feat(obras): SQL da nota antes da etapa — campos, notas da OS e check do valor ajustado"
```

### Task 2: SQL — `obras_marcar_faturada` e `obras_desmarcar_faturada` com o selo

**Files:**
- Modify: `sdd-sql-obras-faturada-antes-da-etapa.sql` (seções 5 e 6)
- Modify: `__tests__/sql-obras-faturada-antes-da-etapa.test.ts`

**Interfaces:**
- Consumes: `obras_registrar_valor_pela_nota`, `obras_reais_txt`, `obras_spot_faturado_centavos` (Task 1).
- Produces: as duas funções com a **mesma assinatura, `security invoker`, execute só `service_role`** (como hoje). O
  retorno de `obras_marcar_faturada` ganha `com_selo: [{id, etapa}]`; desmarcar continua `{marcadas, puladas}`.

Partir do corpo de `sdd-sql-obras-spot-financeiro.sql` (seções 6 e 7) e pôr o comentário `-- faturada-antes-da-etapa`
dentro de cada corpo. Mudanças (spec §5.2 a, c, f):

**marcar**, dentro do laço, antes do teste `etapa is distinct from 'pendFat'`:
- SPOT com etapa em `definir, levantamento, andamento, paralisado, relatorio, aprovarOS, fecharOS` (com ou sem valor):
  mesma montagem de lista da parcial (`v_ja`, `v_lista`), `update` só de `atualizacao`, `fat_nfse`, `fat_pedido`,
  `fat_folhas` (último não vazio, como a parcial); se `v_ja is not true`, uma linha de histórico (bloco `Esteira`, campo
  `nota antes da etapa`, `de` nulo, `para = 'NFS-e ' || v_nfse || ' · etapa mantida (' || <nome> || ')'`, motivo
  `v_motivo`); acrescenta `{id, etapa}` a `com_selo`; `continue`. Nomes de etapa iguais a `app/obras/_lib/tipos.ts`:
  definir "Aguardando definição", levantamento "Levantamento", andamento "Em andamento", paralisado "Paralisado",
  relatorio "Relatório de entrega", aprovarOS "Executado - pendente aprovação OS", fecharOS "Fechar OS",
  cancelado "Cancelada".
- SPOT `cancelado`: a mesma escrita e a mesma linha (nome "Cancelada"), mas vai para `puladas` (não para `com_selo`).
- No caminho cheio (`pendFat`, SPOT com valor, `v_faturado >= v_alvo`): no **mesmo** `update`,
  `valor = case when v_faturado > v_alvo then v_faturado / 100.0 else o.valor end`; se subiu,
  `perform obras_registrar_valor_pela_nota(v_id, v_antes.valor, v_faturado / 100.0, v_lista, btrim(p_quem), v_quando)`.
- Todo o resto igual a hoje (OBRA, `faturado`, OS inexistente, parcial, SPOT sem valor em `pendFat`).

**desmarcar**: a condição SPOT passa a aceitar também as 7 etapas acima e `cancelado`. Nelas: só a lista muda (como a
parcial), `fat_pedido`/`fat_folhas` zerados se a lista esvaziar, linha de histórico campo `nota antes da etapa`,
`de = 'NFS-e ' || v_nfse`, `para` nulo, motivo `v_motivo`; o id entra em `marcadas`. Etapa e marcos intactos.
`faturado`/`pendFat` iguais a hoje. Nada aqui mexe em `valor` (decisão 12 da spec: o valor ajustado não volta sozinho).

- [ ] **Step 1: Acrescente ao teste**
  - `marcar devolve com_selo e mantém a assinatura` → `corpo('obras_marcar_faturada')` contém `'com_selo'`,
    `'nota antes da etapa'`, `'etapa mantida'`, `security invoker`, `faturada-antes-da-etapa`, e as 7 etapas; grant só
    `service_role`, revoke de `public, anon, authenticated`.
  - `marcar ajusta o valor no caminho cheio` → contém `v_faturado > v_alvo` e `obras_registrar_valor_pela_nota`.
  - `marcar não muda etapa fora de pendFat` → no trecho entre `'nota antes da etapa'` e o primeiro `continue` não aparece
    `etapa =`, `desde_etapa` nem `marco_`.
  - `desmarcar aceita as etapas antes de pendFat e a cancelada, sem mexer no valor` → contém `'cancelado'`,
    `'nota antes da etapa'` e não contém `valor =`.
- [ ] **Step 2:** `npx jest __tests__/sql-obras-faturada-antes-da-etapa.test.ts` → FAIL nos 4 novos.
- [ ] **Step 3:** escreva as seções 5 e 6.
- [ ] **Step 4:** mesmo comando → PASS.
- [ ] **Step 5: Commit** `feat(obras): marcar e desmarcar a nota fora de Pendente faturamento (selo)`

### Task 3: SQL — a regra "chegou em Pendente faturamento, vira Faturado"

**Files:**
- Modify: `sdd-sql-obras-faturada-antes-da-etapa.sql` (seção 7)
- Modify: `__tests__/sql-obras-faturada-antes-da-etapa.test.ts`

**Interfaces:**
- Consumes: `obras_spot_notas`, `obras_registrar_valor_pela_nota` (Task 1).
- Produces:
  - `public.obras_faturar_se_coberta(p_obra uuid) returns boolean` (true = virou Faturado). `security definer`,
    `search_path = pg_catalog, public`; execute só `service_role`.
  - `public.obras_obra_faturar_se_coberta_gatilho() returns trigger` e o gatilho de restrição
    `obras_obra_faturar_se_coberta` (`after update of etapa, valor on public.obras_obra deferrable initially deferred
    for each row when (new.modalidade = 'spot' and new.etapa = 'pendFat' and (old.etapa is distinct from new.etapa or
    old.valor is distinct from new.valor))`). Nos testes, dispara com
    `set constraints public.obras_obra_faturar_se_coberta immediate`.
  - `public.obras_nota_externa_reavaliar() returns trigger` e o gatilho `obras_nota_externa_reavaliar`
    (`after insert on public.obras_nota_externa for each row`).

Algoritmo de `obras_faturar_se_coberta` (decide o que a spec §5.2 b deixa para quem constrói):

```
v_quando := clock_timestamp()   -- a linha automática fica DEPOIS da linha da ida para pendFat (o histórico ordena por created_at)
begin
  select … for update; sai com false se não achou, não é SPOT ou etapa <> 'pendFat'
  v_soma := obras_spot_faturado_centavos(p_obra); sai com false se v_soma <= 0
  v_alvo := round(valor*100); sai com false se v_alvo não nulo e v_soma < v_alvo
  v_data := max(data) de obras_spot_notas(p_obra)
  v_nfs  := coalesce(nullif(btrim(fat_nfse), ''), string_agg(nfse) de obras_spot_notas)
  update: etapa 'faturado'; desde_etapa v_data; atualizacao hoje; etapa_por 'financeiro@hub'; etapa_em v_quando;
          marco_relatorio/marco_fechou_os/marco_liberou_fat/marco_exec_fim = coalesce(…, hoje);
          marco_faturou = coalesce(marco_faturou, v_data);
          valor = case when v_alvo is not null and v_soma > v_alvo then v_soma/100.0 else valor end
  histórico: igual ao caminho cheio de obras_marcar_faturada (linha 'etapa' Pendente faturamento → Faturado e uma por
             marco que mudou), quem 'financeiro@hub', motivo 'NFS-e ' || v_nfs || ' já emitida (faturada antes da etapa)'
  se o valor subiu: perform obras_registrar_valor_pela_nota(..., v_nfs, 'financeiro@hub', v_quando)
  return true
exception when others then
  insert obras_historico (bloco 'Esteira', campo 'faturado automático', para 'não aplicado: ' || left(sqlerrm, 200),
                         motivo 'chegou em Pendente faturamento com nota que cobre o valor', quem 'financeiro@hub', created_at v_quando)
  return false
end
```

O gatilho chama `perform obras_faturar_se_coberta(new.id); return null;`. O de nota externa faz o mesmo com
`new.obra_id`. Nenhum dos dois levanta erro.

- [ ] **Step 1: Acrescente ao teste**
  - `a regra é um gatilho de restrição adiado` → o arquivo contém `create constraint trigger obras_obra_faturar_se_coberta`,
    `deferrable initially deferred`, `after update of etapa, valor` e `new.etapa = 'pendFat'`.
  - `a regra nunca derruba quem chamou` → `corpo('obras_faturar_se_coberta')` contém `exception when others` e
    `'faturado automático'`, e `clock_timestamp()`.
  - `a regra só age em SPOT coberta` → contém `'spot'`, `'pendFat'`, `v_soma < v_alvo` e `'financeiro@hub'`.
  - `nota externa reavalia` → contém `after insert on public.obras_nota_externa`.
  - `a regra é interna` → revoke de `public, anon, authenticated` e grant só `service_role` em `obras_faturar_se_coberta`.
- [ ] **Step 2:** jest → FAIL nos novos.
- [ ] **Step 3:** escreva a seção 7.
- [ ] **Step 4:** jest → PASS.
- [ ] **Step 5: Commit** `feat(obras): OS em Pendente faturamento com nota que cobre vira Faturado sozinha`

### Task 4: SQL — verificação, rollback, roteiro de comportamento e dívidas

**Files:**
- Modify: `sdd-sql-obras-faturada-antes-da-etapa.sql` (verificação depois do `commit;` e rollback no fim)
- Create: `docs/obras/2026-12-16-verificacao-faturada-antes-da-etapa.sql`
- Modify: `__tests__/sql-obras-faturada-antes-da-etapa.test.ts`
- Modify: `docs/DIVIDAS.md`

**Interfaces:**
- Consumes: tudo das Tasks 1–3.

**Verificação pós-commit** (uma linha por invariante, `OK`/`*** FALHOU ***`, última linha `RESUMO: N/N OK`): as 6 funções
existem com o `prosecdef` e o `search_path` esperados; execute das internas só para `service_role`; `obras_conferir_valor_pela_nota`
executável por `authenticated` e não por `anon`; `obras_marcar_faturada`/`obras_desmarcar_faturada` com a assinatura de
antes e o marcador no corpo; tabela com RLS e só a policy de select; o check com os 25 valores; o gatilho de restrição
adiado e o gatilho de nota externa existem.

**Rollback** (comentado no fim, só depois de reverter os apps): recriar `marcar`/`desmarcar` a partir de
`sdd-sql-obras-spot-financeiro.sql` (seções 6 e 7); `drop trigger` dos dois gatilhos; `drop function` das 5 novas;
`drop table obras_valor_pela_nota` (**perde os checks já dados**; antes, exportar a tabela); o check do histórico só volta
aos 23 sem linhas com os campos novos.

**Roteiro** no padrão de `docs/obras/2026-11-01-verificacao-obras-spot-financeiro.sql` (copiar `pg_temp.jwt`,
`pg_temp.como`, `pg_temp.reg`, `pg_temp.rec`, `pg_temp.nota` com um parâmetro novo `p_autorizada timestamptz default
null`, `pg_temp.cancelar`, `pg_temp.marcar`): migration copiada literal entre `>>> MIGRATION` e `<<< MIGRATION`; fixture
`TESTE-FATURADA-<n>` e e-mails `.invalid`; cada caso num `do $$ … $$` que termina em erro; bloco final termina em erro com
`RESUMO: 27/27 OK`. Casos:

| # | Caso | Esperado |
|---|---|---|
| 1 | marcar em `andamento` | etapa, `desde_etapa` e marcos iguais; `fat_nfse = '1831'`; 1 linha `nota antes da etapa` com `NFS-e 1831 · etapa mantida (Em andamento)`; `com_selo` com o id; `marcadas` vazio |
| 2 | marcar em cada uma de `definir, levantamento, paralisado, relatorio, aprovarOS, fecharOS` | etapa mantida, id em `com_selo` |
| 3 | mesma NF duas vezes em `andamento` | `fat_nfse` sem repetir; 1 linha só |
| 4 | segunda NF | `fat_nfse = '1831, 1874'` |
| 5 | marcar em `cancelado` | `fat_nfse` gravado, 1 linha, etapa `cancelado`, id em `puladas`, fora de `com_selo` |
| 6 | OBRA em `andamento` | `puladas`; nada gravado |
| 7 | `pendFat` com nota igual ao valor (regressão) | Faturado como hoje |
| 8 | `pendFat` em parte (regressão) | fica; linha `faturamento parcial` |
| 9 | `andamento` com nota que cobre → update para `pendFat` + `set constraints … immediate` | Faturado; `marco_faturou` = data da nota; `etapa_por = 'financeiro@hub'`; linha da volta com `created_at` maior que a da ida |
| 10 | `andamento` com nota em parte → `pendFat` | fica `pendFat`; nenhuma linha de etapa automática |
| 11 | `pendFat` em parte, valor corrigido para a soma | Faturado |
| 12 | `pendFat` em parte + `obras_nota_externa` que completa | Faturado |
| 13 | nota com `autorizada_em = '2026-12-16 01:30+00'` → `pendFat` | `marco_faturou = 2026-12-15` e `desde_etapa = 2026-12-15` |
| 14 | Faturado coberto, update manual para `pendFat` | volta Faturado; histórico tem `Faturado → Pendente faturamento` e depois `Pendente faturamento → Faturado` |
| 15 | desmarcar em `andamento` | NF sai da lista, etapa mantida, 1 linha, id em `marcadas` |
| 16 | desmarcar Faturado que deixa de cobrir (regressão) | volta `pendFat` |
| 17 | nota maior por marcar em `pendFat` (R$ 397,12 × nota R$ 624,15) | Faturado; `valor = 624.15`; linha `valor` `R$ 397,12` → `R$ 624,15`; 1 linha em `obras_valor_pela_nota` sem conferência |
| 18 | nota maior pela regra (`andamento` → `pendFat`) | igual ao 17 |
| 19 | nota maior e depois desmarcar | valor continua 624.15; a linha da tabela continua |
| 20 | check como `authenticated` com acesso | `conferido_por` = e-mail; `conferido_em` preenchido |
| 21 | check sem acesso | RECUSADO (`OBRAS_VALOR_NOTA`) |
| 22 | check sem e-mail no JWT | RECUSADO |
| 23 | check duas vezes | a segunda RECUSADA com `já foi conferido por` |
| 24 | `authenticated` faz insert/update/delete na tabela e chama as 3 internas | tudo RECUSADO |
| 25 | `anon` lê a tabela | RECUSADO ou 0 linhas |
| 26 | erro dentro da regra (no caso, `alter table obras_valor_pela_nota add constraint t check (false)` + nota maior → `pendFat`) | OS fica `pendFat`; linha `faturado automático` `não aplicado: …`; o update de quem chamou permanece |
| 27 | SPOT sem valor em `andamento` com nota → `pendFat` | Faturado; `valor` nulo; nada em `obras_valor_pela_nota` |

- [ ] **Step 1: Acrescente ao teste** `o roteiro tem a migration idêntica` (o trecho entre `>>> MIGRATION` e `<<< MIGRATION`
  é igual ao arquivo entre `begin;` e `commit;`, como em `__tests__/sql-obras-batimento.test.ts`) e `o roteiro cobre os 27
  casos` (contém `RESUMO` e `/27`).
- [ ] **Step 2:** jest → FAIL.
- [ ] **Step 3:** escreva verificação, rollback e roteiro. Em `docs/DIVIDAS.md`, seção de 16/12/2026: (a) `marco_faturou`
  com a data da nota faz o SLA "Pendente faturamento → NF" do painel dar dias negativos e tira do e-mail de sexta a OS cuja
  nota é de semana anterior (já acontecia com a repescagem); (b) o caminho que levou as Petrópolis 5 e 2 de "Aguardando
  definição" a Faturado em 11/11 não foi identificado; (c) `obras_nota_externa` inserida não entra em `fat_nfse`: fora de
  `pendFat` o selo só aparece se alguém puser o número na lista.
- [ ] **Step 4:** jest → PASS. **O roteiro não roda aqui**: ele roda em produção, com rollback, só com o ok do Jose (ver
  "Depois do código").
- [ ] **Step 5: Commit** `test(obras): verificação e roteiro com rollback da nota antes da etapa`

### Task 5: Carga inicial

**Files:**
- Create: `docs/obras/2026-12-16-faturada-antes-da-etapa-carga.sql`

**Interfaces:**
- Consumes: `obras_spot_notas`, `obras_faturar_se_coberta`, `obras_registrar_valor_pela_nota`.

Duas partes. **A (só leitura, para mostrar ao Jose):** as OS SPOT com `obras_spot_faturado_centavos > 0` fora de
Faturado (etapa, valor, soma, `fat_nfse` atual, números que faltam na lista) e as SPOT Faturado com soma > valor e
`marco_faturou >= '2026-12-01'`. **B (transação):**
1. Guarda: as funções e a tabela existem; senão aborta.
2. Para cada OS da parte A fora de Faturado: acrescenta à lista os números de `obras_spot_notas` que faltam (sem repetir,
   ordem de data); se a etapa é uma das 7 antes de `pendFat` ou `cancelado` e algo entrou, 1 linha `nota antes da etapa`
   (mesmo texto da Task 2), `quem = 'carga-faturada-antes-da-etapa@hub'`.
3. `perform obras_faturar_se_coberta(id)` para as que estão em `pendFat`.
4. Valor das Faturado de dezembro com nota maior: lista fixa das 12 (os, valor esperado antes, soma esperada) medida em
   16/12/2026; se alguma não bater com o banco, **aborta tudo**; senão `update valor` + `obras_registrar_valor_pela_nota`
   (`quem = 'carga-faturada-antes-da-etapa@hub'`).

| OS | antes | depois | | OS | antes | depois |
|---|---|---|---|---|---|---|
| 1226-005400 | 352,12 | 615,04 | | 0726-018452 | 692,12 | 800,96 |
| 1226-007966 | 727,12 | 835,96 | | 0826-004044 | 1.293,54 | 1.362,52 |
| 1226-007967 | 682,12 | 790,96 | | 2735992 | 1.001,56 | 1.101,56 |
| 1226-007968 | 772,12 | 880,96 | | 3246329 | 913,60 | 913,90 |
| 1226-007969 | 682,12 | 790,96 | | 3344434 | 1.600,00 | 1.602,27 |
| 1226-007970 | 717,12 | 825,96 | | 1226-007971 | 607,12 | 715,96 |

5. Invariantes antes do `commit` (aborta se falhar): nenhuma SPOT em `pendFat` com soma > 0 e (valor nulo ou soma ≥
   alvo); toda SPOT com soma > 0 fora de Faturado tem cada número de `obras_spot_notas` na lista; 12 linhas novas em
   `obras_valor_pela_nota`. Depois do `commit`, um `select` com as contagens (esperado em 16/12: 21 com selo — 17 cheias,
   2 em parte, 2 canceladas — e 5 viraram Faturado; se a data de aplicação for outra, a parte A daquele dia é a referência).

- [ ] **Step 1:** escreva o arquivo, com cabeçalho "NÃO EXECUTADO — rodar uma vez, com o ok do Jose, depois do SQL e do roteiro".
- [ ] **Step 2:** confira a parte A no banco (só leitura, pelo MCP do Supabase) e anote no cabeçalho o que ela devolveu hoje.
- [ ] **Step 3: Commit** `docs(obras): carga inicial da nota antes da etapa (não executada)`

---

## App do hub (Tasks 6–11)

### Task 6: A regra pura do selo e a pílula

**Files:**
- Create: `app/obras/_lib/nota-selo.ts`, `app/obras/_ui/selo-nota.tsx`
- Test: `app/obras/__tests__/nota-selo.test.ts`

**Interfaces:**
- Produces (em `app/obras/_lib/nota-selo.ts`):
  - `type EntradaNota = { etapa: string; valor: number | null; fatNfse: string | null; aprovacao: string | null }`
  - `type SeloNota = { tipo: 'cheia' | 'parte' | 'cancelada'; nfs: string[]; faltaCentavos: number | null; maiorCentavos: number | null; somaLida: boolean }`
  - `const ETAPAS_ANTES_DE_PENDFAT = ['definir','levantamento','andamento','paralisado','relatorio','aprovarOS','fecharOS'] as const`
  - `numerosDaNota(fatNfse: string | null): string[]` — separa por vírgula, apara, tira vazios e zeros à esquerda.
  - `seloDaNota(o: EntradaNota, faturadoCentavos: number | null): SeloNota | null`
  - `textoDoSelo(s: SeloNota): string` e `textoNotaMaior(s: SeloNota): string | null`
  - `aprovacaoAConfirmar(o: EntradaNota, faturadoCentavos: number | null): boolean`
  - `precisaDaSoma(o: EntradaNota): boolean` — quais OS a tela manda para `obras_ciclo_faturado_lote`.
  - `comPendencia(s: SeloNota | null): boolean` — `s !== null && s.tipo !== 'cancelada'`.
- Produces (em `app/obras/_ui/selo-nota.tsx`, sem `'use client'`): `SeloNotaPill({ selo }: { selo: SeloNota | null })`
  — o selo e, ao lado, o aviso de nota maior; `null` não desenha nada.

Regras (`alvo = Math.round(valor * 100)`): `faturado` → `null`. Soma `null` (não lida): sem números → `null`; com
números → `cancelada` se a etapa é `cancelado`, senão `cheia`, com `somaLida: false`, `falta`/`maior` nulos. Soma ≤ 0 →
`null`. `cancelado` → `cancelada`. Valor nulo → `cheia`. Soma < alvo → `parte` (`falta = alvo − soma`). Soma > alvo →
`cheia` com `maiorCentavos = soma`. Senão `cheia`. `aprovacaoAConfirmar`: sem `aprovacao`, etapa em `aprovarOS`,
`fecharOS`, `pendFat` ou `faturado`, e com nota (soma lida > 0, ou, sem a soma, lista não vazia). `precisaDaSoma`: lista
não vazia e (etapa ≠ `faturado` ou sem `aprovacao`).

- [ ] **Step 1: Escreva os testes que falham**
  - `numerosDaNota limpa a lista` → `numerosDaNota('0000000001831, ,1874 ')` é `['1831','1874']`; `null` e `''` são `[]`.
  - `selo cheio, em parte, cancelado e nota maior` → (andamento, 1000, '1831') com 100000 → `cheia`, texto
    `'Faturada · NF 1831'`; com 88700 → `parte`, texto `'Faturada em parte · falta R$ 113,00'`; (cancelado, …, '1710') com
    5000 → texto `'Cancelada com nota · NF 1710'`; (aprovarOS, 397.12, '1925') com 62415 → `cheia` e
    `textoNotaMaior` = `'nota maior: R$ 624,15'`.
  - `sem selo` → etapa `faturado`; soma 0 com lista; soma `null` sem lista.
  - `soma não lida mostra a lista sem afirmar cobertura` → (fecharOS, 500, '1831') com `null` → `cheia`, `somaLida: false`,
    `faltaCentavos` e `maiorCentavos` nulos.
  - `valor nulo` → (andamento, null, '1831') com 5000 → `cheia`, sem falta.
  - `aprovação a confirmar` → true para (aprovarOS, aprovacao null) com soma > 0 e para (faturado, aprovacao null) com
    soma > 0; false com `aprovacao` preenchida, em `andamento` e com soma 0.
  - `precisaDaSoma` → true para andamento com lista; false sem lista; false para faturado com aprovação; true para
    faturado sem aprovação com lista.
- [ ] **Step 2:** `npx jest app/obras/__tests__/nota-selo.test.ts` → FAIL.
- [ ] **Step 3:** escreva os dois arquivos (`moeda` de `app/obras/_lib/tipos.ts` para o R$; `Pill`/`TEMA` de
  `app/obras/_ui/primitivos.tsx` como base, com o estilo do mockup).
- [ ] **Step 4:** jest → PASS.
- [ ] **Step 5: Commit** `feat(obras): regra do selo da nota e pílula compartilhada`

### Task 7: Base

**Files:**
- Modify: `app/obras/base/page.tsx`, `_regras.ts`, `_etiquetas.tsx`, `_filtros.tsx`, `_visao.tsx`, `_table.tsx`, `_kanban.tsx`
- Test: `app/obras/__tests__/base.test.ts`, `app/obras/base/__tests__/page.test.tsx`, `app/obras/base/__tests__/_visao.test.tsx`

**Interfaces:**
- Consumes: Task 6.
- Produces (em `_regras.ts`):
  - `type NotaBase = { selo: SeloNota | null; aConfirmar: boolean }`
  - `notaDaBase(o: Obra, somas: Record<string, number> | null): NotaBase` — soma da OS: `0` se `!precisaDaSoma`, `null` se
    `somas === null`, senão `somas[o.id] ?? 0`.
  - `type FiltroNota = 'todas' | 'pendencia' | 'canceladas' | 'aprovacao'`; `Filtros` ganha `nota` (padrão `'todas'`).
  - `filtrar(obras, f, somas: Record<string, number> | null = null)`, `canceladasFora(obras, f, somas = null)`,
    `kpisDaBase(todas, somas = null)`, `contarNotas(obras, somas): Record<Exclude<FiltroNota,'todas'>, number>`.
- `VisaoBase` recebe `somas: Record<string, number> | null`.

Comportamento: a página lê a soma só das OS com `precisaDaSoma` numa chamada de `obras_ciclo_faturado_lote` (cliente da
sessão); erro → `somas = null` e `console.error`, a Base continua. Filtro `nota = 'canceladas'` mostra canceladas mesmo
com Etapa "Todas" (que esconde canceladas). Indicadores: "em andamento" e "executadas, ainda no fechamento" ganham
`· N já faturadas` (N = `comPendencia`); indicador novo depois de "pendente faturamento": valor = faturadas com
pendência, rótulo `faturadas com pendência` + `· N canceladas com nota` (se N > 0) + `· soma indisponível` (se
`somas === null`), cor `#f4b73f`; a grade passa de `xl:grid-cols-9` para `xl:grid-cols-5`. Tabela e kanban:
`<SeloNotaPill>` ao lado de `<EtiquetaEtapa>` e, se `aConfirmar`, o texto `aprovada pela nota · data a confirmar` em
`#94a3b8`. Filtro "Nota" em `_filtros.tsx` com as três opções e as contagens de `contarNotas`.

- [ ] **Step 1: Testes que falham**
  - `base.test.ts` › `filtro Nota` → com fixture de 4 OS (andamento com nota cheia, `pendFat` em parte, cancelada com
    nota, aprovarOS sem aprovação com nota): `pendencia` devolve 3 (as duas cheias e a em parte, nunca a cancelada);
    `canceladas` devolve a cancelada com Etapa `'todas'`; `aprovacao` devolve a aprovarOS.
  - `base.test.ts` › `indicadores com a nota` → rótulo de "em andamento" termina em `· 1 já faturadas`; existe o indicador
    `faturadas com pendência · 1 canceladas com nota` com valor 3; com `somas = null` o rótulo contém `soma indisponível`
    e o valor conta pela lista (não 0).
  - `page.test.tsx` › `lê a soma só das OS com nota` → o mock de `rpc('obras_ciclo_faturado_lote')` recebe só os ids com
    `fat_nfse`; com o rpc em erro a página ainda mostra a tabela e o indicador com `soma indisponível`.
  - `_visao.test.tsx` › `selo na linha` → a linha da OS em andamento mostra `Faturada · NF 1831`.
- [ ] **Step 2:** `npx jest app/obras/__tests__/base.test.ts app/obras/base` → FAIL.
- [ ] **Step 3:** implemente.
- [ ] **Step 4:** mesmo comando → PASS.
- [ ] **Step 5: Commit** `feat(obras): selo da nota, filtro Nota e indicadores na Base`

### Task 8: Ficha

**Files:**
- Create: `app/obras/obra/[id]/_nota-emitida.tsx`
- Modify: `app/obras/obra/[id]/page.tsx`, `_ficha.tsx` (cabeçalho ~linha 652, passo `faturado` ~linha 418, props ~640),
  `_bloco-autorizacao.tsx` (campo "OS do cliente", ~linha 187)
- Test: `app/obras/obra/[id]/__tests__/_ficha.test.tsx`, `page.test.tsx`

**Interfaces:**
- Consumes: Task 6; `FinanceiroSpot` de `_financeiro/dados.ts` (já lido pela página).
- Produces:
  - `type AjusteValorFicha = { valorAntes: number; valorDepois: number; ajustadoEm: string; conferidoPor: string | null; conferidoEm: string | null }`
    (em `_nota-emitida.tsx`).
  - `somaDaFicha(f: FinanceiroSpot | undefined): number | null` — `ok` → `resumo.foraDoSistema ? 0 : resumo.faturadoCentavos`; senão `null`.
  - `NotaEmitida({ obra, financeiro }: { obra: ObraRow; financeiro?: FinanceiroSpot })` — o bloco "Nota já emitida".
  - `Ficha` ganha a prop `ajusteValor?: AjusteValorFicha | null | 'erro'`; `BlocoAutorizacao` ganha `aprovadaPelaNota?: boolean`.

Comportamento: a página lê a última linha de `obras_valor_pela_nota` da OS (`order ajustado_em desc limit 1`; erro → `'erro'`).
Cabeçalho: `<SeloNotaPill>` junto das etiquetas; depois de `moeda(obra.valor)`, `· valor ajustado pela nota em dd/mm · a
conferir` ou `· conferido por <quem> em dd/mm`, e com `'erro'`, `· não foi possível ler o ajuste de valor`. Bloco "Nota
já emitida" quando há selo: uma linha por nota (`NotaTela` com `contaNaReceita` + externas: NFS-e sem zeros, data,
valor), total, % do valor e "falta"; com `financeiro` não ok, só `NF 1831 · valores indisponíveis`. Passo `faturado` ainda
não feito e com selo: `NF 1831 já emitida`. Autorização: sem aprovação e `aprovacaoAConfirmar` → `aprovada pela nota ·
data a confirmar` no lugar de "OS ainda não aprovada" (o campo continua editável como hoje).

- [ ] **Step 1: Testes que falham** (`_ficha.test.tsx`)
  - `OS em andamento com nota mostra o selo e o bloco` → `Faturada · NF 1831` e `Nota já emitida`; passo Faturado com
    `NF 1831 já emitida`.
  - `aprovarOS sem aprovação com nota` → `aprovada pela nota · data a confirmar`; sem o texto `OS ainda não aprovada`.
  - `valor ajustado` → com `ajusteValor` sem conferência: `valor ajustado pela nota em 15/12 · a conferir`; conferido:
    `conferido por gabriel@… em 16/12`; `'erro'`: `não foi possível ler o ajuste de valor`.
  - `financeiro sem leitura` → selo `Faturada · NF 1831` e `valores indisponíveis`, sem "em parte".
  - `OBRA` → nada disso aparece.
- [ ] **Step 2:** `npx jest "app/obras/obra/\[id\]/__tests__/_ficha.test.tsx" "app/obras/obra/\[id\]/__tests__/page.test.tsx"` → FAIL.
- [ ] **Step 3:** implemente.
- [ ] **Step 4:** mesmo comando → PASS.
- [ ] **Step 5: Commit** `feat(obras): ficha mostra a nota já emitida, aprovação pela nota e valor ajustado`

### Task 9: Programação

**Files:**
- Modify: `app/obras/programacao/_lib/classificacao.ts`, `_lib/leitura.ts`, `_lib/filtros.ts`, `_ui/painel-os.tsx`, `_quadro.tsx`
- Test: `app/obras/programacao/__tests__/{leitura.test.ts,filtros.test.ts,_quadro.test.tsx}`

**Interfaces:**
- Consumes: Task 6.
- Produces: `LinhaObraSpot` ganha `fat_nfse: string | null`; `OsSpot` ganha `fatNfse: string | null` e
  `faturadoCentavos: number | null` (`montarOsSpot` põe `0`; `lerBaseSpot` preenche); `COLUNAS_OBRA` ganha `fat_nfse`;
  `Atalho` ganha `'faturadas'` com rótulo `'Faturadas sem execução'` (último da lista `ATALHOS`).

Comportamento: `lerBaseSpot` chama `obras_ciclo_faturado_lote` só com os ids que têm número na lista; erro →
`faturadoCentavos = null` nesses ids e `console.error`, a tela continua (vale para a Programação e para o Batimento, que
usam a mesma leitura). Atalho `faturadas` = `comPendencia(seloDaNota(...))` (a Programação já só lê
`ETAPAS_PROGRAMACAO`). Selo no painel da OS (linha "Etapa") e no `Cartao` do Quadro. Nada sai da Programação, da Agenda nem
do Quadro.

- [ ] **Step 1: Testes que falham**
  - `leitura.test.ts` › `lê a soma das OS com nota` → o rpc recebe só os ids com `fat_nfse`; `faturadoCentavos` vem
    preenchido; com o rpc em erro, `faturadoCentavos === null` nesses ids e o resultado é `{ data }`, não `{ error }`.
  - `filtros.test.ts` › `atalho Faturadas sem execução` → conta a OS em `andamento` com nota cheia e a em parte; não conta
    a sem nota; com `faturadoCentavos: null` e lista, conta.
  - `_quadro.test.tsx` › `cartão com selo` → mostra `Faturada · NF 1831`.
- [ ] **Step 2:** `npx jest app/obras/programacao` → FAIL nos novos.
- [ ] **Step 3:** implemente.
- [ ] **Step 4:** `npx jest app/obras/programacao app/obras/batimento` → PASS.
- [ ] **Step 5: Commit** `feat(obras): Programação mostra o selo e o atalho Faturadas sem execução`

### Task 10: Ciclo do cliente

**Files:**
- Modify: `app/obras/ciclo/_lib/tipos.ts`, `_lib/leitura.ts`, `_lib/vez.ts`, `_lib/painel.ts`, `_painel.tsx`, `page.tsx`
- Test: `app/obras/ciclo/__tests__/{vez.test.ts,painel.test.ts,leitura.test.ts,_painel.test.tsx}`

**Interfaces:**
- Consumes: Task 6.
- Produces:
  - `OsCiclo` ganha `fatNfse: string | null` (`COLUNAS_OS` ganha `fat_nfse`).
  - `type OsComNota = { id: string; os: string | null; loja: string | null; cliente: string | null; etapa: Etapa; valor: number | null; aprovacao: string | null; fatNfse: string | null; faturadoCentavos: number }` (em `tipos.ts`).
  - `lerOsComNotaForaDoCiclo(sb): Promise<Resultado<OsComNota[]>>` — SPOT em `definir, levantamento, andamento,
    paralisado, cancelado` com `fat_nfse` não nulo; soma pelo lote; devolve só soma > 0.
  - `type ItemNota = { id: string; os: string | null; loja: string | null; etapa: Etapa; nfs: string[]; faturadoCentavos: number; faltaCentavos: number | null }`
  - `type ParaOlhar = { esperando: { executar: ItemNota[]; aprovadaPelaNota: ItemNota[]; fechar: ItemNota[]; centavos: number }; emParte: ItemNota[]; canceladas: ItemNota[]; naoVirou: ItemNota[] }`
  - `montarParaOlhar(doCiclo: OsCiclo[], fora: OsComNota[]): ParaOlhar`
  - `montarPainelCiclo(oss, conferencias, hoje, fora: OsComNota[] = [])` devolve `paraOlhar` **no lugar de** `puladas`.

Comportamento: `naoFaturadoCentavos` desconta a soma em qualquer etapa (`Math.max(0, total − faturado)`). `vezDaOS`:
`aprovarOS` sem aprovação e com `faturadoCentavos > 0` → `{ vez: 'cop', destrava: 'fechar a OS (aprovada pela nota)',
atrasada: false }`. Classificação (pelo `seloDaNota`): cancelada → `canceladas`; parte → `emParte`; cheia em `pendFat` →
`naoVirou`; cheia em `definir/levantamento/andamento/paralisado` → `executar`; cheia em `aprovarOS` sem aprovação →
`aprovadaPelaNota`; cheia em `relatorio`, `aprovarOS` com aprovação ou `fecharOS` → `fechar`; `centavos` = soma das três
listas de `esperando`. `estaPulada` e o extrato (`cobranca.ts`) não mudam. A página lê `lerOsComNotaForaDoCiclo` junto;
erro → `PainelCicloView erro` (regra da tela: erro = mensagem e nenhum número). `_painel.tsx`: o box "Para olhar" vira
os quadros do mockup — `Já faturadas, esperando a etapa` (extra `N OS · R$`), com os grupos `COP executar`,
`COP fechar a OS (aprovadas pela nota, data a confirmar)` e `COP fechar OS`; `Faturadas em parte` (extra `você decide a
diferença`, cada linha com `falta R$`); `Canceladas com nota` em `#ff4d6d` (extra `alguém precisa decidir`); e, quando
houver, a linha `nota cobre o valor, mas a OS não virou Faturado` em `#ff4d6d`. Cada OS é link para `/obras/obra/<id>`.
Quadro vazio não aparece.

- [ ] **Step 1: Testes que falham**
  - `vez.test.ts` › `naoFaturado desconta em qualquer etapa` → `fecharOS` valor 500 com 30000 → 20000; soma maior que o
    valor → 0. › `aprovada pela nota é vez do COP` → `vezDaOS` como acima; com aprovação continua `'fechar OS'`.
  - `painel.test.ts` › `montarParaOlhar separa os quadros` → fixture com uma OS de cada caso cai no grupo certo;
    `esperando.centavos` soma só os três grupos; `montarPainelCiclo` sem `fora` continua funcionando.
  - `leitura.test.ts` › `lê as OS com nota fora do ciclo` → filtra as 5 etapas e `fat_nfse` não nulo, descarta soma 0;
    rpc em erro → `{ error }`.
  - `_painel.test.tsx` › `mostra os quadros` → `Já faturadas, esperando a etapa`, `Faturadas em parte`, `Canceladas com
    nota`; sem itens, nenhum deles aparece.
- [ ] **Step 2:** `npx jest app/obras/ciclo` → FAIL nos novos.
- [ ] **Step 3:** implemente (procure outros usos de `puladas` com `grep -rn "puladas" app/obras app/api/obras` e ajuste).
- [ ] **Step 4:** `npx jest app/obras/ciclo app/api/obras` → PASS.
- [ ] **Step 5: Commit** `feat(obras): Ciclo separa as já faturadas e não soma o que tem nota`

### Task 11: Fila do Gabriel — valor ajustado pela nota

**Files:**
- Create: `app/obras/ciclo/fila/_ajustes.tsx` (`'use client'`), `app/obras/ciclo/fila/_actions.ts` (`'use server'`)
- Modify: `app/obras/ciclo/_lib/leitura.ts`, `app/obras/ciclo/fila/page.tsx`, `app/obras/ciclo/fila/_fila.tsx`
- Test: `app/obras/ciclo/__tests__/{leitura.test.ts,_fila.test.tsx}`, `app/obras/ciclo/__tests__/fila-actions.test.ts` (novo)

**Interfaces:**
- Consumes: `obras_valor_pela_nota` e `obras_conferir_valor_pela_nota` (Task 1).
- Produces:
  - `type AjusteValor = { id: string; obraId: string; os: string | null; loja: string | null; valorAntes: number; valorDepois: number; nfse: string; ajustadoEm: string }` (em `leitura.ts`).
  - `lerAjustesValorAConferir(sb): Promise<Resultado<AjusteValor[]>>` — `obras_valor_pela_nota` com
    `obras_obra(os, loja)`, `conferido_em is null`, ordem `ajustado_em` crescente.
  - `conferirValorPelaNotaAction(id: string): Promise<{ ok: true } | { ok: false; erro: string }>` — sessão +
    `hasSystemAccess(…, 'obras')`; `rpc('obras_conferir_valor_pela_nota', { p_id })`; erro com prefixo
    `OBRAS_VALOR_NOTA: ` devolve o texto depois do prefixo; outro erro → `'Não deu para conferir. Recarregue a página.'`;
    `revalidatePath('/obras/ciclo/fila')`. **Sem `export type` no arquivo.**
  - `AjustesValor({ ajustes }: { ajustes: AjusteValor[] | { erro: string } })` e `Fila` ganha a prop `ajustes` (mesmo tipo),
    desenhada entre o cabeçalho e os filtros.

Comportamento: a leitura dos ajustes falhar não derruba a fila: a seção mostra `Não foi possível ler os ajustes de
valor.`. Lista vazia: a seção não aparece. Linha: OS (link para a ficha), loja, `R$ 397,12 → R$ 624,15 pela NF 1925`
(NF sem zeros), data dd/mm e o botão `Conferido` (`min-h-11`); depois da resposta, `router.refresh()`; erro aparece na
linha.

- [ ] **Step 1: Testes que falham**
  - `leitura.test.ts` › `lê os ajustes a conferir` → consulta com `is('conferido_em', null)`; mapeia `valor_antes`/`valor_depois`
    para número; erro → `{ error }`.
  - `fila-actions.test.ts` › `confere o ajuste` → chama o rpc com `{ p_id }` e devolve `{ ok: true }`; sem acesso → `{ ok:
    false }` sem chamar o rpc; erro `OBRAS_VALOR_NOTA: Este ajuste já foi conferido por gabriel@x em 16/12/2026.` →
    `erro` é esse texto sem o prefixo; outro erro → mensagem genérica.
  - `_fila.test.tsx` › `seção de ajustes` → título `Valor ajustado pela nota — conferir`, a linha
    `R$ 397,12 → R$ 624,15 pela NF 1925` e o botão `Conferido`; com `{ erro }` mostra `Não foi possível ler os ajustes de
    valor.`; com `[]` a seção não aparece.
- [ ] **Step 2:** `npx jest app/obras/ciclo` → FAIL nos novos.
- [ ] **Step 3:** implemente. `_actions.ts` só exporta a função async (armadilha 1).
- [ ] **Step 4:** `npx jest app/obras/ciclo __tests__/use-server-exports-async.test.ts` → PASS.
- [ ] **Step 5: Commit** `feat(obras): Fila do Gabriel confere o valor ajustado pela nota`

---

## Financeiro (Tasks 12–13)

Antes da Task 12, uma vez: `cd C:/Users/jguil/claude/financeiro && git fetch && git worktree add
../financeiro-faturada-antes-da-etapa -b feat/faturada-antes-da-etapa origin/main`, e `npm ci` no worktree. Todo o
trabalho do Financeiro acontece no worktree.

### Task 12: Entrega — `com_selo`, texto do evento e tela de envio

**Files:**
- Create: `supabase/hub-install/060_fin_fat_texto_obras_selo.sql`, `lib/faturamento/etapas-obras.ts`,
  `tests/fat-texto-obras-selo-sql.test.ts` (modelo: `tests/fat-fila-e-folhas-sql.test.ts`)
- Modify: `lib/faturamento/repositorio-entrega.ts`, `lib/faturamento/entregar.ts` (tipo `ResultadoObras` e os literais vazios),
  `lib/faturamento/tela-envio.ts`
- Test: `tests/faturamento-repositorio-entrega.test.ts`, `tests/faturamento-tela-envio.test.ts`

**Interfaces:**
- Produces:
  - `lib/faturamento/etapas-obras.ts`: `ETAPAS_ANTES_DE_PENDFAT` (as 7 da Task 6) e `NOME_ETAPA_OBRAS: Record<string,string>`
    (os nomes da Task 2, mais `pendFat` "Pendente faturamento" e `faturado` "Faturado").
  - `ResultadoObras` ganha `com_selo: { id: string; etapa: string | null }[]`; o zod aceita `com_selo` com `.default([])`.
  - `comNomes(id, lista)` passa a receber a lista e troca também a etapa pelo nome de `NOME_ETAPA_OBRAS`;
    `registrarObras` manda `com_selo: await comNomes(id, r.com_selo)` junto com `puladas`.
  - `fin_fat_texto_obras(p jsonb, p_verbo text)`: mesma assinatura, grants e corpo de `026`, com mais um pedaço depois das
    puladas: `' · com selo (faturada antes da etapa): ' || string_agg(id || ' em ' || etapa, ', ')` sobre `p->'com_selo'`.
  - `SituacaoDasObras` ganha `"selo"`; `ROTULO_OBRAS.selo = "faturada antes da etapa — o Gestão de Obras segue"`;
    `obrasForaDeFaturado` não conta obra em `ETAPAS_ANTES_DE_PENDFAT`; com as obras baixadas: puladas (sobrou alguma fora)
    > selo (alguma antes de `pendFat`) > parcial > faturadas; na linha do andamento, `selo` conta como `"feito"`.

- [ ] **Step 1: Testes que falham**
  - `fat-texto-obras-selo-sql.test.ts` › `texto com selo` → `fin_fat_texto_obras('{"marcadas":0,"puladas":[],"com_selo":[{"id":"0926-016196","etapa":"Em andamento"}]}', 'em faturado no Gestão de Obras')`
    = `'0 obra(s) em faturado no Gestão de Obras · com selo (faturada antes da etapa): 0926-016196 em Em andamento'`;
    sem `com_selo` o texto é igual ao de hoje.
  - `faturamento-repositorio-entrega.test.ts` › `com_selo chega ao evento com nome` → o retorno com `com_selo` é aceito; sem
    a chave vira `[]`; `fin_fat_registrar_obras` recebe `com_selo: [{ id: '0926-016196', etapa: 'Em andamento' }]`.
  - `faturamento-tela-envio.test.ts` › `obra com selo não é problema` → obra em `andamento` baixada → `situacaoDasObras`
    = `"selo"`, `textoDasObras` = o rótulo; obra `cancelado` → `"puladas"` com contagem 1; obra em `andamento` + obra
    `cancelado` → `"puladas"` com contagem 1.
- [ ] **Step 2:** `npx vitest run tests/fat-texto-obras-selo-sql.test.ts tests/faturamento-repositorio-entrega.test.ts tests/faturamento-tela-envio.test.ts` → FAIL.
- [ ] **Step 3:** implemente; o cabeçalho do 060 segue `supabase/hub-install/README.md` ("pode ser aplicado antes do
  deploy: o código antigo continua funcionando com ele").
- [ ] **Step 4:** mesmo comando + `npx vitest run tests/hub-install-safety.test.ts tests/hub-install-pglite.test.ts tests/faturamento-entregar.test.ts` → PASS.
- [ ] **Step 5: Commit** `feat(faturamento): OS com selo (faturada antes da etapa) no retorno, no evento e na tela de envio`

### Task 13: Conferência antes de emitir

**Files:**
- Modify: `lib/faturamento/tipos.ts` (`Alerta`), `lib/faturamento/conferir.ts`, `components/faturamento/tabela-notas.tsx`, `docs/DIVIDAS.md`
- Test: `tests/faturamento-conferir.test.ts`

**Interfaces:**
- Produces: `Alerta` ganha `grave?: true` (opcional; nada mais muda). Em `divergenciasDasObras`, `fora` deixa de fora
  `cancelado`; o pedaço vira
  `fora de pendente faturamento: <OS> (<etapa>) — a nota sai normalmente; a OS fica na etapa em que está com o selo Faturada e vira Faturado quando chegar em Pendente faturamento`;
  obra `cancelado` entra como o **primeiro** pedaço: `OS cancelada no Gestão de Obras: <OS> — a nota não reabre a OS; alguém
  precisa decidir`, e o alerta `obras_divergentes` sai com `grave: true`. Continua **confirmar**, nunca trava (decisão de
  13/10/2026); "Conferi as OS" resolve como hoje.
- `tabela-notas.tsx`: alerta com `grave` usa `text-destructive`; com algum `grave` entre os alertas, o botão diz
  `Conferi com o Obras e quero emitir assim mesmo` em vez de `Conferi as OS — emitir mesmo assim`.

- [ ] **Step 1: Testes que falham** (`faturamento-conferir.test.ts`)
  - atualizar o teste da linha ~89 para o texto novo de "fora de pendente faturamento".
  - `obra cancelada é grave` → nota com uma obra `cancelado` → alerta `obras_divergentes`, `nivel: "confirmar"`,
    `grave: true`, texto começando por `confira as OS: OS cancelada no Gestão de Obras:`; com `obrasConferidas` igual à
    assinatura, o alerta some.
  - `sem cancelada não é grave` → obra em `fecharOS` → `grave` indefinido.
- [ ] **Step 2:** `npx vitest run tests/faturamento-conferir.test.ts` → FAIL.
- [ ] **Step 3:** implemente; em `docs/DIVIDAS.md` do Financeiro, 16/12/2026: a repescagem (`obrasParaRepescar`) fica
  redundante com a regra do hub e continua ligada (decisão 5 da spec).
- [ ] **Step 4:** `npx vitest run` (suíte inteira do Financeiro) e `npx tsc --noEmit` → PASS.
- [ ] **Step 5: Commit** `feat(faturamento): conferência avisa o selo e destaca OS cancelada`

---

## Task 14: Fechamento — registro e verificação geral

**Files:**
- Modify: `.claude/rules/sql.md` (tabela de estado: linha `obras-faturada-antes-da-etapa` "NÃO APLICADO", com a ordem de
  deploy, o roteiro de 27 casos e o rollback), `.claude/rules/obras.md` (seção curta: onde fica, regras que mordem — a
  nota nunca move a etapa, a regra é gatilho adiado que nunca derruba quem chamou, nota maior ajusta o valor com check,
  `obras_faturar_se_coberta` é a única escrita automática de etapa)

- [ ] **Step 1:** hub: `npx jest app/obras app/api/obras __tests__` → PASS; `npx tsc --noEmit` → sem erro; `npm run lint`
  → sem erro novo; `npm run build` → conclui.
- [ ] **Step 2:** Financeiro (worktree): `npx vitest run`, `npx tsc --noEmit`, `npm run lint`, `npm run build` → PASS.
- [ ] **Step 3:** confira à mão no `npm run dev` do hub (sessão de quem tem acesso ao Obras), contra o mockup v4: Base
  (selo, filtro Nota, indicadores), ficha de uma OS com selo, Programação (atalho), Ciclo (quadros) e Fila (seção de
  ajustes vazia até o SQL existir). Sem o SQL aplicado, a Fila mostra `Não foi possível ler os ajustes de valor.` — é o
  esperado e prova a falha fechada.
- [ ] **Step 4: Commit** `docs(obras): registro da nota antes da etapa (SQL não aplicado)`

---

## Depois do código — só com o ok do Jose, nesta ordem (spec §5.6)

Nada disto é task de subagente. A sessão principal pede o ok de cada passo, com o que vai acontecer em uma linha.

1. Rodar `docs/obras/2026-12-16-verificacao-faturada-antes-da-etapa.sql` em produção (projeto `iyytcavcgukfjnjjrerx`,
   tudo desfeito no fim). Esperado: `RESUMO: 27/27 OK`. Qualquer outra coisa: parar.
2. Aplicar `sdd-sql-obras-faturada-antes-da-etapa.sql` e conferir a verificação pós-commit `N/N OK` no banco.
3. Aplicar `060_fin_fat_texto_obras_selo.sql` no mesmo banco, `npm run types` no Financeiro, merge na `main` do Financeiro e
   deploy do app do Financeiro.
4. Mostrar ao Jose a parte A da carga daquele dia; com o ok, rodar a parte B e conferir as contagens.
5. Merge do hub no `master` (só com o SQL aplicado e verificado) e deploy; conferir o `Last-Modified` dos chunks.
6. Atualizar `.claude/rules/sql.md` com "aplicado em dd/mm" no mesmo commit em que se confirmar.
7. Separado, OS por OS e cada uma com ok: Petrópolis 5 (`0826-004428`), Petrópolis 2 (`0826-013179`) e `3337153` (spec §7).
