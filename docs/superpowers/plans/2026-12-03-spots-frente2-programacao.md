# Gestão de SPOTs, Frente 2 — Programação, Batimento de obras e navegação do SPOT · Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** dar ao Jose a tela Programação (Quadro, Equipes × obras, Agenda), o Batimento de obras (em teste) e a
navegação do Gestão de Obras em dois níveis, sem mudar nenhuma rota nem tela existente.

**Architecture:** quatro rotas novas (`/obras/programacao`, `/obras/programacao/equipes`, `/obras/programacao/agenda`,
`/obras/batimento`), cada uma um Server Component fino que confere o acesso, lê uma vez (cliente da sessão para
`obras_*`; service role só para `equipes` e o espelho do Field, depois da porta) e entrega ao componente cliente uma
lista de `OsSpot` já classificada. Busca, filtros e atalhos rodam no navegador sobre essa lista, com o estado no link.
Regras puras em `app/obras/programacao/_lib/`; o Batimento grava em duas tabelas novas por Server Actions com a sessão
do usuário. `app/obras/_ui/abas-obras.tsx` é substituída pela barra de dois níveis.

**Tech Stack:** Next.js 16.3.8 (App Router, Server Actions), Supabase (supabase-js, RLS, PL/pgSQL), Jest + Testing
Library, Tailwind v4.

**Spec:** `docs/superpowers/specs/2026-12-03-spots-frente2-programacao-design.md` (autoridade; leia antes de qualquer
tarefa). **Mockup aprovado (visual):** `docs/obras/mockups/2026-12-03-mockup-frente2-programacao-v3.html` — estilos
finos, rótulos e textos de apoio saem dele, salvo onde a spec manda diferente (lista no fim de "Decisões registradas").

## Global Constraints

- Worktree `C:\Users\jguil\claude\wt-spots-programacao`, ramo `feat/spots-programacao` (criado do master). Respostas,
  textos de tela e mensagens de commit em português do Brasil, no padrão `tipo(obras): …`, terminando com as linhas
  de atribuição que a sessão do executor indicar.
- **Nada é aplicado em produção** e nenhuma tarefa precisa consultar o banco. O SQL fica para o Jose aplicar antes do
  deploy (resumo no fim).
- Next.js 16: antes das Tasks 5–10 leia `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/page.md`
  (`searchParams` é `Promise`) e `node_modules/next/dist/docs/01-app/01-getting-started/04-linking-and-navigating.md`,
  seção "Native History API". Página nova: `export const dynamic = 'force-dynamic'`, como as outras do módulo.
- Arquivo `'use server'` só exporta função `async`; tipos ficam inline, nunca reexportados (armadilha 1 de
  `.claude/rules/obras.md`; `__tests__/use-server-exports-async.test.ts` varre).
- **"Hoje" é a data de São Paulo:** `hojeSaoPaulo()` e `diaSaoPaulo()` de `app/obras/ciclo/_lib/hoje.ts`, chamados no
  servidor; as telas recebem `hoje` por prop e toda função pura recebe `hoje` por parâmetro (nunca `new Date()` dentro).
  Somar dias e contar dias: `somaDias` e `diasDesde` de `app/obras/_lib/tipos.ts`.
- **Porta de acesso** (igual a `app/obras/base/page.tsx`): `createClient()` de `@/lib/supabase/server`, `getUser()`,
  `hasSystemAccess(supabase, user.email, 'obras')` (= `obras_has_access()`: admin ou slug `obras`). Sem acesso:
  `<EstadoVazio>Esta tela é de quem é responsável pelas obras</EstadoVazio>` (`app/obras/_ui/primitivos.tsx`) dentro do
  contêiner `mx-auto flex max-w-7xl flex-col gap-4 px-4 py-6 sm:px-6`.
- **Service role** (`createAdminClient()` de `@/lib/supabase/admin`) só para ler `equipes` (`codigo, ativo`) e o
  espelho do Field, **só depois da porta**, e nunca para gravar.
- `obras_obra` é lida só com as colunas `COLUNAS_OBRA` da Task 4 (spec §9); nunca `select('*')`. Leitura que falha
  nunca vira zero nem "ociosa": erro na lista de OS ou nas remarcações = mensagem e nenhum número.
- **Escrita só em `obras_batimento_conferencia` e `obras_batimento_nota`**, pelo cliente da sessão. Nada grava em
  `obras_obra` (anti-objetivo da spec §2).
- Rotas de hoje não mudam e nenhuma tela existente muda por dentro (só o `layout.tsx` troca a barra).
- Tema: fundo `#0a1628`, navy `#0d2050`, bordas `#1e3a5f`, texto secundário `#94a3b8`, laranja `#f05a28`, hex literal em
  classe Tailwind como no resto do módulo. Valor em R$ com `moeda()` de `app/obras/_lib/tipos.ts`; valor nulo soma 0
  (nunca `NaN`). Responsável sempre pelo componente `Responsavel` (`app/obras/_ui/responsavel.tsx`) com o mapa
  `MapaResp` de `app/obras/_lib/responsavel.ts`.
- Constantes da spec: `VALOR_OBRA_GRANDE = 10000`; etapas da Programação `['definir','levantamento','andamento','paralisado']`;
  genéricos sem equipe `['DEFINIR','PRESTADOR A CONTRATAR','OUTRO','PRESTADOR','PARCEIRO']`, dos quais `PRESTADOR` e
  `PARCEIRO` têm o selo "prestador sem nome"; apelidos `YURI ALAN → MANFAC - 20`, `JEAN → MANFAC - 17`,
  `PARCEIRO ANDERSON → ANDERSON CRUZ`; Agenda de 14 dias corridos; observação até 200 caracteres.
- Textos fixos (usar exatamente):
  - Colunas: `A programar` · `Reprogramar` · `Programado` · `Em execução` (nesta ordem na tela).
  - Selos e situações: `sem equipe` · `prestador sem nome` · `obra grande esperando` · `venceu há N dia(s)` ·
    `prazo até dd/mm` · `remarcada N×` · `cadastro: inativa` · `inativa com OS em campo` · `ociosa hoje` ·
    `sem dado do Field hoje` · `Manutenção – OS XXX` · `Obra – OS XXX` (travessão "–").
  - Títulos: Programação = `Programação das equipes`, com o subtítulo da subaba — Quadro: `Onde o COP e os responsáveis
    estão colocando energia: o que está em execução, o que foi programado e o que espera, com o valor de cada obra.`;
    Equipes: `Onde cada equipe e cada prestador estão hoje, o que vem a seguir e quais obras ainda não têm equipe.`;
    Agenda: `Equipes nos próximos 14 dias corridos, a partir do que está programado e em execução.` Batimento =
    `Batimento de obras` + selo `em teste`, subtítulo `Ir batendo obra a obra: início, fim, valor e quem conferiu.` e a
    nota fixa `em teste: se não ajudar, a tela sai.`
  - Barra: placeholder `Buscar loja, OS, equipe, prestador ou responsável`; `Período` (`Todo o período`, `Hoje`,
    `Esta semana`, `Próxima semana`, `Este mês`, `Intervalo`); `Cliente` (`Todos` + clientes); `Responsável`;
    `Equipe ou prestador` (`sem equipe definida` + grupos `Equipes`/`Prestadores`); `Etapa`; `Valor` (`Todos`,
    `≥ R$ 10 mil`, `Sem valor`); atalhos `Sem equipe` (laranja), `Sem data`, `Vencidas`, `Remarcadas 2×+`,
    `Paralisadas`, cada um com `(N)`; `limpar filtros`; `Mais filtros`.
  - Quadro: `Ocultar OS sem valor (N)`; faixa `Em execução agora` / `Esperando` (`em N OS` / `em M OS (reprogramar +
    a programar)`); caixa `Obras grandes paradas × equipes em obras pequenas`; painel com o link `Abrir ficha`.
  - Batimento: `X de N conferidas esta semana`; `Ordenar por` (`Valor`, `Início`, `Dias na etapa`); `Só não
    conferidas`; `Todas as obras desta etapa já foram conferidas.`
  - Erro de leitura: `Não deu para carregar as obras. Recarregue a página em alguns instantes.`
- Testes: `TZ=UTC npx jest <caminhos>`; data fixa dos testes `HOJE = '2026-12-03'` (quinta-feira; semana 30/11–06/12).
  Suíte do módulo: `TZ=UTC npx jest app/obras app/api/obras __tests__/sql-obras __tests__/use-server-exports-async`;
  tipos: `npx tsc --noEmit -p .`. Os testes de UI de `app/obras/obra/[id]/__tests__/` às vezes estouram 5 s na suíte
  inteira (dívida A40, pré-existente): rode-os isolados antes de concluir que quebrou.

## Review Focus

1. **A leitura do Field falha** (erro do PostgREST, espelho do Cockpit fora): nenhuma equipe aparece como `ociosa hoje`
   (anti-objetivo §2); no lugar aparece `sem dado do Field hoje` e o resto da tela funciona. Testes: Task 4
   (`lerAtividadesField` devolve `null`), Tasks 7 e 8.
2. **Link antigo ou editado à mão** (`?periodo=ontem&valor=x&atalho=foo&etapa=xyz&de=2026-13-40`): valores inválidos são
   ignorados e a tela abre com "Todos", sem quebrar. Teste: Task 3.
3. **Duas pessoas conferem a mesma OS na mesma semana:** o segundo insert bate na chave (23505); quem chegou depois vê
   "conferida por <quem chegou antes>", não erro. Teste: Task 9.
4. **Virada do dia em São Paulo:** atividade do Field às 23h30 BRT (`02:30Z` do dia seguinte) cai no dia de SP; o
   Batimento no domingo à noite usa a segunda-feira daquela semana, não a da semana UTC seguinte. Testes: Tasks 3 e 9.
5. **Equipe digitada fora das grafias listadas** (`manfac  -  06 `, `MANFAC–6` com travessão, minúsculas e espaços
   duplos) cai na mesma equipe canônica `MANFAC - 6`, e não vira uma equipe nova na lista. Teste: Task 2.

## Decisões registradas (spec §13) e onde o plano se afasta do texto da spec ou do mockup

- **Field: service role, não RLS.** A RLS de `activities` é a do Cockpit (`dashboard_manutencao_has_access()` ou cliente
  concedido em `user_client_access`, migration `20260831100000_activities_table.sql` do `dash_field`): quem só tem o Obras
  leria zero atividades e toda equipe viraria "ociosa". Por isso o Field é lido com `createAdminClient()` depois da
  porta, selecionando só `id, order_id, scheduled_at, technicians!inner(name), work_orders(field_identifier)`; ao
  navegador vai só `{ equipe, dia, tipo, os }`. O vínculo com o hub (`field_id`, `modalidade`) é lido com a sessão.
- **Estado no link por `window.history.replaceState`, não `router.replace`.** No App Router, `router.replace` para a
  mesma página com outra query refaz o Server Component (relê o banco), o que contraria o "sem recarregar dados" da spec
  §8. O Next 16 integra `replaceState` ao `useSearchParams`/`usePathname` (doc citada acima). O filtro inicial vem do
  `searchParams` da página.
- **Fim da OS:** `fimDaOs(inicio, duracao) = somaDias(inicio, max(1, duracao ?? 1))`, a mesma função e a mesma soma que
  `derivar` usa para `fimCalc`. Igual ao "Final calculado" da ficha sempre que `duracao ≥ 1` (e `inicio_real` nulo, que é
  o caso de toda OS SPOT, spec §6). Com `duracao` nula ou 0, a ficha não mostra final e a Programação usa 1 dia (a spec
  manda `dur = duracao ?? 1`, mínimo 1).
- **SUPERSEDED pelo ruling A1 do ledger (`progress.md`, 03/12): a Agenda pinta `[início, fim]` inclusive, com o `fim` da
  ficha, igual a Quadro/Equipes/ficha (OS de 1 dia ocupa 2 células até a B8 ser decidida). O texto abaixo fica só como
  histórico; o que vale para a Agenda é o A1.**
  ~~**Agenda pinta os dias de trabalho: de `início` a `início + dur − 1`** (OS de 1 dia = 1 célula, como no mockup v3).~~
  Ruling do coordenador (03/12, depois revertido pelo A1): a Agenda responde "qual equipe está ocupada em qual dia", e pintar `[início, fim]` com o
  `fim` da ficha (que é `início + dur`, dívida B8) mostraria a equipe ocupada num dia em que está livre. Cartão, filtro de
  período e vencimento continuam com o `fim` da ficha. Registrar em DIVIDAS na Task 11 que a Agenda e a ficha diferem em
  um dia até a B8 ser decidida. Só OS de Programado e Em execução entram na grade (como no mockup v3; Reprogramar fica no
  Quadro).
- **`modalidade`** é `not null default 'spot'` (`sdd-sql-obras-modalidade-obra.sql`): "nula conta como SPOT" não ocorre;
  o filtro é `.eq('modalidade','spot')`, como no resto do módulo.
- **"Obra – OS XXX"** usa `work_orders.field_identifier` (mesmo XXX da manutenção), não o `os` do hub.
- **Remarcações:** lê `obras_remarcacao.obra_id` inteira em páginas (`lerTodasAsLinhas`) e conta no servidor, em vez de
  `in (...)` com centenas de uuids na URL.
- **Ciclo do cliente** não ganha subabas na barra nova: a tela já tem `app/obras/ciclo/_subnav.tsx` (spec §5: "as subabas
  que a tela já tem"). A barra só desenha subabas de Programação e Campo.
- **Filtros entre subabas:** as três subabas da Programação levam a query atual (como o estado único do mockup); o
  Batimento não herda (universo e etapas diferentes).
- **Painel da OS:** o `Dialogo` do módulo ganha a variante `lateral` (foco, Esc e top layer já resolvidos), em vez de um
  painel novo.
- Spec acima do mockup: chave `q` (não `busca`) e **um** `atalho` por vez (não lista); Agenda de 14 dias **corridos**
  (o mockup pulava domingo); observação de **200** caracteres (o mockup tinha 80); "próxima programada" da caixa de obras
  grandes = a de início mais cedo (o mockup preferia a de maior valor).

## Mapa de arquivos

| Caminho | Responsabilidade |
|---|---|
| `sdd-sql-obras-batimento.sql`, `docs/obras/2026-12-03-verificacao-batimento.sql`, `__tests__/sql-obras-batimento.test.ts` | Tabelas do Batimento, roteiro com rollback, teste estático |
| `app/obras/programacao/_lib/equipes.ts` · `classificacao.ts` · `formato.ts` | §7, §6, texto/data |
| `app/obras/programacao/_lib/semana.ts` · `filtros.ts` · `field.ts` | semana SP, filtros e link, atividades do Field |
| `app/obras/programacao/_lib/leitura.ts` | Leituras no servidor |
| `app/obras/programacao/_ui/use-filtros.ts` · `barra-filtros.tsx` · `painel-os.tsx` | Estado dos filtros, barra, painel da OS |
| `app/obras/programacao/_lib/quadro.ts` · `equipes-obras.ts` · `agenda.ts` | Montagem de cada tela |
| `app/obras/programacao/{page,_quadro}.tsx`, `equipes/{page,_equipes}.tsx`, `agenda/{page,_agenda}.tsx` | As três subabas |
| `app/obras/batimento/{page,_batimento}.tsx`, `_actions.ts`, `_lib/{batimento,leitura}.ts` | Batimento |
| `app/obras/_ui/navegacao.ts` · `navegacao-obras.tsx` (substitui `abas-obras.tsx`) | Barra de dois níveis |

Testes ao lado: `app/obras/programacao/__tests__/`, `app/obras/batimento/__tests__/`, `app/obras/_ui/__tests__/`.
Fixture compartilhada de OS em `app/obras/programacao/__tests__/fixtures/os.ts` (a pasta `fixtures/` é ignorada pelo Jest).

---

### Task 1: SQL — tabelas do Batimento, roteiro com rollback e teste estático

**Files:**
- Create: `sdd-sql-obras-batimento.sql`
- Create: `docs/obras/2026-12-03-verificacao-batimento.sql`
- Test: `__tests__/sql-obras-batimento.test.ts`

**Interfaces:**
- Produces: tabelas `public.obras_batimento_conferencia (obra_id, semana, conferido_por, conferido_em)` e
  `public.obras_batimento_nota (obra_id, texto, escrito_por, escrito_em)` exatamente como a spec §10; funções de gatilho
  `public.obras_batimento_conferencia_autor()` e `public.obras_batimento_nota_autor()`; recusa sem e-mail com
  mensagem `OBRAS_BATIMENTO: …` e `errcode = '42501'`. A Task 9 grava nelas e depende de autor e hora virem do banco.

- [ ] **Step 1: Escrever o teste estático**, copiando os utilitários `semComentarios`, `corpo(nome)`, `tabela(nome)` de
  `__tests__/sql-obras-ciclo-cliente.test.ts`. Casos e asserções:

```ts
it('o arquivo existe')
it('cria as duas tabelas com as colunas, chaves e checks da spec §10', () => {
  const c = tabela('obras_batimento_conferencia'), n = tabela('obras_batimento_nota')
  expect(c).toMatch(/obra_id uuid not null references public\.obras_obra\(id\) on delete cascade/i)
  expect(c).toMatch(/semana date not null/i); expect(c).toMatch(/conferido_por text not null/i)
  expect(c).toMatch(/conferido_em timestamptz not null default now\(\)/i); expect(c).toMatch(/primary key \(obra_id, semana\)/i)
  expect(n).toMatch(/obra_id uuid primary key references public\.obras_obra\(id\) on delete cascade/i)
  expect(n).toMatch(/texto text not null check \(char_length\(btrim\(texto\)\) between 1 and 200\)/i)
  expect(n).toMatch(/escrito_por text not null/i); expect(n).toMatch(/escrito_em timestamptz not null default now\(\)/i)
  // RLS ligada nas duas
})
it('gatilhos before insert or update: autor = e-mail do JWT, recusa sem e-mail, hora = now()', () => {
  // para cada função: contém auth.jwt() ->> 'email', raise exception 'OBRAS_BATIMENTO:, errcode = '42501',
  // new.conferido_por := v_email / new.escrito_por := v_email, new.conferido_em := now() / new.escrito_em := now()
  // create trigger … before insert or update on public.obras_batimento_<tabela> for each row
  // revoke execute on function public.obras_batimento_<tabela>_autor() from public, anon, authenticated
})
it('RLS: select, insert, update e delete com obras_has_access() nas duas; anon sem nada', () => {
  // 8 policies "for (select|insert|update|delete) to authenticated" com (select public.obras_has_access());
  // insert com "with check", update com "using" e "with check"; revoke all … from anon; revoke truncate … from authenticated
  expect(semComentarios).not.toMatch(/security definer/i); expect(semComentarios).not.toMatch(/service_role/i)
})
it('não altera obras_obra nem outra tabela', () => {
  expect(semComentarios).not.toMatch(/alter table public\.obras_obra/i)
  expect(semComentarios).not.toMatch(/\b(update|insert into|drop table)\s+public\./i)
})
it('tem seção 0, transação e verificação N/N OK depois do commit')
// seção 0 com to_regprocedure('public.obras_has_access()'), to_regclass('public.obras_obra') e "Nada foi alterado";
// "*** FALHOU ***" e "RESUMO:" depois do commit; "ROLLBACK" no cabeçalho
describe('docs/obras/2026-12-03-verificacao-batimento.sql', () => {
  it('traz a migration idêntica dentro da transação, sem commit, e desfaz tudo no fim') // igual ao do ciclo
  it('cobre os casos pedidos com fixture TESTE-, e-mails .invalid e pg_temp.como', () => {
    // contém cada nome de caso do Step 4 e raise exception 'RESUMO: %/13 OK'; não contém @manfac.com.br
  })
})
```

- [ ] **Step 2: Rodar e ver falhar.** `TZ=UTC npx jest __tests__/sql-obras-batimento.test.ts` → FAIL ("o arquivo existe").

- [ ] **Step 3: Escrever `sdd-sql-obras-batimento.sql`** no padrão de `.claude/rules/sql.md`, nesta ordem:
  - Cabeçalho: spec, plano, `ESTADO: NÃO APLICADO`; como aplicar (SQL Editor, projeto `iyytcavcgukfjnjjrerx`, **antes do
    deploy**, depois de o roteiro terminar em `RESUMO: 13/13 OK`); `ROLLBACK (só depois de reverter o app)`:
    `drop table public.obras_batimento_conferencia, public.obras_batimento_nota;` e o `drop function` das duas funções
    de gatilho (apaga as marcações).
  - `begin;` · **seção 0** (aborta se `to_regprocedure('public.obras_has_access()')` ou `to_regclass('public.obras_obra')`
    forem nulos, mensagem terminando em "Nada foi alterado.") · **§1 tabelas** (`create table if not exists`, texto da
    spec §10) · **§2 gatilhos** (uma função por tabela, `language plpgsql set search_path = public`, sem `security definer`;
    e-mail `nullif(lower(trim(auth.jwt() ->> 'email')), '')`, nulo → `raise exception 'OBRAS_BATIMENTO: sem e-mail na
    sessão' using errcode = '42501'`; senão autor := e-mail e hora := `now()`, no insert e no update; `revoke execute`
    de `public, anon, authenticated`; `drop trigger if exists` + `create trigger … before insert or update`) ·
    **§3 RLS** (`enable row level security`; policies `"obras batimento leitura"`, `"obras batimento insert"`,
    `"obras batimento update"`, `"obras batimento delete"` em cada tabela, com `(select public.obras_has_access())`;
    `revoke all … from anon`; `revoke truncate … from authenticated`) · `commit;`
  - **Verificação depois do commit**, no formato da do ciclo (`v(n, verificacao, ok)` + linha 99 `RESUMO`), nove linhas:
    1 as duas tabelas existem com RLS ligada · 2 quatro policies por tabela, só `{authenticated}`, todas citando
    `obras_has_access()` (8) · 3 nenhuma policy para `anon`/`public` · 4 `anon` sem select/insert/update/delete;
    `authenticated` com os quatro e sem truncate · 5 chaves `(obra_id, semana)` e `(obra_id)` · 6 as duas FKs para
    `obras_obra` com `confdeltype = 'c'` · 7 check de 1 a 200 na nota · 8 gatilhos de autoria nas duas · 9
    `authenticated` não executa as funções de gatilho.

- [ ] **Step 4: Escrever o roteiro `docs/obras/2026-12-03-verificacao-batimento.sql`** no padrão de
  `docs/obras/2026-12-02-verificacao-ciclo-cliente.sql`: cabeçalho "NÃO EXECUTADO…", `begin;`, cópia literal entre
  `-- >>> MIGRATION` e `-- <<< MIGRATION`, utilitários `pg_temp.jwt/como/reg/tf/rec/passou/hoje` copiados de lá, fixture
  sem JWT (obras SPOT `TESTE-BATIMENTO-1` e `TESTE-BATIMENTO-2` com ids `00000000-0000-4000-8000-0000000ba701/02`;
  `hub_system_access` para `usuario.obras@teste.invalid`; `sem.acesso@teste.invalid` sem linha), um bloco
  `do $$ … exception when others then perform pg_temp.reg(…)` por caso, relatório final `raise exception 'RESUMO: %/13
  OK…'` e `rollback;`. Casos (o nome é o texto do `reg`; esperado entre parênteses):
  1 `fixture: 2 OS de teste e o acesso do usuário` (`ok:2|1`) · 2 `conferir grava o e-mail do JWT, não o enviado`
  (como `usuario.obras`, insert mandando `conferido_por = 'outro@teste.invalid'` → `ok:usuario.obras@teste.invalid`) ·
  3 `conferido_em é now(), não o enviado` (mandando `2020-01-01` → `ok:t`) · 4 `conferir duas vezes na mesma semana`
  (`duplicate key`) · 5 `desconferir apaga só a semana atual` (linhas da semana atual e da anterior; delete da atual →
  `ok:0|1`) · 6 `usuário sem acesso não lê nem grava` (como `sem.acesso`: select conta 0; insert → `RECUSADO`) ·
  7 `anon não grava` (`permission denied`) · 8 `sem e-mail no JWT é recusado` (como postgres com `pg_temp.jwt(null)` →
  `OBRAS_BATIMENTO`) · 9 `nota grava o autor do JWT` · 10 `nota trocada fica com o último autor` (insert … on conflict
  (obra_id) do update por outro usuário com acesso → autor novo, hora nova) · 11 `nota vazia ou só espaços recusada`
  (`check constraint`) · 12 `nota de 201 caracteres recusada e de 200 aceita` (`ok:recusada|aceita`) ·
  13 `apagar a obra apaga conferência e nota` (delete da obra como postgres → `ok:0|0`).

- [ ] **Step 5: Rodar e ver passar.** `TZ=UTC npx jest __tests__/sql-obras-batimento.test.ts` → PASS.

- [ ] **Step 6: Commit.** `git add sdd-sql-obras-batimento.sql docs/obras/2026-12-03-verificacao-batimento.sql __tests__/sql-obras-batimento.test.ts`
  · `git commit -m "feat(obras): SQL do Batimento de obras (conferência semanal e observação), não aplicado"`

---

### Task 2: Regras puras I — equipes, classificação e formato

**Files:**
- Create: `app/obras/programacao/_lib/equipes.ts`, `app/obras/programacao/_lib/classificacao.ts`,
  `app/obras/programacao/_lib/formato.ts`, `app/obras/programacao/__tests__/fixtures/os.ts`
- Test: `app/obras/programacao/__tests__/equipes.test.ts`, `app/obras/programacao/__tests__/classificacao.test.ts`

**Interfaces:**
- Consumes: `somaDias`, `diasDesde`, `Etapa` (`app/obras/_lib/tipos.ts`); `MapaResp`, `responsavelDe` (`app/obras/_lib/responsavel.ts`).
- Produces (`equipes.ts`): `equipeCanonica(texto: string | null | undefined): string` ('' quando vazio);
  `ehSemEquipe(canonica: string): boolean`; `ehPrestadorSemNome(canonica: string): boolean`;
  `ehEquipeManfac(canonica: string): boolean` (começa com `MANFAC - `); `compararEquipes(a: string, b: string): number`
  (equipes Manfac pelo número, depois prestadores em ordem alfabética); `equipesInativas(linhas: { codigo: string | null;
  ativo: boolean | null }[]): string[]` (canônicas com `ativo === false`).
- Produces (`formato.ts`): `normalizarBusca(s: string | null | undefined): string` (sem acento, maiúsculas, só `A-Z0-9`);
  `ddmm(iso: string | null): string` (`'—'` quando nulo); `intervaloTxt(inicio: string | null, fim: string | null): string`
  (`'dd/mm – dd/mm'` ou `'sem data'`).
- Produces (`classificacao.ts`):
  ```ts
  export const VALOR_OBRA_GRANDE = 10000
  export const ETAPAS_PROGRAMACAO = ['definir', 'levantamento', 'andamento', 'paralisado'] as const
  export type Coluna = 'aprogramar' | 'reprogramar' | 'programado' | 'execucao'
  export const COLUNAS: { k: Coluna; nome: string }[]            // na ordem da tela, com os nomes fixos
  export type LinhaObraSpot = { id: string; os: string | null; loja: string | null; cliente: string | null; etapa: Etapa;
    valor: number | string | null; equipe: string | null; pcm: string | null; inicio_plan: string | null;
    duracao: number | null; desde_etapa: string | null; modalidade: 'spot' | 'obra' }
  export type OsSpot = { id: string; os: string; loja: string; cliente: string; etapa: Etapa; valor: number | null;
    equipeOriginal: string; equipe: string; semEquipe: boolean; prestadorSemNome: boolean; pcm: string;
    inicio: string | null; duracao: number; fim: string | null; diasNaEtapa: number | null; remarcacoes: number;
    coluna: Coluna | null; vencidaHa: number; busca: string }
  export function fimDaOs(inicio: string | null, duracao: number | null): string | null
  export function colunaDa(o: Pick<OsSpot, 'etapa' | 'semEquipe' | 'inicio' | 'fim'>, hoje: string): Coluna | null
  export function montarOsSpot(l: LinhaObraSpot, remarcacoes: number, pessoas: MapaResp, hoje: string): OsSpot
  export const semValor: (o: Pick<OsSpot, 'valor'>) => boolean     // nulo ou 0
  export const obraGrande: (o: Pick<OsSpot, 'valor'>) => boolean   // valor >= VALOR_OBRA_GRANDE
  export function somaValor(oss: OsSpot[]): number
  export function ordemPorValor(a: OsSpot, b: OsSpot): number      // valor desc (nulo = 0), início asc (nulo por último), loja
  export function ordemPorInicio(a: OsSpot, b: OsSpot): number     // início asc (nulo por último), valor desc
  ```
- Produces (fixture): `HOJE = '2026-12-03'` e `osDeTeste(over?: Partial<LinhaObraSpot> & { remarcacoes?: number },
  pessoas?: MapaResp, hoje?: string): OsSpot` — monta por `montarOsSpot` a partir de uma linha SPOT padrão
  (`etapa 'andamento'`, `cliente 'DPSP'`, `loja 'LOJA TESTE'`, `equipe 'MANFAC - 20'`, `pcm 'YURI'`,
  `inicio_plan '2026-12-03'`, `duracao 1`, `valor 1000`, `desde_etapa null`, `id` e `os` aleatórios). Todas as tasks seguintes usam esta fixture.

- [ ] **Step 1: Testes de `equipes.ts`** (`equipes.test.ts`):

```ts
it('grafias Manfac viram "MANFAC - n" sem zero à esquerda', () => {
  for (const t of ['MANFAC-6', 'MANFAC- 6', 'MANFAC 6', 'MANFAC - 06', 'manfac  -  06 ', 'MANFAC–6']) expect(equipeCanonica(t)).toBe('MANFAC - 6')
  expect(equipeCanonica('Manfac - 3')).toBe('MANFAC - 3')
})
it('apelidos decididos pelo Jose em 02/12', () => {
  expect(equipeCanonica('YURI ALAN')).toBe('MANFAC - 20'); expect(equipeCanonica(' jean ')).toBe('MANFAC - 17')
  expect(equipeCanonica('Parceiro  Anderson')).toBe('ANDERSON CRUZ')
})
it('prestador aparece como está, em caixa alta e espaços normalizados', () => {
  expect(equipeCanonica('parceiro erli')).toBe('PARCEIRO ERLI'); expect(equipeCanonica('  gabriel   cardoso ')).toBe('GABRIEL CARDOSO')
  for (const v of [null, undefined, '', '   ']) expect(equipeCanonica(v)).toBe('')
})
it('sem equipe e prestador sem nome', () => {
  for (const t of ['', 'DEFINIR', 'PRESTADOR A CONTRATAR', 'OUTRO', 'PRESTADOR', 'PARCEIRO']) expect(ehSemEquipe(t)).toBe(true)
  expect(ehSemEquipe('PARCEIRO ERLI')).toBe(false)
  expect(ehPrestadorSemNome('PARCEIRO')).toBe(true); expect(ehPrestadorSemNome('DEFINIR')).toBe(false)
  expect(ehEquipeManfac('MANFAC - 20')).toBe(true); expect(ehEquipeManfac('ANDERSON CRUZ')).toBe(false)
})
it('ordem: equipes pelo número, depois prestadores', () => {
  expect(['ANDERSON CRUZ', 'MANFAC - 20', 'MANFAC - 3'].sort(compararEquipes)).toEqual(['MANFAC - 3', 'MANFAC - 20', 'ANDERSON CRUZ'])
})
it('inativas pelo código canonizado', () => {
  expect(equipesInativas([{ codigo: 'MANFAC-21', ativo: false }, { codigo: 'MANFAC - 5', ativo: true }, { codigo: null, ativo: false }])).toEqual(['MANFAC - 21'])
})
```

- [ ] **Step 2: Testes de `classificacao.ts` e `formato.ts`** (`classificacao.test.ts`, com `osDeTeste` e `HOJE`):

```ts
it('fim = início + duração, com duração mínima 1 (mesma soma do fimCalc da ficha)', () => {
  expect(fimDaOs('2026-11-26', 5)).toBe(somaDias('2026-11-26', 5)); expect(fimDaOs('2026-11-26', 5)).toBe('2026-12-01')
  for (const d of [null, 0, -3]) expect(fimDaOs('2026-12-02', d)).toBe('2026-12-03')
  expect(fimDaOs(null, 5)).toBeNull()
})
it('classifica na ordem da spec §6', () => {
  expect(osDeTeste({ equipe: '', inicio_plan: '2026-12-01' }).coluna).toBe('aprogramar')
  expect(osDeTeste({ equipe: 'DEFINIR' }).coluna).toBe('aprogramar')
  expect(osDeTeste({ inicio_plan: null }).coluna).toBe('aprogramar')
  const venc = osDeTeste({ inicio_plan: '2026-11-26', duracao: 5 }); expect([venc.coluna, venc.vencidaHa]).toEqual(['reprogramar', 2])
  const par = osDeTeste({ etapa: 'paralisado', inicio_plan: '2026-12-08', duracao: 5 }); expect([par.coluna, par.vencidaHa, par.fim]).toEqual(['reprogramar', 0, '2026-12-13'])
  expect(osDeTeste({ inicio_plan: '2026-12-01', duracao: 2 }).coluna).toBe('execucao')  // fim = hoje: não vencida
  expect(osDeTeste({ inicio_plan: '2026-12-02', duracao: null }).coluna).toBe('execucao')
  expect(osDeTeste({ inicio_plan: '2026-12-04' }).coluna).toBe('programado')
  const rel = osDeTeste({ etapa: 'relatorio', inicio_plan: '2026-11-01' }); expect([rel.coluna, rel.vencidaHa]).toEqual([null, 0])
})
it('monta a OS com equipe canônica, selos, dias na etapa, remarcações e valor numérico', () => {
  const o = osDeTeste({ equipe: 'PRESTADOR', valor: '56818.76', desde_etapa: '2026-11-26', remarcacoes: 3 })
  expect(o).toMatchObject({ equipe: 'PRESTADOR', equipeOriginal: 'PRESTADOR', semEquipe: true, prestadorSemNome: true, valor: 56818.76, diasNaEtapa: 7, remarcacoes: 3 })
  expect(osDeTeste({ valor: null }).valor).toBeNull()
})
it('chave de busca por campo, sem casar através da fronteira de dois campos', () => {
  const o = osDeTeste({ loja: 'DP X', os: '12', equipe: 'MANFAC-23' }, { YURI: { nome: 'Yuri Moreira', iniciais: 'YM' } })
  for (const q of ['MANFAC23', 'DPX', 'YURIMOREIRA', 'MOREIRA']) expect(o.busca.includes(q)).toBe(true)
  expect(o.busca.includes('X12')).toBe(false)
})
it('sem valor, obra grande, soma e ordens', () => {
  expect(semValor({ valor: null }) && semValor({ valor: 0 })).toBe(true); expect(obraGrande({ valor: 10000 })).toBe(true); expect(obraGrande({ valor: 9999.99 })).toBe(false)
  expect(somaValor([osDeTeste({ valor: null }), osDeTeste({ valor: 10 })])).toBe(10)
  // ordemPorValor: 500, 100, nulo; empate de valor → início mais cedo primeiro; ordemPorInicio: sem data por último
})
it('formato', () => {
  expect(normalizarBusca('São Gonçalo - 2')).toBe('SAOGONCALO2'); expect(ddmm('2026-12-05')).toBe('05/12'); expect(ddmm(null)).toBe('—')
  expect(intervaloTxt('2026-12-01', '2026-12-03')).toBe('01/12 – 03/12'); expect(intervaloTxt(null, null)).toBe('sem data')
})
```

- [ ] **Step 3: Rodar e ver falhar.** `TZ=UTC npx jest app/obras/programacao/__tests__/equipes.test.ts app/obras/programacao/__tests__/classificacao.test.ts` → FAIL (módulos inexistentes).

- [ ] **Step 4: Implementar os três módulos e a fixture.** `equipeCanonica`: apara, caixa alta, colapsa espaços; casa
  `^MANFAC\s*[-–]?\s*0*(\d+)$` → `MANFAC - ${Number(n)}`; depois aplica os apelidos sobre o texto já normalizado.
  `montarOsSpot`: `busca = [loja, os, equipe, equipeOriginal, pcm, nome do responsável].map(normalizarBusca).join('|')`;
  `vencidaHa = coluna !== null && fim && hoje > fim ? diasDesde(fim, hoje) : 0`; `diasNaEtapa = diasDesde(desde_etapa, hoje)`;
  `pcm` apara e põe em maiúsculas (chave de `obras_pessoa`).

- [ ] **Step 5: Rodar e ver passar.** Mesmo comando → PASS.

- [ ] **Step 6: Commit.** `git add app/obras/programacao/_lib app/obras/programacao/__tests__` · `git commit -m "feat(obras): regras da Programação — equipe canônica e classificação das OS SPOT"`

---

### Task 3: Regras puras II — semana de São Paulo, filtros e link, atividades do Field

**Files:**
- Create: `app/obras/programacao/_lib/semana.ts`, `app/obras/programacao/_lib/filtros.ts`, `app/obras/programacao/_lib/field.ts`
- Test: `app/obras/programacao/__tests__/filtros.test.ts`, `app/obras/programacao/__tests__/field.test.ts`

**Interfaces:**
- Consumes: Task 2 (`OsSpot`, `VALOR_OBRA_GRANDE`, `semValor`, `normalizarBusca`, `equipeCanonica`, `ehEquipeManfac`,
  `compararEquipes`); `CICLO`, `Etapa`, `somaDias` (`tipos.ts`); `diaSaoPaulo` (`ciclo/_lib/hoje.ts`).
- Produces (`semana.ts`): `segundaDaSemana(dia: string): string`; `fimDoMes(dia: string): string`.
- Produces (`filtros.ts`):
  ```ts
  export type Periodo = '' | 'hoje' | 'semana' | 'proxima' | 'mes' | 'intervalo'
  export type FiltroValor = '' | '10mil' | 'sem-valor'
  export type Atalho = 'sem-equipe' | 'sem-data' | 'vencidas' | 'remarcadas' | 'paralisadas'
  export const SEM_EQUIPE_DEFINIDA = 'sem-equipe'          // valor do filtro "Equipe ou prestador"
  export type Filtros = { q: string; periodo: Periodo; de: string; ate: string; cliente: string; resp: string;
    equipe: string; etapa: string; valor: FiltroValor; atalho: Atalho | '' }
  export const FILTROS_VAZIOS: Filtros
  export const PERIODOS: { k: Exclude<Periodo, ''>; rotulo: string }[]
  export const ATALHOS: { k: Atalho; rotulo: string }[]
  export type OpcoesFiltro = { clientes: string[]; responsaveis: string[]; equipes: string[]; prestadores: string[]; etapas: Etapa[] }
  export function lerFiltros(sp: URLSearchParams | Record<string, string | string[] | undefined>): Filtros
  export function filtrosParaQuery(f: Filtros): string      // '' ou '?q=…&periodo=…' nesta ordem de chaves
  export function intervaloDoPeriodo(f: Filtros, hoje: string): [string, string] | null
  export function passaNoFiltro(o: OsSpot, f: Filtros, hoje: string, ignorarAtalho?: boolean): boolean
  export function contarAtalhos(oss: OsSpot[], f: Filtros, hoje: string): Record<Atalho, number>
  export function filtroAtivo(f: Filtros): boolean
  export function opcoesDosFiltros(oss: OsSpot[]): OpcoesFiltro   // etapas na ordem do CICLO; equipes/prestadores por compararEquipes; responsáveis por nº de OS
  ```
- Produces (`field.ts`):
  ```ts
  export type LinhaAtividadeField = { order_id: string; scheduled_at: string; tecnico: string | null; identificador: string | null }
  export type AtividadeField = { equipe: string; dia: string; tipo: 'manutencao' | 'obra'; os: string }
  export function mapearAtividadesField(linhas: LinhaAtividadeField[], modalidadePorFieldId: Map<string, 'spot' | 'obra'>): AtividadeField[]
  export function rotuloAtividade(a: Pick<AtividadeField, 'tipo' | 'os'>): string   // 'Manutenção – OS 123' | 'Obra – OS 123'
  ```

- [ ] **Step 1: Testes de semana, período, busca, atalhos e link** (`filtros.test.ts`, `HOJE = '2026-12-03'`):

```ts
it('semana de segunda a domingo, em datas de São Paulo', () => {
  expect(segundaDaSemana('2026-12-03')).toBe('2026-11-30'); expect(segundaDaSemana('2026-12-06')).toBe('2026-11-30')
  expect(segundaDaSemana('2026-12-07')).toBe('2026-12-07'); expect(segundaDaSemana('2027-01-01')).toBe('2026-12-28')
  expect(fimDoMes('2026-12-03')).toBe('2026-12-31'); expect(fimDoMes('2028-02-10')).toBe('2028-02-29')
})
it('intervalo de cada período', () => {
  const f = (p: Partial<Filtros>) => intervaloDoPeriodo({ ...FILTROS_VAZIOS, ...p }, HOJE)
  expect(f({ periodo: 'hoje' })).toEqual(['2026-12-03', '2026-12-03']); expect(f({ periodo: 'semana' })).toEqual(['2026-11-30', '2026-12-06'])
  expect(f({ periodo: 'proxima' })).toEqual(['2026-12-07', '2026-12-13']); expect(f({ periodo: 'mes' })).toEqual(['2026-12-01', '2026-12-31'])
  expect(f({ periodo: 'intervalo', de: '2026-12-10' })).toEqual(['2026-12-10', '9999-12-31']); expect(f({})).toBeNull()
})
it('período por sobreposição de [início, fim]; OS sem data só em "Todo o período"', () => {
  const semana = { ...FILTROS_VAZIOS, periodo: 'semana' as const }
  expect(passaNoFiltro(osDeTeste({ inicio_plan: '2026-11-26', duracao: 5 }), semana, HOJE)).toBe(true)   // fim 01/12
  expect(passaNoFiltro(osDeTeste({ inicio_plan: '2026-12-08' }), semana, HOJE)).toBe(false)
  expect(passaNoFiltro(osDeTeste({ inicio_plan: null }), semana, HOJE)).toBe(false)
  expect(passaNoFiltro(osDeTeste({ inicio_plan: null }), FILTROS_VAZIOS, HOJE)).toBe(true)
})
it('busca parcial, sem acento, sem caixa e sem pontuação', () => {
  const o = osDeTeste({ loja: 'DP SÃO GONÇALO', os: '0926-016193', equipe: 'MANFAC-23' })
  for (const q of ['manfac 23', 'sao goncalo', 'são gonçalo', '0926016193', '0926-016']) expect(passaNoFiltro(o, { ...FILTROS_VAZIOS, q }, HOJE)).toBe(true)
  expect(passaNoFiltro(o, { ...FILTROS_VAZIOS, q: 'penha' }, HOJE)).toBe(false)
})
it('cliente, responsável, equipe (com sem equipe definida), etapa e valor', () => {
  // valor '10mil': 10000 passa, 9999.99 não; 'sem-valor': nulo e 0 passam; equipe SEM_EQUIPE_DEFINIDA só semEquipe;
  // equipe 'MANFAC - 23' casa equipe canônica; resp 'YURI' casa pcm; etapa 'paralisado' só paralisadas
})
it('atalhos e contagem ignorando o próprio atalho, mas não os outros filtros', () => {
  const oss = [osDeTeste({ equipe: '' }), osDeTeste({ inicio_plan: null }), osDeTeste({ inicio_plan: '2026-11-26', duracao: 5 }),
               osDeTeste({ remarcacoes: 2 }), osDeTeste({ etapa: 'paralisado', cliente: 'D1000' })]
  expect(contarAtalhos(oss, { ...FILTROS_VAZIOS, atalho: 'sem-data' }, HOJE)).toEqual({ 'sem-equipe': 1, 'sem-data': 1, vencidas: 1, remarcadas: 1, paralisadas: 1 })
  expect(contarAtalhos(oss, { ...FILTROS_VAZIOS, cliente: 'D1000' }, HOJE).paralisadas).toBe(1)
  expect(contarAtalhos(oss, { ...FILTROS_VAZIOS, cliente: 'D1000' }, HOJE)['sem-equipe']).toBe(0)
})
it('link: ida e volta estável, chaves na ordem da spec, vazio sem "?"', () => {
  const f: Filtros = { ...FILTROS_VAZIOS, q: 'dp penha', periodo: 'intervalo', de: '2026-12-01', ate: '2026-12-10', equipe: 'MANFAC - 23', valor: '10mil', atalho: 'sem-equipe' }
  expect(filtrosParaQuery(f)).toBe('?q=dp+penha&periodo=intervalo&de=2026-12-01&ate=2026-12-10&equipe=MANFAC+-+23&valor=10mil&atalho=sem-equipe')
  expect(lerFiltros(new URLSearchParams(filtrosParaQuery(f)))).toEqual(f); expect(filtrosParaQuery(FILTROS_VAZIOS)).toBe('')
})
it('link antigo ou editado à mão: valores inválidos são ignorados', () => {
  expect(lerFiltros({ periodo: 'ontem', valor: 'x', atalho: 'foo', etapa: 'xyz', de: '2026-13-40' })).toEqual(FILTROS_VAZIOS)
  expect(lerFiltros({ periodo: 'semana', de: '2026-12-01' }).de).toBe('')          // de/até só com intervalo
  expect(lerFiltros({ q: ['penha', 'outra'] }).q).toBe('penha')
})
```

- [ ] **Step 2: Testes do Field** (`field.test.ts`):

```ts
const vinc = new Map<string, 'spot' | 'obra'>([['W-SPOT', 'spot'], ['W-OBRA', 'obra']])
const L = (o: Partial<LinhaAtividadeField> = {}) => ({ order_id: 'W-X', scheduled_at: '2026-12-03T12:00:00Z', tecnico: 'MANFAC-1', identificador: '3141859', ...o })
it('ligada a OS SPOT do hub é ignorada', () => expect(mapearAtividadesField([L({ order_id: 'W-SPOT' })], vinc)).toEqual([]))
it('ligada a OBRA vira "obra"; sem vínculo vira "manutencao" com o identificador do Field', () => {
  expect(mapearAtividadesField([L({ order_id: 'W-OBRA', identificador: '777' })], vinc)).toEqual([{ equipe: 'MANFAC - 1', dia: '2026-12-03', tipo: 'obra', os: '777' }])
  expect(mapearAtividadesField([L()], vinc)).toEqual([{ equipe: 'MANFAC - 1', dia: '2026-12-03', tipo: 'manutencao', os: '3141859' }])
})
it('técnico que não é equipe Manfac fica de fora', () => expect(mapearAtividadesField([L({ tecnico: 'OPERACIONAL' }), L({ tecnico: null })], vinc)).toEqual([]))
it('o dia é o de São Paulo', () => expect(mapearAtividadesField([L({ scheduled_at: '2026-12-04T02:30:00Z' })], vinc)[0].dia).toBe('2026-12-03'))
it('em ordem de horário agendado e só com os quatro campos', () => {
  const r = mapearAtividadesField([L({ identificador: 'B', scheduled_at: '2026-12-03T15:00:00Z' }), L({ identificador: 'A', scheduled_at: '2026-12-03T11:00:00Z' })], vinc)
  expect(r.map((a) => a.os)).toEqual(['A', 'B']); expect(Object.keys(r[0]).sort()).toEqual(['dia', 'equipe', 'os', 'tipo'])
})
it('rótulos', () => { expect(rotuloAtividade({ tipo: 'manutencao', os: '3141859' })).toBe('Manutenção – OS 3141859'); expect(rotuloAtividade({ tipo: 'obra', os: '777' })).toBe('Obra – OS 777') })
```

- [ ] **Step 3: Rodar e ver falhar.** `TZ=UTC npx jest app/obras/programacao/__tests__/filtros.test.ts app/obras/programacao/__tests__/field.test.ts` → FAIL.

- [ ] **Step 4: Implementar** `semana.ts` (dia da semana por `Date.UTC`, sem fuso local), `filtros.ts` e `field.ts`
  nas assinaturas acima. Regras que o teste não esgota: busca compara `normalizarBusca(q)` com `o.busca` por `includes`
  (q vazio após normalizar = sem filtro); `resp` compara com `pcm` aparado e em maiúsculas; `lerFiltros` valida data
  real `AAAA-MM-DD`, aceita `etapa` só se for chave do `CICLO`, apara `q`, `cliente`, `resp`, `equipe`;
  `filtroAtivo` = algum campo diferente de `FILTROS_VAZIOS`; `mapearAtividadesField` ordena por `scheduled_at` antes de
  mapear e descarta quem não é `ehEquipeManfac(equipeCanonica(tecnico))`.

- [ ] **Step 5: Rodar e ver passar.** Mesmo comando → PASS.

- [ ] **Step 6: Commit.** `git commit -m "feat(obras): filtros da Programação no link, semana de São Paulo e atividades do Field"`

---

### Task 4: Leitura no servidor

**Files:**
- Create: `app/obras/programacao/_lib/leitura.ts`
- Test: `app/obras/programacao/__tests__/leitura.test.ts`

**Interfaces:**
- Consumes: Tasks 2–3 (`LinhaObraSpot`, `montarOsSpot`, `ETAPAS_PROGRAMACAO`, `equipesInativas`, `LinhaAtividadeField`,
  `mapearAtividadesField`, `AtividadeField`); `lerTodasAsLinhas` (`app/obras/_lib/ler-paginas.ts`); `somaDias`.
- Produces:
  ```ts
  export const COLUNAS_OBRA = 'id, os, loja, cliente, etapa, valor, equipe, pcm, inicio_plan, duracao, desde_etapa, modalidade'
  export type BaseSpot = { oss: OsSpot[]; pessoas: MapaResp }
  export async function lerBaseSpot(sb: SupabaseClient, universo: 'programacao' | 'batimento', hoje: string): Promise<{ data: BaseSpot } | { error: string }>
  export async function lerEquipesInativas(admin: SupabaseClient): Promise<string[] | null>
  export async function lerAtividadesField(admin: SupabaseClient, sb: SupabaseClient, hoje: string): Promise<AtividadeField[] | null>
  ```
  Nunca lançam. `null` = leitura falhou (a tela trata; nunca vira lista vazia).

- [ ] **Step 1: Escrever os testes** com o cliente falso encadeável de `app/obras/ciclo/__tests__/leitura.test.ts`
  (estendido com `neq`, `not`, `gte`, `lt`, `ilike` e um registro de chamadas por tabela e por cliente):

```ts
it('programação: só SPOT nas quatro etapas, só as colunas da spec, remarcações contadas por OS', async () => {
  // obras_obra devolve linhas 'a' e 'b'; obras_remarcacao [{obra_id:'a'},{obra_id:'a'},{obra_id:'z'}]; obras_pessoa [{chave:'YURI',…}]
  const r = await lerBaseSpot(sb, 'programacao', HOJE)
  expect(filtros.obras_obra).toContainEqual(['select', COLUNAS_OBRA]); expect(filtros.obras_obra).toContainEqual(['eq', 'modalidade', 'spot'])
  expect(filtros.obras_obra).toContainEqual(['in', 'etapa', ['definir', 'levantamento', 'andamento', 'paralisado']])
  expect('data' in r && r.data.oss.map((o) => o.remarcacoes)).toEqual([2, 0]); expect('data' in r && r.data.pessoas.YURI.nome).toBe('Yuri Moreira')
})
it('batimento: carteira aberta (etapa fora de faturado e cancelado)', async () => {
  expect(filtros.obras_obra).toContainEqual(['not', 'etapa', 'in', '(faturado,cancelado)'])
})
it('erro nas OS ou nas remarcações devolve erro, sem números; erro nas pessoas devolve mapa vazio')
it('equipes inativas pelo service role; erro devolve null', async () => {
  // admin.from('equipes') com select 'codigo, ativo' → ['MANFAC - 21']; com erro → null
})
it('Field: janela de 14 dias de São Paulo, sem arquivadas nem canceladas, só técnicos MANFAC, só as colunas necessárias', async () => {
  await lerAtividadesField(admin, sb, HOJE)
  expect(chamadasAdmin.activities).toEqual(expect.arrayContaining([
    ['select', 'id, order_id, scheduled_at, technicians!inner(name), work_orders(field_identifier)'],
    ['eq', 'archived', false], ['neq', 'status', 'canceled'], ['ilike', 'technicians.name', 'MANFAC%'],
    ['gte', 'scheduled_at', '2026-12-03T00:00:00-03:00'], ['lt', 'scheduled_at', '2026-12-17T00:00:00-03:00']]))
  expect(Object.keys(chamadasAdmin)).toEqual(['activities']); expect(Object.keys(chamadasSessao)).toEqual(['obras_obra'])
})
it('Field: atividade de OS SPOT do hub some, de OBRA vira "obra", sem vínculo vira "manutencao"', async () => {
  // activities: { order_id:'W1', technicians:{name:'MANFAC-1'}, work_orders:{field_identifier:'111'} } (e W2, W3);
  // obras_obra (sessão): [{field_id:'W1', modalidade:'spot'}, {field_id:'W2', modalidade:'obra'}]
  // → [{tipo:'obra', os:'222'}, {tipo:'manutencao', os:'333'}] com as chaves exatas dia/equipe/os/tipo
})
it('Field: erro em activities ou no vínculo devolve null (nunca lista vazia)')
```

- [ ] **Step 2: Rodar e ver falhar.** `TZ=UTC npx jest app/obras/programacao/__tests__/leitura.test.ts` → FAIL.

- [ ] **Step 3: Implementar `leitura.ts`.** As três leituras de `lerBaseSpot` em `Promise.all`; `obras_obra` e
  `obras_remarcacao` por `lerTodasAsLinhas` (ordenar por `id` quando `estavel`); pessoas como em
  `app/obras/base/page.tsx` (`select('chave, nome, iniciais').eq('area', 'Obras')`, mapa por `chave`). Field:
  `activities` por `lerTodasAsLinhas` no `admin`, limites `${dia}T00:00:00-03:00` de `hoje` e de `somaDias(hoje, 14)`;
  `technicians`/`work_orders` embutidos podem vir como objeto ou lista (normalizar para o primeiro); vínculo por
  `obras_obra.select('field_id, modalidade').not('field_id', 'is', null)` na **sessão**, em páginas. Mensagens de erro no
  formato `Falha ao ler …: <mensagem>` (como `app/obras/ciclo/_lib/leitura.ts`).

- [ ] **Step 4: Rodar e ver passar.** Mesmo comando → PASS.

- [ ] **Step 5: Commit.** `git commit -m "feat(obras): leitura da Programação (OS SPOT, remarcações, equipes inativas e Field por service role)"`

---

### Task 5: Barra de busca e filtros, com o estado no link

**Files:**
- Create: `app/obras/programacao/_ui/use-filtros.ts`, `app/obras/programacao/_ui/barra-filtros.tsx`
- Test: `app/obras/programacao/__tests__/barra-filtros.test.tsx`

**Interfaces:**
- Consumes: Task 3 (`Filtros`, `lerFiltros`, `filtrosParaQuery`, `passaNoFiltro`, `contarAtalhos`, `opcoesDosFiltros`,
  `filtroAtivo`, `FILTROS_VAZIOS`, `PERIODOS`, `ATALHOS`, `SEM_EQUIPE_DEFINIDA`, `intervaloDoPeriodo`); `nomeDoResponsavel`.
- Produces:
  ```ts
  // use-filtros.ts ('use client')
  export function useFiltros(oss: OsSpot[], iniciais: Filtros, hoje: string): { filtros: Filtros; mudar: (f: Filtros) => void;
    passa: (o: OsSpot) => boolean; filtradas: OsSpot[]; contagens: Record<Atalho, number>; opcoes: OpcoesFiltro; ativo: boolean }
  // barra-filtros.tsx ('use client')
  export default function BarraFiltros(p: { filtros: Filtros; mudar: (f: Filtros) => void; contagens: Record<Atalho, number>;
    opcoes: OpcoesFiltro; pessoas: MapaResp; hoje: string; extra?: React.ReactNode }): JSX.Element
  ```
  `mudar` guarda o estado e chama `window.history.replaceState(null, '', window.location.pathname + filtrosParaQuery(f))`.
  As quatro telas usam este par; `extra` recebe os interruptores próprios da tela (ex.: "Ocultar OS sem valor").

- [ ] **Step 1: Escrever o teste** com um componente de apoio que usa `useFiltros(oss, iniciais, HOJE)` e desenha a
  barra e `<output data-testid="n">{filtradas.length}</output>`; antes de cada teste
  `window.history.replaceState({}, '', '/obras/programacao')` e `jest.spyOn(window.history, 'replaceState')`:

```tsx
it('digitar na busca filtra na hora e grava ?q= no link, sem recarregar', async () => {
  await user.type(screen.getByRole('searchbox', { name: /Buscar loja, OS, equipe/ }), 'penha')
  expect(screen.getByTestId('n')).toHaveTextContent('1')
  expect(window.history.replaceState).toHaveBeenLastCalledWith(null, '', '/obras/programacao?q=penha')
})
it('atalho "Sem equipe" mostra a contagem, liga atalho=sem-equipe e desliga no segundo clique', async () => {
  const b = screen.getByRole('button', { name: /Sem equipe \(1\)/ }); await user.click(b)
  expect(b).toHaveAttribute('aria-pressed', 'true'); expect(window.history.replaceState).toHaveBeenLastCalledWith(null, '', '/obras/programacao?atalho=sem-equipe')
  await user.click(b); expect(window.history.replaceState).toHaveBeenLastCalledWith(null, '', '/obras/programacao')
})
it('atalho com contagem zero e desligado fica desabilitado', () => expect(screen.getByRole('button', { name: /Paralisadas \(0\)/ })).toBeDisabled())
it('"Intervalo" mostra De e Até; outro período esconde', async () => {
  await user.selectOptions(screen.getByLabelText('Período'), 'intervalo'); expect(screen.getByLabelText('De')).toBeInTheDocument()
  await user.selectOptions(screen.getByLabelText('Período'), 'semana'); expect(screen.queryByLabelText('De')).toBeNull()
})
it('abre com os filtros do link e "limpar filtros" volta ao link sem query', async () => {
  // iniciais = { ...FILTROS_VAZIOS, q: 'penha' } → caixa de busca com "penha"; clicar "limpar filtros" → replaceState(null, '', '/obras/programacao')
})
it('"Mais filtros" alterna aria-expanded (celular)')
```

- [ ] **Step 2: Rodar e ver falhar.** `TZ=UTC npx jest app/obras/programacao/__tests__/barra-filtros.test.tsx` → FAIL.

- [ ] **Step 3: Implementar** o hook (`useState(iniciais)`, `useMemo` para `filtradas`, `contagens`, `opcoes`) e a barra
  com o layout de três linhas do mockup (`.fbar`): busca (`type="search"`, `aria-label` = o placeholder) + Período
  (`<label>` "Período"; + De/Até em `type="date"` com `aria-label` "De"/"Até" quando `intervalo`) + "Mais filtros"
  (`sm:hidden`, `aria-expanded`); linha secundária (Cliente em botões com `aria-pressed`,
  Responsável com o nome por `nomeDoResponsavel`, Equipe ou prestador com `sem equipe definida` e `<optgroup>` Equipes/
  Prestadores, Etapa por `nomeEtapa`, Valor em botões), escondida no celular até "Mais filtros" e sempre visível a partir
  de `sm`; linha de atalhos (botões com `aria-pressed`, `Sem equipe` com borda laranja, desabilitado quando `(0)` e
  desligado) + `extra`; "limpar filtros" só quando `ativo`. Trocar `periodo` para algo diferente de `intervalo` limpa
  `de`/`ate`.

- [ ] **Step 4: Rodar e ver passar.** Mesmo comando → PASS.

- [ ] **Step 5: Commit.** `git commit -m "feat(obras): barra de busca e filtros da Programação com o estado no link"`

---

### Task 6: Programação · Quadro (`/obras/programacao`) e o painel da OS

**Files:**
- Create: `app/obras/programacao/_lib/quadro.ts`, `app/obras/programacao/_ui/painel-os.tsx`,
  `app/obras/programacao/_quadro.tsx`, `app/obras/programacao/page.tsx`
- Modify: `app/obras/_ui/dialogo.tsx` (prop opcional `lateral`)
- Test: `app/obras/programacao/__tests__/quadro.test.ts`, `app/obras/programacao/__tests__/_quadro.test.tsx`,
  `app/obras/_ui/__tests__/dialogo.test.tsx` (um caso novo)

**Interfaces:**
- Consumes: Tasks 2–5; `Dialogo` (`app/obras/_ui/dialogo.tsx`); `Responsavel`; `moeda`, `nomeEtapa`.
- Produces (`quadro.ts`):
  ```ts
  export type ColunaQuadro = { coluna: Coluna; nome: string; oss: OsSpot[]; quantidade: number; valor: number; ocultas: number }
  export function montarQuadro(filtradas: OsSpot[], ocultarSemValor: boolean): { colunas: ColunaQuadro[];
    execucao: { valor: number; quantidade: number }; esperando: { valor: number; quantidade: number }; semValorOcultaveis: number }
  export function agendaDaEquipe(todas: OsSpot[], equipe: string): { emExecucao: OsSpot[]; proximas: OsSpot[] }  // execução por valor; Programado por início
  export type ObraGrandeParada = { os: OsSpot; emExecucao: OsSpot[]; proxima: OsSpot | null; situacao: 'sem-equipe' | 'sem-execucao' | 'obra-menor' | 'obra-maior' }
  export function obrasGrandesParadas(todas: OsSpot[], filtradas: OsSpot[]): ObraGrandeParada[]
  ```
- Produces (`painel-os.tsx`, `'use client'`): `export default function PainelOs(p: { os: OsSpot | null; todas: OsSpot[];
  pessoas: MapaResp; inativas?: string[]; onFechar: () => void })` — usado também nas Tasks 7, 8 e 9.
- Produces (`dialogo.tsx`): `lateral?: boolean` (padrão `false`; quem já usa não muda).
- Produces (`_quadro.tsx`, `'use client'`): `export default function TelaQuadro(p: { oss: OsSpot[]; pessoas: MapaResp; hoje: string; filtrosIniciais: Filtros })`.

- [ ] **Step 1: Testes de `quadro.ts`**:

```ts
it('quatro colunas na ordem da tela, com quantidade e soma de todas (inclusive as ocultas)', () => {
  const q = montarQuadro([osDeTeste({ equipe: '' }), osDeTeste({ inicio_plan: '2026-12-04', valor: 300 }), osDeTeste({ inicio_plan: '2026-12-04', valor: null })], true)
  expect(q.colunas.map((c) => c.nome)).toEqual(['A programar', 'Reprogramar', 'Programado', 'Em execução'])
  expect(q.colunas[2]).toMatchObject({ quantidade: 2, valor: 300, ocultas: 1 }); expect(q.colunas[2].oss).toHaveLength(1)
})
it('cartões do maior valor para o menor', () => { /* valores 100, 56818.76, 500 em Programado → [56818.76, 500, 100] */ })
it('"ocultar sem valor" nunca esconde A programar; desligado não esconde nada; N conta as ocultáveis', () => {
  // OS sem valor e sem equipe fica visível em A programar; semValorOcultaveis conta só fora de A programar
})
it('faixa: em execução × esperando (reprogramar + a programar), valor nulo soma 0', () => {
  // execução: 2 OS (1000 e nulo) → { valor: 1000, quantidade: 2 }; esperando: 1 reprogramar + 1 a programar
})
it('obras grandes paradas: equipe em obra menor, sem execução, sem equipe; próxima = início mais cedo', () => {
  // DP PENHA 2 (MANFAC - 23, 56818.76, início 26/11 dur 5 → Reprogramar); MANFAC - 23 em execução numa OS de 0 → 'obra-menor';
  // Programado da MANFAC - 23 em 10/12 (R$ 28.234,55) e 07/12 (R$ 500) → proxima = a de 07/12
  // grande sem nada em execução → 'sem-execucao'; grande sem equipe → 'sem-equipe'; OS de 9999 em Reprogramar não entra
})
```

- [ ] **Step 2: Testes da tela e do diálogo lateral**:

```tsx
it('mostra as quatro colunas com "N OS" e a soma em R$', () => { /* render TelaQuadro com 3 OS; getByRole('region', { name: 'Reprogramar' }) contém '1 OS' e /R\$\s*56\.818,76/ */ })
it('em Reprogramar mostra "venceu há 2 dias" e "remarcada 3×"; obra grande ganha "obra grande esperando"; sem equipe ganha selo')
it('"Ocultar OS sem valor (N)" começa ligado e esconde o cartão sem valor; desligar mostra', async () => {
  const t = screen.getByRole('switch', { name: /Ocultar OS sem valor \(1\)/ }); expect(t).toHaveAttribute('aria-checked', 'true')
  expect(screen.queryByText('LOJA SEM VALOR')).toBeNull(); await user.click(t); expect(screen.getByText('LOJA SEM VALOR')).toBeInTheDocument()
})
it('com filtro de valor ativo o interruptor some', () => { /* filtrosIniciais valor '10mil' → queryByRole('switch', { name: /Ocultar OS sem valor/ }) null */ })
it('clicar no cartão abre o painel com "Abrir ficha" para /obras/obra/<id>', async () => {
  await user.click(screen.getByRole('button', { name: /DP PENHA 2/ }))
  expect(screen.getByRole('link', { name: 'Abrir ficha' })).toHaveAttribute('href', `/obras/obra/${id}`)
})
// dialogo.test.tsx
test('lateral ancora o diálogo à direita sem mudar o comportamento', () => { /* render com lateral → dialog tem data-lateral="true"; sem a prop, não tem */ })
```

- [ ] **Step 3: Rodar e ver falhar.** `TZ=UTC npx jest app/obras/programacao/__tests__/quadro.test.ts app/obras/programacao/__tests__/_quadro.test.tsx app/obras/_ui/__tests__/dialogo.test.tsx` → FAIL.

- [ ] **Step 4: Implementar.**
  - `dialogo.tsx`: com `lateral`, `data-lateral="true"` e classes de painel à direita, altura cheia, largura até 440 px
    (`m-0 ml-auto h-dvh max-h-none rounded-none`), corpo sem o `max-h-[70vh]`. Nada mais muda.
  - `painel-os.tsx`: `Dialogo lateral`, título = loja, botão único `{ id: 'fechar-painel-os', texto: 'Fechar', ghost: true }`;
    corpo como o `osDrawer` do mockup: OS, cliente, valor (ou `sem valor`), selos de situação, lista Coluna · Etapa ·
    Equipe (+ `cadastro: inativa`) · Responsável · Início · Fim · Prazo (`N dias`) · Dias na etapa · Remarcações; "<equipe>
    hoje — em execução" e "Próximas programadas da equipe" (até 3) por `agendaDaEquipe`, ou "Sem equipe definida: falta
    escolher quem executa."; `<Link href={`/obras/obra/${os.id}`}>Abrir ficha</Link>`.
  - `_quadro.tsx`: cabeçalho (título e subtítulo do Quadro), `useFiltros` + `BarraFiltros` com `extra` = interruptor
    `role="switch"` (estado local, padrão ligado, some com `filtros.valor`), faixa, caixa de obras grandes (texto de
    situação: `sem equipe definida` · `sem OS em execução hoje` · `equipe em obra menor` · `equipe em obra maior`), e as
    colunas como `<section aria-label={nome}>` em grade (`md:grid-cols-4`, empilhadas no celular), cabeçalho com nome,
    `N OS`, soma e "x sem valor ocultas", e cartão = `<button>` que abre o `PainelOs`, com valor em destaque (ou
    `sem valor`), OS, loja, cliente, equipe canônica (ou selo `sem equipe`/`prestador sem nome`), `Responsavel`,
    `intervaloTxt` e, em Reprogramar, `venceu há N dia(s)` ou `prazo até dd/mm` e `remarcada N×`. Destaque laranja para
    obra grande em A programar/Reprogramar (`obra grande esperando`) e para o selo sem equipe.
  - `page.tsx`: porta → `lerBaseSpot(supabase, 'programacao', hojeSaoPaulo())` → erro com o texto fixo, senão
    `<TelaQuadro … filtrosIniciais={lerFiltros(await searchParams)} />`.

- [ ] **Step 5: Rodar e ver passar.** Mesmo comando → PASS.

- [ ] **Step 6: Commit.** `git commit -m "feat(obras): Programação · Quadro (colunas com valor, obras grandes paradas, painel da OS)"`

---

### Task 7: Programação · Equipes × obras (`/obras/programacao/equipes`)

**Files:**
- Create: `app/obras/programacao/_lib/equipes-obras.ts`, `app/obras/programacao/equipes/_equipes.tsx`,
  `app/obras/programacao/equipes/page.tsx`
- Test: `app/obras/programacao/__tests__/equipes-obras.test.ts`, `app/obras/programacao/__tests__/_equipes.test.tsx`,
  `app/obras/programacao/__tests__/equipes-page.test.tsx`

**Interfaces:**
- Consumes: Tasks 2–6 (`agendaDaEquipe`, `rotuloAtividade`, `lerBaseSpot`, `lerEquipesInativas`, `lerAtividadesField`, `PainelOs`).
- Produces:
  ```ts
  export type LinhaEquipe = { nome: string; manfac: boolean; emExecucao: OsSpot[]; emExecucaoForaDoFiltro: number;
    proximas: OsSpot[]; maisProximas: number; total: number; quantidade: number;
    reprogramar: { quantidade: number; valor: number; grandes: OsSpot[] };
    hojeFora: { rotulo: string; mais: number } | null; ociosa: boolean; semDadoDoField: boolean; inativa: boolean; inativaComOsEmCampo: boolean }
  export function montarEquipesObras(p: { todas: OsSpot[]; passa: (o: OsSpot) => boolean; filtroAtivo: boolean;
    atividades: AtividadeField[] | null; inativas: string[]; hoje: string }): { semEquipe: OsSpot[]; equipes: LinhaEquipe[]; prestadores: LinhaEquipe[]; ociosas: string[] }
  export default function TelaEquipes(p: { oss: OsSpot[]; pessoas: MapaResp; hoje: string; filtrosIniciais: Filtros;
    atividades: AtividadeField[] | null; inativas: string[] })      // _equipes.tsx
  ```
  Regras (spec §8): `emExecucao` e `proximas` (até 3, por início) sobre as filtradas; "em execução hoje" para ociosa
  olha **todas**; `total` = R$ programado + execução das filtradas; `hojeFora` só quando a equipe não tem OS SPOT em
  execução hoje: primeira atividade de `hoje` + `mais`; `ociosa` = equipe Manfac, sem OS SPOT em execução hoje,
  `atividades !== null` e sem atividade hoje; `semDadoDoField` = mesma situação com `atividades === null`; prestador
  nunca é ocioso; `inativaComOsEmCampo` = inativa com qualquer OS na Programação; com filtro ativo só entram linhas com
  OS filtrada; ordem: `total` desc, `quantidade` desc, `compararEquipes`.

- [ ] **Step 1: Testes de `equipes-obras.ts`**:

```ts
it('ociosa: equipe Manfac sem OS SPOT em execução e sem atividade do Field hoje', () => {
  const r = montarEquipesObras({ todas: [osDeTeste({ equipe: 'MANFAC - 9', inicio_plan: '2026-12-05' })], passa: () => true, filtroAtivo: false, atividades: [], inativas: [], hoje: HOJE })
  expect(r.equipes[0]).toMatchObject({ nome: 'MANFAC - 9', ociosa: true, hojeFora: null }); expect(r.ociosas).toEqual(['MANFAC - 9'])
})
it('atividade de hoje (inclusive concluída) tira de ociosa e mostra a primeira com "+N"', () => {
  // atividades: duas manutenções da MANFAC - 9 hoje ('555', '556') e uma amanhã → hojeFora { rotulo: 'Manutenção – OS 555', mais: 1 }, ociosa false
})
it('sem dado do Field: nunca "ociosa"', () => { /* atividades null → { ociosa: false, semDadoDoField: true } */ })
it('prestador nunca é ocioso e vai para a lista de prestadores', () => { /* equipe 'ANDERSON CRUZ' sem execução → prestadores[0].ociosa false */ })
it('inativa: selo e "inativa com OS em campo" quando tem OS na Programação', () => { /* inativas ['MANFAC - 21'] */ })
it('bloco sem equipe por valor; listas por R$ programado + execução', () => {
  // semEquipe: equipe '' (R$ 100) e 'PRESTADOR' (R$ 30.148,15) → ordem [30148.15, 100];
  // MANFAC - 23 com R$ 28.234,55 programado vem antes de MANFAC - 3 com R$ 500
})
it('com filtro ativo, só equipes com OS que batem; execução fora do filtro é contada', () => {
  // passa = só OS da MANFAC - 23 → equipes só com MANFAC - 23; equipe com execução que não passa → emExecucaoForaDoFiltro 1
})
```

- [ ] **Step 2: Testes da tela e da página**:

```tsx
it('mostra "ociosa hoje", "Manutenção – OS 555" com "+1" e o bloco "Sem equipe definida"')
it('sem dado do Field, mostra "sem dado do Field hoje" e nenhum "ociosa hoje"', () => {
  render(<TelaEquipes … atividades={null} />); expect(screen.queryByText('ociosa hoje')).toBeNull(); expect(screen.getByText('sem dado do Field hoje')).toBeInTheDocument()
})
// equipes-page.test.tsx: mocks de @/lib/supabase/server, @/lib/auth/systemAccess, @/lib/supabase/admin e ../_lib/leitura
it('sem acesso: estado vazio e o service role nem é criado', async () => {
  hasSystemAccess.mockResolvedValue(false); const el = await EquipesPage({ searchParams: Promise.resolve({}) })
  render(el); expect(screen.getByText('Esta tela é de quem é responsável pelas obras')).toBeInTheDocument(); expect(createAdminClient).not.toHaveBeenCalled()
})
it('com acesso: cria o service role uma vez e lê equipes e Field com ele', async () => {
  // createAdminClient chamado 1×; lerEquipesInativas e lerAtividadesField recebem o mesmo objeto admin; lerBaseSpot recebe a sessão
})
```

- [ ] **Step 3: Rodar e ver falhar.** `TZ=UTC npx jest app/obras/programacao/__tests__/equipes-obras.test.ts app/obras/programacao/__tests__/_equipes.test.tsx app/obras/programacao/__tests__/equipes-page.test.tsx` → FAIL.

- [ ] **Step 4: Implementar** a montagem, a tela (cabeçalho de Equipes; `useFiltros` + `BarraFiltros`; bloco "Sem equipe
  definida" no topo com valor, coluna e datas, escondido quando o filtro de equipe aponta uma equipe; linha-resumo das
  ociosas; seções "Equipes" e "Prestadores" com as cinco colunas do mockup — Equipe · Em execução agora · Próximas
  programadas · Programado + execução · Reprogramar pendente; `ociosa hoje` em laranja; OS clicável abre `PainelOs`) e a
  página (porta → `createAdminClient()` → `Promise.all([lerBaseSpot(supabase, 'programacao', hoje),
  lerEquipesInativas(admin), lerAtividadesField(admin, supabase, hoje)])`; erro da base = texto fixo; inativas `null` = `[]`).

- [ ] **Step 5: Rodar e ver passar.** Mesmo comando → PASS.

- [ ] **Step 6: Commit.** `git commit -m "feat(obras): Programação · Equipes × obras (sem equipe, ociosa × manutenção do Field)"`

---

### Task 8: Programação · Agenda (`/obras/programacao/agenda`)

**Files:**
- Create: `app/obras/programacao/_lib/agenda.ts`, `app/obras/programacao/agenda/_agenda.tsx`, `app/obras/programacao/agenda/page.tsx`
- Test: `app/obras/programacao/__tests__/agenda.test.ts`, `app/obras/programacao/__tests__/_agenda.test.tsx`

**Interfaces:**
- Consumes: Tasks 2–7.
- Produces:
  ```ts
  export function diasDaAgenda(hoje: string): string[]            // 14 dias corridos a partir de hoje
  export function ehFimDeSemana(dia: string): boolean
  export type CelulaAgenda = { dia: string; os: OsSpot | null; outras: OsSpot[]; apagada: boolean; atividade: { rotulo: string; mais: number } | null }
  export type LinhaAgenda = { nome: string; inativa: boolean; celulas: CelulaAgenda[] }
  export type GrupoAgenda = { rotulo: 'Equipes' | 'Prestadores' | 'Sem equipe definida'; linhas: LinhaAgenda[] }
  export function montarAgenda(p: { todas: OsSpot[]; passa: (o: OsSpot) => boolean; filtroAtivo: boolean;
    atividades: AtividadeField[] | null; inativas: string[]; hoje: string }): { dias: string[]; grupos: GrupoAgenda[] }
  export default function TelaAgenda(p: { oss: OsSpot[]; pessoas: MapaResp; hoje: string; filtrosIniciais: Filtros;
    atividades: AtividadeField[] | null; inativas: string[] })      // _agenda.tsx
  ```
  Regras (**pintura SUPERSEDED pelo ruling A1: cada dia de `[inicio, fim]` inclusive, com o `fim` da ficha**): só OS de
  Programado e Em execução, ~~pintadas em cada dia de trabalho, de `inicio` a `inicio + dur − 1` (o dia
  `fim` da ficha NÃO é pintado; ver "Decisões registradas")~~, dentro da janela; na célula, a
  primeira OS que passa no filtro, pela `ordemPorValor`, vira `os` e as demais vão em `outras` (sem cor de conflito);
  `apagada` = a OS mostrada não passa no filtro; atividade do Field pelo dia (primeira + `mais`). Linhas: equipes Manfac
  com OS ou atividade na janela, prestadores com OS na janela, e a linha `a definir` do grupo "Sem equipe definida"; com
  filtro ativo só linhas com OS que passa; grupos sem linha somem.

- [ ] **Step 1: Testes de `agenda.ts`**:

```ts
it('14 dias corridos com fim de semana', () => {
  const d = diasDaAgenda(HOJE); expect(d).toHaveLength(14); expect([d[0], d[13]]).toEqual(['2026-12-03', '2026-12-16'])
  expect(d.filter(ehFimDeSemana)).toEqual(['2026-12-05', '2026-12-06', '2026-12-12', '2026-12-13'])
})
// SUPERSEDED pelo ruling A1: o teste real pinta [início, fim] inclusive (dur 1 → 05 e 06/12)
it('OS pinta só os dias de trabalho (início a início + dur − 1); Reprogramar não entra', () => {
  // OS MANFAC - 13 início 05/12 dur 1 → só a célula de 05/12 (06/12 vazia); OS de dur 3 início 07/12 → 07, 08 e 09/12;
  // OS vencida de MANFAC - 13 não aparece em célula nenhuma
})
it('várias OS no mesmo dia: a de maior valor e as outras em "outras"', () => { /* 3 OS da MANFAC - 13 em 05/12 → os.valor 884.94, outras.length 2 */ })
it('atividade do Field no dia, rotulada', () => { /* manutenção '555' da MANFAC - 9 em 04/12 → célula de 04/12 com atividade { rotulo: 'Manutenção – OS 555', mais: 0 } e linha da MANFAC - 9 presente mesmo sem OS */ })
it('grupos na ordem Equipes, Prestadores, Sem equipe definida', () => {})
it('com filtro: só linhas com OS que batem; OS que não batem ficam apagadas', () => {
  // passa = loja 'DP PENHA 2'; MANFAC - 23 tem outra OS no mesmo dia que não passa → os é a que passa; outra linha de equipe some
})
```

- [ ] **Step 2: Testes da tela**:

```tsx
it('14 colunas de dia, fim de semana marcado', () => { /* 14 columnheaders de dia; os de 05/12, 06/12, 12/12, 13/12 com data-fim-de-semana="true" */ })
it('"+N" no mesmo dia, sem alerta de conflito', () => { expect(screen.getByRole('button', { name: '+2' })).toBeInTheDocument(); expect(screen.queryByText(/conflito/i)).toBeNull() })
it('"Manutenção – OS 555" na célula do Field e "livre" em equipe sem nada no dia')
it('sem dado do Field, avisa acima da grade', () => { /* atividades null → texto 'sem dado do Field hoje' */ })
```

- [ ] **Step 3: Rodar e ver falhar.** `TZ=UTC npx jest app/obras/programacao/__tests__/agenda.test.ts app/obras/programacao/__tests__/_agenda.test.tsx` → FAIL.

- [ ] **Step 4: Implementar.** Tela: cabeçalho da Agenda; `useFiltros` + `BarraFiltros`; legenda do mockup (OS com valor,
  OS sem valor, em execução, Manutenção no Field listrada, livre); tabela com primeira coluna fixa (`sticky left-0`),
  rolagem horizontal, cabeçalho `hoje`/dia da semana + `dd/mm`, colunas de fim de semana com fundo mais escuro e
  `data-fim-de-semana="true"`; OS da mesma linha em dias seguidos pode ocupar `colSpan` (como `agTable` do mockup); chip
  de OS colorido pela coluna do Quadro (abre `PainelOs`); "+N" é botão que abre um `Dialogo lateral` com a lista do dia
  (cada OS abre o `PainelOs`); chip do Field listrado com `rotuloAtividade`; célula vazia de equipe Manfac = `livre`;
  nota de rodapé "As N OS de Reprogramar não entram na grade: estão no Quadro." Página: igual à de Equipes (porta →
  admin → base + inativas + Field).

- [ ] **Step 5: Rodar e ver passar.** Mesmo comando → PASS.

- [ ] **Step 6: Commit.** `git commit -m "feat(obras): Programação · Agenda de 14 dias corridos com OS SPOT e atividades do Field"`

---

### Task 9: Batimento de obras (`/obras/batimento`)

**Files:**
- Create: `app/obras/batimento/_lib/batimento.ts`, `app/obras/batimento/_lib/leitura.ts`, `app/obras/batimento/_actions.ts`,
  `app/obras/batimento/_batimento.tsx`, `app/obras/batimento/page.tsx`
- Test: `app/obras/batimento/__tests__/batimento.test.ts`, `app/obras/batimento/__tests__/leitura.test.ts`,
  `app/obras/batimento/__tests__/actions.test.ts`, `app/obras/batimento/__tests__/_batimento.test.tsx`

**Interfaces:**
- Consumes: Task 1 (tabelas e gatilhos), Tasks 2–6 (`OsSpot`, `ordemPorValor`, `ordemPorInicio`, `useFiltros`,
  `BarraFiltros`, `PainelOs`, `lerBaseSpot`, `segundaDaSemana`, `ddmm`); `CICLO`, `nomeEtapa`; `hojeSaoPaulo`,
  `diaSaoPaulo`; `nomeDeQuemAgendou(email, [])` (`app/obras/_lib/agendamento.ts`) para mostrar quem.
- Produces:
  ```ts
  // _lib/batimento.ts
  export type Conferencia = { por: string; em: string }
  export type Nota = { texto: string; por: string; em: string }
  export type Ordem = 'valor' | 'inicio' | 'dias'
  export function montarBatimento(p: { oss: OsSpot[]; conferencias: Record<string, Conferencia>; ordem: Ordem; soNaoConferidas: boolean }):
    { total: number; conferidas: number; grupos: { etapa: Etapa; nome: string; quantidade: number; valor: number; conferidas: number; linhas: OsSpot[] }[] }
  // _lib/leitura.ts
  export async function lerMarcacoesBatimento(sb: SupabaseClient, semana: string):
    Promise<{ data: { conferencias: Record<string, Conferencia>; notas: Record<string, Nota> } } | { error: string }>
  // _actions.ts ('use server')
  export async function conferirAction(obraId: string): Promise<{ ok: true; conferencia: { por: string; em: string } } | { error: string }>
  export async function desconferirAction(obraId: string): Promise<{ ok: true } | { error: string }>
  export async function salvarNotaAction(obraId: string, texto: string): Promise<{ ok: true; nota: { texto: string; por: string; em: string } | null } | { error: string }>
  // _batimento.tsx ('use client')
  export default function TelaBatimento(p: { oss: OsSpot[]; pessoas: MapaResp; hoje: string; filtrosIniciais: Filtros;
    conferencias: Record<string, Conferencia>; notas: Record<string, Nota> })
  ```
  As actions calculam `semana = segundaDaSemana(hojeSaoPaulo())` no servidor (o navegador nunca escolhe semana, autor nem
  hora), autenticam e conferem o acesso como `autorizar(false)` de `app/obras/ciclo/cobrancas/_actions.ts`, validam o id
  por `const UUID = /^[0-9a-f]{8}-…$/i` inline, nunca lançam e só tocam `obras_batimento_conferencia`/`obras_batimento_nota`.
  Textos: `OS inválida.`, `A observação passa de 200 caracteres.` e os de `autorizar`/`FALHA` de Cobranças.

- [ ] **Step 1: Testes de `batimento.ts` e da leitura**:

```ts
it('agrupa a carteira aberta por etapa na ordem do CICLO, com quantidade, valor e conferidas do grupo', () => {
  // OS em andamento, levantamento e relatorio → grupos ['levantamento', 'andamento', 'relatorio'] com nomes de nomeEtapa
})
it('ordena por valor (padrão), por início e por dias na etapa', () => {})
it('"só não conferidas" tira as conferidas das linhas, mas o topo e os grupos contam todas', () => {
  // 3 OS, 1 conferida → total 3, conferidas 1; grupo.conferidas 1; linhas sem a conferida
})
it('leitura: conferências só da semana pedida e notas; erro em qualquer uma devolve erro', async () => {
  // filtros de obras_batimento_conferencia contém ['eq', 'semana', '2026-11-30']; mapas por obra_id { por, em } / { texto, por, em }
})
```

- [ ] **Step 2: Testes das actions** (`/** @jest-environment node */`, mocks de `@/lib/supabase/server`,
  `@/lib/auth/systemAccess` e `../../ciclo/_lib/hoje` como em `app/obras/ciclo/__tests__/cobrancas-actions.test.ts`;
  construtor encadeável com `insert`, `upsert`, `delete`, `eq`, `select`, `single`, `maybeSingle`, que registra
  `{ tabela, op, dados, opcoes, filtros }` e, por padrão, resolve o `select` com `{ conferido_por: 'g@manfac.com.br',
  conferido_em: '2026-12-06T21:00:00Z' }`; `ID` = uuid válido; `hoje` = valor devolvido pelo mock de `hojeSaoPaulo`):

```ts
it('recusa id que não é uuid sem tocar no banco', async () => {
  for (const id of ['x', '', 5, null]) for (const f of [conferirAction, desconferirAction]) expect('error' in (await f(id as never))).toBe(true)
  expect(chamadas).toHaveLength(0)
})
it('sem sessão ou sem acesso ao Obras nada é gravado')
it('conferir grava a obra e a segunda-feira de São Paulo, sem autor nem hora', async () => {
  hoje = '2026-12-06'  // domingo
  expect(await conferirAction(ID)).toEqual({ ok: true, conferencia: { por: 'g@manfac.com.br', em: '2026-12-06T21:00:00Z' } })
  expect(chamadas[0]).toMatchObject({ tabela: 'obras_batimento_conferencia', op: 'insert' }); expect(chamadas[0].dados).toEqual({ obra_id: ID, semana: '2026-11-30' })
})
it('já conferida por outra pessoa (23505): devolve quem conferiu, sem erro', async () => {
  // insert com error { code: '23505' }; leitura da linha existente → { ok: true, conferencia: { por: 'outra@manfac.com.br', … } }
})
it('desconferir apaga só a linha da semana atual', async () => {
  await desconferirAction(ID); expect(chamadas[0]).toMatchObject({ op: 'delete', filtros: [['obra_id', ID], ['semana', '2026-11-30']] })
})
it('observação: aparada, upsert por obra_id sem autor nem hora', async () => {
  await salvarNotaAction(ID, '  aguardando material  ')
  expect(chamadas[0]).toMatchObject({ tabela: 'obras_batimento_nota', op: 'upsert', dados: { obra_id: ID, texto: 'aguardando material' }, opcoes: { onConflict: 'obra_id' } })
})
it('observação: 200 caracteres contados como o banco (emoji = 1), 201 recusada, só espaços apaga', async () => {
  expect('ok' in (await salvarNotaAction(ID, '🙂'.repeat(200)))).toBe(true)
  expect(await salvarNotaAction(ID, 'a'.repeat(201))).toEqual({ error: 'A observação passa de 200 caracteres.' })
  expect(await salvarNotaAction(ID, '   ')).toEqual({ ok: true, nota: null }); expect(chamadas.at(-1)).toMatchObject({ tabela: 'obras_batimento_nota', op: 'delete' })
})
it('só toca nas tabelas do Batimento', () => expect(new Set(chamadas.map((c) => c.tabela))).toEqual(new Set(['obras_batimento_conferencia', 'obras_batimento_nota'])))
```

- [ ] **Step 3: Testes da tela** (mock de `../_actions`):

```tsx
it('topo "1 de 3 conferidas esta semana", grupos na ordem do CICLO e linhas por valor')
it('"Ordenar por" Início e Dias na etapa reordenam; "Só não conferidas" esconde a conferida')
it('conferir chama a action e mostra quem e quando; erro mostra a mensagem e a caixa volta a desmarcada', async () => {
  conferirAction.mockResolvedValue({ ok: true, conferencia: { por: 'jose.guilherme@manfac.com.br', em: '2026-12-03T13:00:00Z' } })
  await user.click(screen.getByRole('checkbox', { name: /Conferida: OS 1126-011291/ })); expect(screen.getByText(/Jose · 03\/12/)).toBeInTheDocument()
  conferirAction.mockResolvedValue({ error: 'Não deu para gravar.' }) // outra linha → role="alert" com o texto e checkbox não marcado
})
it('observação tem maxLength 200, salva ao sair do campo e mostra quem escreveu', async () => {
  // blur → salvarNotaAction(ID, 'aguardando material'); depois "por Jose · 03/12"
})
```

- [ ] **Step 4: Rodar e ver falhar.** `TZ=UTC npx jest app/obras/batimento` → FAIL.

- [ ] **Step 5: Implementar.**
  - `batimento.ts`: grupos pelo `CICLO` sem `faturado`; contagens antes de "só não conferidas"; ordens: `valor` =
    `ordemPorValor`, `inicio` = `ordemPorInicio`, `dias` = `diasNaEtapa` desc (nulo por último) e depois valor.
  - `leitura.ts`: conferências por `.eq('semana', semana)`; notas por `lerTodasAsLinhas`; cliente da sessão.
  - `_actions.ts`: conferir = `insert({ obra_id, semana }).select('conferido_por, conferido_em').single()`; erro `23505`
    → `select … .eq('obra_id').eq('semana').maybeSingle()` e devolve essa; desconferir = `delete().eq('obra_id').eq('semana')`
    (0 linhas também é ok: o estado final é "não conferida"); nota = texto aparado, contagem por `Array.from(t).length`,
    vazio → `delete().eq('obra_id')`, senão `upsert({ obra_id, texto }, { onConflict: 'obra_id' }).select('texto,
    escrito_por, escrito_em').single()`. Sem `revalidatePath` (a tela atualiza o próprio estado).
  - `_batimento.tsx`: cabeçalho com selo `em teste` e a nota fixa; `useFiltros` + `BarraFiltros`; topo com barra de
    progresso, "Ordenar por" (botões `aria-pressed`, padrão Valor) e `role="switch"` "Só não conferidas"; um `<details>`
    por etapa (aberto: `andamento`) com Etapa · Qtd · Valor · "x de y conferidas"; tabela com as colunas da spec §8 (OS ·
    Loja · Cliente · Equipe · Responsável · Início · Fim · Valor · Dias na etapa · Remarcações · Conferida · Observação);
    checkbox com `aria-label="Conferida: OS <os>"`, rótulo `<Nome> · dd/mm` (dia de SP de `em`); observação `maxLength={200}`
    salva no `blur` e no Enter, com "por <Nome> · dd/mm"; erro em `role="alert"` na linha; OS abre `PainelOs`.
  - `page.tsx`: porta → `Promise.all([lerBaseSpot(supabase, 'batimento', hoje), lerMarcacoesBatimento(supabase,
    segundaDaSemana(hoje))])` → qualquer erro = texto fixo (nunca "0 conferidas"), senão `TelaBatimento`.

- [ ] **Step 6: Rodar e ver passar.** `TZ=UTC npx jest app/obras/batimento __tests__/use-server-exports-async.test.ts` → PASS.

- [ ] **Step 7: Commit.** `git commit -m "feat(obras): Batimento de obras (em teste) — conferência semanal e observação por OS"`

---

### Task 10: Navegação em dois níveis

**Files:**
- Create: `app/obras/_ui/navegacao.ts`, `app/obras/_ui/navegacao-obras.tsx`
- Modify: `app/obras/layout.tsx` (import, comentário do topo e `<AbasObras />` → `<NavegacaoObras />`)
- Delete: `app/obras/_ui/abas-obras.tsx`
- Modify: `.claude/rules/obras.md` (linha "`base/`, `diario/`, `tarefas/` — as três abas do layout…": agora a barra de
  dois níveis em `_ui/navegacao-obras.tsx`, item ativo por `posicaoDaRota`)
- Test: `app/obras/_ui/__tests__/navegacao-obras.test.tsx`

**Interfaces:**
- Produces:
  ```ts
  export type IdItemSpot = 'base' | 'programacao' | 'campo' | 'ciclo' | 'batimento' | 'painel'
  export type Subaba = { href: string; rotulo: string; exata?: boolean }
  export type ItemSpot = { id: IdItemSpot; rotulo: string; legenda: string; href: string; prefixos: string[]; selo?: string; subabas?: Subaba[]; levaFiltros?: boolean }
  export const ITENS_SPOT: ItemSpot[]
  export function posicaoDaRota(pathname: string): { nivel1: 'spot' | 'obras'; item: IdItemSpot | null; subaba: string | null }
  export default function NavegacaoObras(): JSX.Element          // navegacao-obras.tsx ('use client')
  ```
  `ITENS_SPOT`, nesta ordem (rótulo · legenda · href · prefixos · subabas): Base · `consulta de todas as OS` ·
  `/obras/base` · `/obras/base`, `/obras/obra` — Programação · `1 · antes de executar` · `/obras/programacao` ·
  `/obras/programacao` · Quadro (`/obras/programacao`, exata), Equipes × obras (`/obras/programacao/equipes`), Agenda
  (`/obras/programacao/agenda`), `levaFiltros: true` — Campo · `2 · durante` · `/obras/diario` · `/obras/diario`,
  `/obras/tarefas` · Diário do dia, Tarefas — Ciclo do cliente · `3 · depois` · `/obras/ciclo` · `/obras/ciclo` (sem
  subabas) — Batimento de obras · `obra a obra` · `/obras/batimento` · selo `em teste` — Painel gerencial · `gestão` ·
  `/obras/painel`. Nível 1: SPOT → `/obras/base`; OBRAS → `/obras/obras` (ativo em `/obras/obras` e abaixo).
  Prefixo casa por igualdade ou `startsWith(prefixo + '/')`.

- [ ] **Step 1: Escrever o teste** (mock de `next/navigation` com `usePathname` variável e `useRouter` com `push` espião):

```tsx
it.each([
  ['/obras/base', 'spot', 'base', null], ['/obras/obra/abc', 'spot', 'base', null],
  ['/obras/programacao', 'spot', 'programacao', '/obras/programacao'], ['/obras/programacao/equipes', 'spot', 'programacao', '/obras/programacao/equipes'],
  ['/obras/programacao/agenda', 'spot', 'programacao', '/obras/programacao/agenda'], ['/obras/diario', 'spot', 'campo', '/obras/diario'],
  ['/obras/tarefas', 'spot', 'campo', '/obras/tarefas'], ['/obras/ciclo/fila', 'spot', 'ciclo', null], ['/obras/batimento', 'spot', 'batimento', null],
  ['/obras/painel', 'spot', 'painel', null], ['/obras/obras', 'obras', null, null], ['/obras/obras/x/cronograma', 'obras', null, null],
  ['/obras/sincronizar', 'spot', null, null],
])('posicaoDaRota(%s)', (p, n1, item, sub) => expect(posicaoDaRota(p)).toEqual({ nivel1: n1, item, subaba: sub }))
it('marca item e subaba ativos com aria-current="page"', () => { /* em /obras/programacao/agenda: links 'Programação' e 'Agenda' com aria-current, 'Quadro' sem */ })
it('em /obras/obras só o nível 1 aparece', () => { /* OBRAS com aria-current; queryByRole('link', { name: /Programação/ }) null */ })
it('"Batimento de obras" traz o selo "em teste"')
it('Ciclo do cliente não repete as subabas da tela', () => { /* em /obras/ciclo/fila: queryByRole('link', { name: 'Fila do Gabriel' }) null */ })
it('as rotas de hoje continuam as mesmas', () => {
  // renderizado em /obras/diario (mostra as subabas do Campo); hrefs: Base /obras/base, Campo /obras/diario, Diário do dia /obras/diario, Tarefas /obras/tarefas, Ciclo /obras/ciclo, Painel /obras/painel, OBRAS /obras/obras
})
it('subaba da Programação leva os filtros do link', async () => {
  window.history.replaceState({}, '', '/obras/programacao?q=penha'); caminho = '/obras/programacao'
  await user.click(screen.getByRole('link', { name: 'Agenda' })); expect(push).toHaveBeenCalledWith('/obras/programacao/agenda?q=penha')
})
```

- [ ] **Step 2: Rodar e ver falhar.** `TZ=UTC npx jest app/obras/_ui/__tests__/navegacao-obras.test.tsx` → FAIL.

- [ ] **Step 3: Implementar.** `navegacao-obras.tsx`: `usePathname()` + `posicaoDaRota`; três linhas como o mockup
  (`.l1`, `.l2`, `.l3`): nível 1 em abas; nível 2 (só no SPOT) com rótulo em destaque, legenda pequena e selo,
  `overflow-x-auto` (rola no celular); subabas em pílulas quando o item ativo tem `subabas`. Todos `<Link>` com
  `aria-current="page"` no ativo. Em item com `levaFiltros`, o `onClick` da subaba, quando `window.location.search` não é
  vazio e não há tecla modificadora, faz `preventDefault()` e `router.push(href + window.location.search)`.
  `layout.tsx`: só troca o import, o uso e o comentário que cita `abas-obras.tsx`. Apagar `abas-obras.tsx`
  (`grep -rn "abas-obras\|AbasObras" app` deve voltar vazio).

- [ ] **Step 4: Rodar e ver passar.** `TZ=UTC npx jest app/obras/_ui` → PASS.

- [ ] **Step 5: Suíte do módulo e tipos.** `TZ=UTC npx jest app/obras app/api/obras __tests__/sql-obras __tests__/use-server-exports-async`
  → tudo verde (A40 isolado se estourar); `npx tsc --noEmit -p .` → sem erros.

- [ ] **Step 6: Commit.** `git add -A app/obras .claude/rules/obras.md` · `git commit -m "feat(obras): navegação do Gestão de Obras em dois níveis (SPOT | OBRAS), rotas de hoje intactas"`

---

### Task 11: Documentação

**Files:**
- Modify: `.claude/rules/obras.md` (seção nova no fim)
- Modify: `.claude/rules/sql.md` (linha nova na tabela "Estado das migrations em produção")
- Modify: `docs/DIVIDAS.md` (seção nova no fim)

**Interfaces:**
- Consumes: tudo acima. Sem código.

- [ ] **Step 1: Seção em `.claude/rules/obras.md`:** "### Programação, Batimento e navegação do SPOT (Frente 2, branch
  `feat/spots-programacao`, 03/12/2026)" com: spec e plano; rotas novas e a barra de dois níveis (`_ui/navegacao.ts`,
  Ciclo mantém o próprio subnav); onde fica o código (`programacao/_lib/*`, `_ui/*`, `batimento/*`); regras que mordem —
  fim = `fimDaOs` (mesma soma do `fimCalc`; B8 aberta), vínculo com o Field por `obras_obra.field_id = activities.order_id`,
  service role só para `equipes` e Field depois da porta e só com as colunas listadas, falha do Field = "sem dado do Field
  hoje" (nunca "ociosa"), filtros no link por `window.history.replaceState` (não `router.replace`), equipe canônica só na
  exibição, nada grava em `obras_obra`; SQL `sdd-sql-obras-batimento.sql` **NÃO APLICADO**, ordem SQL antes do app (sem o
  SQL só o Batimento mostra erro de leitura; a Programação não depende dele).
- [ ] **Step 2: Linha em `.claude/rules/sql.md`:** `obras-batimento` (`sdd-sql-obras-batimento.sql`, branch
  `feat/spots-programacao`) — **NÃO APLICADO** (escrito em 03/12/2026); duas tabelas com RLS `obras_has_access()` e
  gatilhos de autoria; verificação 9/9 `OK`; roteiro `docs/obras/2026-12-03-verificacao-batimento.sql` 13/13; antes do
  deploy; rollback no cabeçalho.
- [ ] **Step 3: `docs/DIVIDAS.md`, seção "03/12/2026 — Obras: Programação e Batimento (`feat/spots-programacao`),
  deixado de propósito":** ~~a Agenda pinta os dias de trabalho (início a início + dur − 1) e o cartão mostra o `fim` da
  ficha (início + dur), um dia de diferença até a B8 ser decidida~~ (**SUPERSEDED pelo ruling A1**: a Agenda pinta
  `[início, fim]` inclusive; a dívida registrada é "OS de 1 dia ocupa 2 células" até a B8); "ociosa" depende do
  espelho do Cockpit estar em dia (sincronização a cada 5 min; espelho parado sem erro = atividade faltando); falha ao ler
  `equipes` some com os selos de inativa sem aviso; um atalho por vez no link; filtros não passam da Programação para o
  Batimento; técnico do Field fora do padrão `MANFAC…` não conta; mais o que os revisores deixarem para depois, cada item
  com motivo e consequência no formato da seção.
- [ ] **Step 4: Conferir.** `TZ=UTC npx jest __tests__/sql-obras-batimento.test.ts` → PASS (o teste não lê os .md; serve
  para ver que nada do SQL mudou).
- [ ] **Step 5: Commit.** `git add .claude/rules/obras.md .claude/rules/sql.md docs/DIVIDAS.md` · `git commit -m "docs(obras): Programação, Batimento e navegação do SPOT — regras, estado do SQL e dívidas"`

---

## Resumo de implantação (para o Jose; nada disso é feito pelo plano)

1. No SQL Editor do projeto `iyytcavcgukfjnjjrerx`, rodar o roteiro inteiro `docs/obras/2026-12-03-verificacao-batimento.sql`
   → tem de terminar em `RESUMO: 13/13 OK` (desfaz tudo).
2. Aplicar `sdd-sql-obras-batimento.sql` → a verificação do fim tem de dar `RESUMO: 9/9 OK`. Registrar em
   `.claude/rules/sql.md` e `.claude/rules/obras.md` ("aplicado em …").
3. Merge do `feat/spots-programacao` no master só depois do passo 2; push; Deploy no EasyPanel; conferir o `Last-Modified`
   dos chunks (não o painel).
4. Aviso ao COP: a barra mudou (SPOT | OBRAS e os grupos do SPOT); nada mudou dentro das telas existentes; telas novas em
   Programação e Batimento de obras (em teste).
