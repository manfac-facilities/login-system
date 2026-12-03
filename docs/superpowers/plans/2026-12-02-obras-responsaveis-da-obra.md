# Obras — Responsáveis da obra · Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** cada OBRA ganha três responsáveis cadastráveis (engenheiro, coordenador, controle operacional). Os três
editam o cronograma, preparam e enviam relatórios e comunicação; só engenheiro ou admin validam.

**Architecture:** uma coluna nova em `obras_obra` e uma função de autorização nova no banco
(`obras_responsavel_ou_admin`), aplicada só às travas do cronograma, do rascunho e do envio; validar continua em
`obras_engenheiro_ou_admin`. No app, um helper puro (`papelNaObra`) espelha a regra em cada página e action.

**Tech Stack:** Next.js 16 (App Router, Server Actions), Supabase/Postgres 17 (triggers PL/pgSQL, RLS), Jest, Tailwind v4.

**Spec:** `docs/superpowers/specs/2026-12-02-obras-responsaveis-da-obra-design.md` (leia antes de qualquer tarefa).
**Mockup aprovado:** https://claude.ai/artifact/RWf1CEmpHCm6Cw2jYYZ5c4

## Global Constraints

- Ramo `feat/obras-responsaveis`. Respostas e textos de tela em português do Brasil.
- Banco de produção `iyytcavcgukfjnjjrerx`. **Nenhuma escrita em produção antes da Task 8**, e a Task 8 só com o ok
  explícito do Jose no chat. Consultas só de leitura (`select`, `pg_get_functiondef`) são permitidas.
- Toda guarda falha **fechada**: funções de autorização devolvem `true`/`false`, nunca NULL (`coalesce(..., false)`);
  em PL/pgSQL compare com `is not true`, nunca `not`. E-mail vazio ou NULL nunca casa com nada.
- Comparação de e-mail sempre `lower(trim())` nos dois lados (banco e app).
- Nenhum `export type` em arquivo `'use server'` (armadilha 1 de `.claude/rules/obras.md`; o teste de `4071df1` varre).
- Telas dentro de `/obras/obras/**` usam os tokens `--obra-*` (`app/obras/obras/obras.css`); texto laranja é
  `--obra-orange-texto`.
- Textos fixos (usar exatamente; cada arquivo declara a sua constante local com o texto, como já é o padrão do módulo):
  - `SO_RESPONSAVEL_CRONOGRAMA` = `Só o engenheiro, o coordenador, o controle operacional da obra ou um administrador altera o cronograma`
  - `SO_VALIDADOR_DIARIO` = `Só o engenheiro da obra ou um administrador valida o diário`
  - `SO_VALIDADOR_RELATORIO` = `Só o engenheiro da obra ou um administrador valida o relatório`
  - `SO_RESPONSAVEL_ENVIA` = `Só o engenheiro, o coordenador, o controle operacional da obra ou um administrador envia`
  - `SO_RESPONSAVEL_RESPONDE` = `Só o engenheiro, o coordenador, o controle operacional da obra ou um administrador responde ao cliente`
- `npm test` na raiz: 7 suítes de `manfac-site/` falham por resolução de módulo e não são do hub. O número que importa
  são as demais (295 em 30/11/2026, mais 1 pulada) — nenhuma pode passar a falhar.

## Review Focus

1. **E-mail com maiúsculas ou espaços** em qualquer das três colunas (`'  Matheus.Oliveira@Manfac.com.br '`) casa com a
   sessão — no banco e no app. Testes: Task 1 (fixture com espaços/maiúsculas) e Task 2.
2. **Mesma pessoa em dois papéis** (ex.: engenheiro e controle operacional com o mesmo e-mail) vale como engenheiro
   (`validador = true`). Teste: Task 2.
3. **Tela velha:** o controle operacional clica "Enviar" num diário/relatório que voltou a ser lido como rascunho
   (ou nunca foi validado) — o servidor recusa com `SO_VALIDADOR_*` e nada é enviado nem gravado. Testes: Tasks 5 e 6.
4. **Responsável que perdeu o acesso ao Obras** (`hub_system_access` desligado) e continua na coluna: as actions recusam
   (não-admin sem `hasSystemAccess(..., 'obras')`). Testes: Tasks 4 e 5.
5. **Responsável removido pelo admin com a tela aberta:** a action relê a obra a cada chamada e recusa. Teste: Task 4.

---

### Task 1: SQL — coluna, função nova, travas e testes de banco

**Files:**
- Create: `docs/obras/2026-12-02-responsaveis-funcoes-antes.sql` (retrato das funções atuais = roteiro de volta)
- Create: `sdd-sql-obras-responsaveis.sql` (raiz)
- Create: `docs/obras/2026-12-02-verificacao-obras-responsaveis.sql` (teste de comportamento, termina em rollback)

**Interfaces:**
- Produces: coluna `public.obras_obra.controle_operacional_email text null`; função
  `public.obras_responsavel_ou_admin(p_obra uuid) returns boolean`. As Tasks 2–7 leem a coluna; nenhuma chama a função.

- [ ] **Step 1: Retrato das funções vivas.** Por consulta só de leitura em produção, grave em
  `docs/obras/2026-12-02-responsaveis-funcoes-antes.sql` o `pg_get_functiondef` de: `obras_obra_parametros_guarda`,
  `obras_versao_guarda`, `obras_atividade_guarda`, `obras_atividade_exec_guarda`, `obras_atividade_status_hist_guarda`,
  `obras_rdo_estado`, `obras_semanal_estado`, `obras_relatorio_estado`, `obras_envio_guarda`. Cabeçalho: "estado em
  02/12/2026, antes de sdd-sql-obras-responsaveis.sql; rodar este arquivo desfaz as travas (a coluna fica)".
  **As migrations novas partem destes corpos**, não dos arquivos antigos do repositório (várias foram redefinidas depois).

- [ ] **Step 2: Escrever `sdd-sql-obras-responsaveis.sql`** no padrão de `.claude/rules/sql.md` (`begin;`…`commit;`,
  seção 0, verificação pós-commit). Conteúdo, nesta ordem:
  - **Seção 0** aborta se faltar: coluna `obras_obra.coordenador_email`; `to_regprocedure` de `obras_is_admin()`,
    `obras_engenheiro_ou_admin(uuid)`, `obras_pode_fasear(uuid)`; os triggers `obras_versao_guarda`,
    `obras_atividade_guarda`, `obras_atividade_exec_guarda`, `obras_atividade_status_hist_guarda`, `obras_rdo_estado`,
    `obras_semanal_estado`, `obras_relatorio_estado`, `obras_envio_guarda`, `obras_obra_parametros_guarda`.
  - `alter table public.obras_obra add column if not exists controle_operacional_email text;`
  - A função nova, exatamente:
    ```sql
    create or replace function public.obras_responsavel_ou_admin(p_obra uuid)
    returns boolean language sql stable security definer
    set search_path = pg_catalog, public
    as $$
      select coalesce(public.obras_engenheiro_ou_admin(p_obra), false)
          or coalesce((select nullif(lower(trim(o.coordenador_email)), '') from public.obras_obra o where o.id = p_obra)
                      = nullif(lower(trim(auth.jwt() ->> 'email')), ''), false)
          or coalesce((select nullif(lower(trim(o.controle_operacional_email)), '') from public.obras_obra o where o.id = p_obra)
                      = nullif(lower(trim(auth.jwt() ->> 'email')), ''), false);
    $$;
    revoke execute on function public.obras_responsavel_ou_admin(uuid) from public, anon, authenticated;
    ```
  - `obras_obra_parametros_guarda`: o corpo vivo + `new.controle_operacional_email is not null` no ramo INSERT e
    `new.controle_operacional_email is distinct from old.controle_operacional_email` no ramo UPDATE; mensagens citam
    "controle operacional".
  - `obras_versao_guarda`, `obras_atividade_guarda`, `obras_atividade_exec_guarda`, `obras_atividade_status_hist_guarda`:
    corpo vivo com `obras_engenheiro_ou_admin` → `obras_responsavel_ou_admin` (mantendo `is not true`); mensagens com
    "só o engenheiro, o coordenador, o controle operacional da obra ou administrador …".
  - `obras_rdo_estado`: o bloco "toda mudança de estado" vira: se `old.estado = 'rascunho' and new.estado = 'validado'`
    → exige `obras_is_admin()` ou e-mail = `engenheiro_email` (regra de hoje); se `old.estado = 'validado' and
    new.estado = 'enviado'` → exige `public.obras_responsavel_ou_admin(new.obra_id) is true`. Resto do corpo idêntico.
  - `obras_semanal_estado` e `obras_relatorio_estado`: as três checagens `obras_engenheiro_ou_admin` (DELETE e escrita)
    → `obras_responsavel_ou_admin`; **acrescentar**, antes do bloco `old.estado = 'rascunho'`: com `v_email is not null`
    e `old.estado = 'rascunho' and new.estado = 'validado'`, exigir `public.obras_engenheiro_ou_admin(new.obra_id) is
    true`, senão `raise exception 'OBRAS_SEMANAL: só o engenheiro da obra ou administrador valida o relatório semanal'`
    (e `OBRAS_RELATORIO: … valida o relatório`) com `errcode = '42501'`.
  - `obras_envio_guarda` (sem JWT continua passando), na ordem:
    1. `tipo = 'faseamento'` → `obras_pode_fasear` (como hoje);
    2. `obras_engenheiro_ou_admin(new.obra_id) is true` → passa (qualquer tipo, como hoje);
    3. `obras_responsavel_ou_admin(new.obra_id) is not true` → recusa (`OBRAS_ENVIO: só os responsáveis da obra ou administrador registram envio`, 42501);
    4. responsável não validador: `ata`/`imediata` passam; `diario` exige `rdo_id` com `obras_rdo.estado in
       ('validado','enviado')`; `semanal` exige `semanal_id` com `obras_semanal.estado in ('validado','enviado')`;
       `mensal`/`fase`/`entrega` exigem `relatorio_id` com `obras_relatorio.estado in ('validado','enviado')`; qualquer
       outro caso (tipo nulo, documento ausente ou em rascunho) → recusa
       (`OBRAS_ENVIO: só documento validado pelo engenheiro pode ser enviado pelos demais responsáveis`, 42501).
  - **Verificação pós-commit** (uma linha `OK`/`*** FALHOU ***` cada): coluna existe; função nova existe e é
    `security definer`; sem `EXECUTE` para `anon` e `authenticated`; `obras_responsavel_ou_admin` sem JWT devolve
    `false` (não NULL) para uma obra qualquer; `pg_get_functiondef` contém `obras_responsavel_ou_admin` nas 4 guardas
    do cronograma, em `obras_rdo_estado`, `obras_semanal_estado`, `obras_relatorio_estado` e `obras_envio_guarda`;
    `obras_semanal_estado` e `obras_relatorio_estado` ainda contêm `obras_engenheiro_ou_admin` (a validação);
    `obras_obra_parametros_guarda` contém `controle_operacional_email`.

- [ ] **Step 3: Escrever o teste de comportamento** `docs/obras/2026-12-02-verificacao-obras-responsaveis.sql`,
  copiando o esqueleto de `docs/obras/2026-11-01-verificacao-obras-leva6b.sql` (blocos `NAO_FALHOU`/`ok:`,
  `pg_temp.como(role, email)`, final `RESUMO: N/N OK`, tudo desfeito). Fixture: obra `TESTE-VERIF-RESP-A` (OBRA;
  engenheiro `eng.teste@teste.invalid`; coordenador `'  Coord.Teste@Teste.INVALID '`; controle operacional
  `cop.teste@teste.invalid`; versão 1 rascunho com uma atividade); obra `TESTE-VERIF-RESP-B` (OBRA, os três nulos);
  `hub_system_access` slug `obras` para eng/coord/cop/`outro.obras@teste.invalid`. Casos (cada um uma linha):
  1. cop e coord inserem/alteram versão, atividade, execução e histórico de status na obra A;
  2. outro.obras é recusado nas quatro tabelas; ninguém (exceto admin) escreve na obra B;
  3. cop **não** leva RDO de `rascunho` a `validado`; eng leva;
  4. cop leva RDO `validado` → `enviado`; outro.obras não leva;
  5. cop cria e edita semanal em rascunho; cop **não** valida o semanal; eng valida; cop marca `validado → enviado`;
  6. idem 5 para `obras_relatorio` (tipo `mensal`);
  7. cop insere `obras_envio` `diario` com RDO validado; **não** insere com RDO em rascunho; **não** insere `semanal` de
     semanal em rascunho; insere `ata` e `imediata`; **não** insere `faseamento`; coord insere `faseamento`
     (depende de revisão emitida: se a fixture ficar cara, troque por checar a mensagem de recusa do cop);
  8. cop não altera `controle_operacional_email`, `coordenador_email` nem `engenheiro_email`; admin altera;
  9. sessão com e-mail vazio (`{"email":""}`) é recusada em todas as escritas acima;
  10. eng continua fazendo tudo o que fazia (cronograma, validar, enviar qualquer tipo).

- [ ] **Step 4: Revisão estática.** Confira que cada `create or replace` parte do retrato do Step 1 e que só as linhas
  descritas mudaram (`diff` entre o retrato e cada função nova). Não rode nada em produção.

- [ ] **Step 5: Commit**

```bash
git add sdd-sql-obras-responsaveis.sql docs/obras/2026-12-02-responsaveis-funcoes-antes.sql docs/obras/2026-12-02-verificacao-obras-responsaveis.sql
git commit -m "feat(obras): SQL dos responsáveis da obra (coluna, obras_responsavel_ou_admin, travas) e teste de banco"
```

---

### Task 2: Helper `papelNaObra` e tipo da obra

**Files:**
- Create: `app/obras/obras/_lib/responsaveis.ts`
- Modify: `app/obras/_lib/tipos.ts:315` (tipo `ObraRow`)
- Test: `app/obras/obras/_lib/__tests__/responsaveis.test.ts`

**Interfaces:**
- Produces:
  - `export type PapelNaObra = { engenheiro: boolean; coordenador: boolean; controleOperacional: boolean; responsavel: boolean; validador: boolean }`
  - `export type ObraComResponsaveis = { engenheiro_email?: string | null; coordenador_email?: string | null; controle_operacional_email?: string | null }`
  - `export function papelNaObra(obra: ObraComResponsaveis, email: string | null | undefined, admin: boolean): PapelNaObra`
  - `export const COLUNAS_RESPONSAVEIS = 'engenheiro_email, coordenador_email, controle_operacional_email'` (para os `select`)
  - `ObraRow` ganha `coordenador_email?: string | null` e `controle_operacional_email?: string | null` (opcionais).

- [ ] **Step 1: Testes que falham** (`responsaveis.test.ts`):
  - `cada papel casa só com o próprio e-mail`: obra com os três e-mails distintos; para cada e-mail, só a flag dele é
    `true`; `responsavel` true nos três; `validador` true só para o engenheiro.
  - `admin é responsável e validador sem estar em nenhum papel`: `papelNaObra({}, 'x@y', true)` →
    `responsavel: true, validador: true`, as três flags de papel `false`.
  - `maiúsculas e espaços`: coluna `'  Matheus.Oliveira@Manfac.com.br '`, sessão `'matheus.oliveira@manfac.com.br'` →
    `controleOperacional: true`.
  - `mesma pessoa em dois papéis vale como engenheiro`: engenheiro e controle operacional iguais → `validador: true`.
  - `vazio nunca casa`: colunas `null`, `''`, `'   '` com sessão `''`, `null` e `undefined` → tudo `false` (admin false).
  - `sem papel e sem admin`: tudo `false`.
- [ ] **Step 2:** `npx jest app/obras/obras/_lib/__tests__/responsaveis.test.ts` → FAIL (módulo não existe).
- [ ] **Step 3:** implementar `responsaveis.ts` (módulo comum, sem `'use server'`) e os dois campos em `ObraRow`.
- [ ] **Step 4:** mesmo comando → PASS; `npx tsc --noEmit` sem erro novo.
- [ ] **Step 5: Commit** `feat(obras): papelNaObra (engenheiro, coordenador, controle operacional)`

---

### Task 3: Configurações e Dados da obra — bloco "Responsáveis da obra"

**Files:**
- Create: `app/obras/obras/[id]/configuracoes/_responsaveis.tsx`, `app/obras/obras/[id]/dados/_responsaveis.tsx`
- Modify: `configuracoes/_actions.ts` (nova action; `salvarConfigObraAction` deixa de gravar `engenheiro_email`),
  `configuracoes/_tipos.ts` (`Responsaveis`; `ConfigObra` perde `engenheiroEmail`), `configuracoes/_config.tsx`
  (sai o campo Engenheiro), `configuracoes/page.tsx` (lê as três colunas; bloco no topo da coluna direita),
  `dados/page.tsx` (lê as três colunas; troca `Coordenador` pelo bloco de leitura), `dados/_actions.ts`
  (remove `salvarCoordenadorAction`)
- Delete: `app/obras/obras/[id]/dados/_coordenador.tsx`
- Test: `configuracoes/__tests__/actions.test.ts`, `dados/__tests__/actions.test.ts`, `dados/__tests__/page.test.tsx`

**Interfaces:**
- Consumes: `COLUNAS_RESPONSAVEIS` (Task 2).
- Produces: `export type Responsaveis = { engenheiroEmail: string | null; coordenadorEmail: string | null; controleOperacionalEmail: string | null }`
  em `_tipos.ts`; `export async function salvarResponsaveisAction(obraId: string, r: Responsaveis): Promise<{ ok: true } | { ok: false; erro: string }>`;
  `ResponsaveisForm({ obraId, inicial }: { obraId: string; inicial: Responsaveis })`;
  `ResponsaveisLeitura({ engenheiro, coordenador, controleOperacional }: { engenheiro: string | null; coordenador: string | null; controleOperacional: string | null })`.

- [ ] **Step 1: Testes que falham** em `configuracoes/__tests__/actions.test.ts` (mesmo dublê de banco do arquivo):
  - `salvarResponsaveisAction: não admin é recusado` → `{ ok: false, erro: 'Só administrador altera os responsáveis da obra' }`, nada gravado.
  - `grava os três normalizados`: entradas `'  A@B.COM '`, `''`, `'c@d.com'` → update com
    `{ engenheiro_email: 'a@b.com', coordenador_email: null, controle_operacional_email: 'c@d.com' }` na obra `modalidade = 'obra'`.
  - `e-mail inválido`: `'nao-e-email'` no controle operacional → `erro: 'E-mail do controle operacional inválido'`.
  - `sem acesso ao Obras`: coordenador sem `hasSystemAccess` e não admin → `erro: 'O coordenador precisa ter acesso ao Gestão de Obras'`
    (idem `'O engenheiro …'`, `'O controle operacional …'`).
  - `obra que não é OBRA` → `erro: 'Obra não encontrada'`.
  - `salvarConfigObraAction não grava mais engenheiro_email` (o payload do update não tem a chave).
  - Em `dados/__tests__`: remover os testes de `salvarCoordenadorAction`; `page.test.tsx` passa a esperar os três
    rótulos "Engenheiro", "Coordenador", "Controle operacional" e "não definido" para coluna vazia.
- [ ] **Step 2:** `npx jest "app/obras/obras/\[id\]/configuracoes" "app/obras/obras/\[id\]/dados"` → FAIL.
- [ ] **Step 3:** implementar. Regras: só admin (`isAdmin`, falha fechada); regex `EMAIL` já existente no arquivo;
  acesso = `hasSystemAccess(supabase, e, 'obras') || isAdmin(supabase, e)`; um `update` só com as três colunas,
  `.eq('id', obraId).eq('modalidade', 'obra').select('id')`, e zero linhas = `'Obra não encontrada'`; erro
  `OBRAS_PARAMETROS` do banco vira `'Só administrador altera os responsáveis da obra'`. `revalidatePath` do layout da
  obra. UI como a tela 1 do mockup (título, selo "Novo" fica de fora, linha de ajuda de cada papel, botão
  "Salvar responsáveis" desabilitado sem mudança, "Responsáveis salvos." após salvar). A linha de ajuda:
  Engenheiro "Cronograma; valida o diário e os relatórios; envia."; Coordenador "Cronograma; envia relatórios, ata e
  comunicação; faseamento."; Controle operacional "Cronograma; envia relatórios, ata e comunicação.".
- [ ] **Step 4:** mesmo comando → PASS; `npx tsc --noEmit` sem erro novo.
- [ ] **Step 5: Commit** `feat(obras): bloco Responsáveis da obra em Configurações e leitura em Dados da obra`

---

### Task 4: Cronograma liberado aos responsáveis

**Files:**
- Modify: `app/obras/obras/[id]/cronograma/_actions.ts:52-73` (`autorizar`, `SEM_PERMISSAO`), `cronograma/page.tsx:41-51`
- Test: `cronograma/__tests__/actions.test.ts`

**Interfaces:**
- Consumes: `papelNaObra`, `COLUNAS_RESPONSAVEIS` (Task 2).

- [ ] **Step 1: Testes que falham** em `actions.test.ts` (usar uma action simples do arquivo, ex. a de criar rascunho):
  - `controle operacional com acesso altera o cronograma` (obra com `controle_operacional_email` = sessão) → `ok: true`.
  - `coordenador com acesso altera o cronograma` → `ok: true`.
  - `responsável sem acesso ao Obras é recusado` (`hasSystemAccess` false) → `erro: SO_RESPONSAVEL_CRONOGRAMA`.
  - `usuário sem papel é recusado` → `erro: SO_RESPONSAVEL_CRONOGRAMA`.
  - `responsável removido entre a leitura da tela e o clique`: a obra no dublê já não tem o e-mail → recusado.
- [ ] **Step 2:** `npx jest "app/obras/obras/\[id\]/cronograma/__tests__/actions.test.ts"` → FAIL.
- [ ] **Step 3:** `autorizar` lê `id, modalidade, ${COLUNAS_RESPONSAVEIS}, atividade_trava, data_base, peso_avanco`;
  admin passa; não-admin precisa de `papelNaObra(...).responsavel` **e** `hasSystemAccess(..., 'obras')`.
  `SEM_PERMISSAO` = `SO_RESPONSAVEL_CRONOGRAMA`. Página: `podeEditar = papelNaObra(obra, email, admin).responsavel`
  (o `select` da página inclui as três colunas). Atualize o comentário de topo do arquivo.
- [ ] **Step 4:** mesmo comando → PASS (as suítes vizinhas de `cronograma/__tests__` também).
- [ ] **Step 5: Commit** `feat(obras): coordenador e controle operacional editam o cronograma`

---

### Task 5: Diário — "Validar" separado de "Enviar"

**Files:**
- Modify: `app/obras/obras/[id]/diario/_actions.ts` (extrai a validação; nova `validarDiarioAction`; guarda de
  `validarEEnviarAction`), `diario/_validar.tsx`, `diario/page.tsx:190-215`
- Test: `diario/__tests__/actions.test.ts`, `diario/__tests__/validar.test.ts`

**Interfaces:**
- Consumes: `papelNaObra` (Task 2). `lerObraGrande` já traz `obra` por `select('*')`.
- Produces: `export async function validarDiarioAction(obraId: string, data: string): Promise<Resultado>`; props novas
  de `ValidarDiario`: `podeValidar: boolean`, `podeEnviar: boolean`, `engenheiroEmail: string | null`.

- [ ] **Step 1: Testes que falham**
  - `actions.test.ts`:
    - `validarDiarioAction valida sem enviar`: RDO em rascunho, sessão = engenheiro → RDO `validado`, avanço aplicado
      em `obras_atividade_exec`, **nenhum** e-mail (mock de envio não chamado) e nenhum `obras_envio`.
    - `validarDiarioAction recusa o controle operacional` → `erro: SO_VALIDADOR_DIARIO`, RDO segue rascunho.
    - `validarEEnviarAction: controle operacional com RDO validado envia` → e-mails enviados e `obras_envio` gravado.
    - `validarEEnviarAction: controle operacional com RDO em rascunho é recusado` → `erro: SO_VALIDADOR_DIARIO`, nada
      aplicado, nada enviado (Review Focus 3).
    - `validarEEnviarAction: usuário sem papel` → `erro: SO_RESPONSAVEL_ENVIA`.
    - `validarEEnviarAction: responsável sem acesso ao Obras` → recusado (Review Focus 4).
    - Os testes atuais do engenheiro (validar e enviar num clique) continuam passando.
  - `validar.test.ts` (componente):
    - validador + rascunho → botões "Validar" e "Validar e enviar";
    - não validador + rascunho → sem botão de validar, texto `Aguardando a validação do engenheiro (eng@x)`; sem
      engenheiro cadastrado → `Aguardando a validação de um administrador (a obra não tem engenheiro).`;
    - qualquer `podeEnviar` + validado → botão "Enviar"; enviado com pendentes → "Enviar de novo" (como hoje).
- [ ] **Step 2:** `npx jest "app/obras/obras/\[id\]/diario"` → FAIL.
- [ ] **Step 3:** implementar. Extraia de `validarEEnviarAction` o trecho "rascunho → aplica avanço → valida" para uma
  função interna não exportada (`aplicarEValidar`), usada pelas duas actions. Guarda de `validarEEnviarAction`:
  ler a obra e o RDO **antes** de decidir; `!papel.responsavel` → `SO_RESPONSAVEL_ENVIA`; RDO `rascunho` e
  `!papel.validador` → `SO_VALIDADOR_DIARIO`. "Validar" no componente grava antes (`salvarAntes`), como já faz
  "Validar e enviar". Página: `papel = papelNaObra(obra, email, admin)`; o bloco aparece com `papel.responsavel`;
  `pendentes` e prévia calculados para `papel.responsavel`.
- [ ] **Step 4:** mesmo comando → PASS.
- [ ] **Step 5: Commit** `feat(obras): diário com Validar separado; demais responsáveis enviam o validado`

---

### Task 6: Semanal e relatórios de período — rascunho e envio pelos responsáveis, validação do engenheiro

**Files:**
- Modify: `app/obras/obras/_lib/autorizar-relatorio.ts`; `comunicacao/semanal/_actions.ts`, `_form.tsx`, `page.tsx`;
  `comunicacao/relatorio/[tipo]/[referencia]/_actions.ts`, `_form.tsx`, `page.tsx`
- Test: `comunicacao/semanal/__tests__/actions.test.ts`, `form.test.tsx`; `comunicacao/relatorio/[tipo]/[referencia]/__tests__/actions.test.ts`, `form.test.tsx`

**Interfaces:**
- Consumes: `papelNaObra`, `COLUNAS_RESPONSAVEIS` (Task 2).
- Produces:
  - `autorizarEngenheiroDaObra` é renomeada para
    `autorizarResponsavelDaObra(obraId: string, p: { soResponsavel: string; erroBanco: (acao: string, e: { message: string; code?: string }) => Erro }): Promise<{ supabase: SupabaseClient; obraId: string; validador: boolean } | Erro>`
  - `export async function validarSemanalAction(obraId: string, segunda: string): Promise<Resultado>`
  - `export async function validarRelatorioAction(obraId: string, tipo: string, referencia: string): Promise<Resultado>`
  - Formulários: a prop `podeEnviar` vira `podeEditar: boolean` (responsável) + `podeValidar: boolean` (validador).

- [ ] **Step 1: Testes que falham** (nos dois `actions.test.ts`, mesmos casos para semanal e relatório):
  - `controle operacional salva o rascunho` → `ok: true`.
  - `controle operacional não valida` (`validar…Action`) → `erro: SO_VALIDADOR_RELATORIO`, estado segue rascunho.
  - `validar…Action do engenheiro congela sem enviar` → estado `validado`, `conteudo` gravado, nenhum e-mail.
  - `validarEEnviar…: controle operacional com rascunho é recusado` → `SO_VALIDADOR_RELATORIO`, nada enviado (Review Focus 3).
  - `validarEEnviar…: controle operacional com validado envia` → e-mail e `obras_envio`.
  - `usuário sem papel` → `erro: SO_RESPONSAVEL_ENVIA`.
  - `form.test.tsx`: `podeEditar` sem `podeValidar` em rascunho mostra "Salvar rascunho" e "Sugerir com IA", sem
    "Validar"; com `podeValidar` mostra "Validar" e "Validar e enviar"; validado + `podeEditar` mostra "Enviar".
- [ ] **Step 2:** `npx jest "app/obras/obras/\[id\]/comunicacao/semanal" "app/obras/obras/\[id\]/comunicacao/relatorio"` → FAIL.
- [ ] **Step 3:** implementar. O trecho "rascunho → congela → `validado`" de cada `validarEEnviar…Action` vira função
  interna compartilhada com a `validar…Action` do mesmo arquivo. `validarEEnviar…Action` com rascunho e
  `!validador` → `SO_VALIDADOR_RELATORIO`. `ia` na página continua `podeEditar && iaDisponivel()`. Atualize os
  comentários de topo.
- [ ] **Step 4:** mesmo comando → PASS.
- [ ] **Step 5: Commit** `feat(obras): semanal e relatórios — responsáveis preparam e enviam, engenheiro valida`

---

### Task 7: Comunicação — ata, comunicação imediata e resposta ao cliente

**Files:**
- Modify: `app/obras/obras/[id]/comunicacao/_actions.ts` (guarda de `enviarAtaAction` e `enviarImediataAction`),
  `comunicacao/_mensagens.ts` (guarda de `responderMensagemAction`), `comunicacao/page.tsx:54-55, 245-275`
- Test: `comunicacao/__tests__/actions.test.ts`; teste de `responderMensagemAction` (crie
  `comunicacao/__tests__/mensagens.test.ts` se não houver)

**Interfaces:**
- Consumes: `papelNaObra`, `COLUNAS_RESPONSAVEIS` (Task 2).

- [ ] **Step 1: Testes que falham**
  - `enviarAtaAction` e `enviarImediataAction`: coordenador e controle operacional → `ok: true`; usuário sem papel →
    `erro: SO_RESPONSAVEL_ENVIA`.
  - `responderMensagemAction`: controle operacional → insere em `obras_mensagem` com `autor_email` da sessão; sem
    papel → `erro: SO_RESPONSAVEL_RESPONDE`, nada inserido.
- [ ] **Step 2:** `npx jest "app/obras/obras/\[id\]/comunicacao/__tests__"` → FAIL.
- [ ] **Step 3:** implementar. As guardas leem `COLUNAS_RESPONSAVEIS` e usam `papel.responsavel` (admin continua
  passando). Página: `papel = papelNaObra(obra, email, admin)`; `podeEnviar = papel.responsavel` para a linha do tempo,
  "Responder ao cliente" e "Comunicação imediata"; **"Documentos da obra" passa a `papel.validador`** (o banco,
  `obras_docs_pode_escrever`, só aceita engenheiro ou admin). Atualize o comentário de topo dos dois arquivos.
- [ ] **Step 4:** mesmo comando → PASS; depois `npm test` inteiro: só as 7 suítes de `manfac-site/` falham;
  `npx tsc --noEmit` e `npm run lint` sem erro novo.
- [ ] **Step 5: Commit** `feat(obras): responsáveis enviam ata, comunicação imediata e respondem ao cliente`

---

### Task 8: Aplicar em produção, registrar e preparar o deploy (só com o ok do Jose)

**Files:**
- Modify: `.claude/rules/obras.md` (seção nova "Responsáveis da obra"), `.claude/rules/sql.md` (estado das migrations)

- [ ] **Step 1: Pedir o ok do Jose no chat** para aplicar `sdd-sql-obras-responsaveis.sql` em `iyytcavcgukfjnjjrerx`.
  Sem o ok, parar aqui.
- [ ] **Step 2: Aplicar** o arquivo inteiro (confirmar o ref antes). Esperado: a verificação pós-commit toda `OK`.
  Qualquer `*** FALHOU ***`: rodar `docs/obras/2026-12-02-responsaveis-funcoes-antes.sql` e parar.
- [ ] **Step 3: Teste de comportamento:** rodar `docs/obras/2026-12-02-verificacao-obras-responsaveis.sql` inteiro.
  Esperado: `RESUMO: N/N OK`. Qualquer falha: retrato de volta e parar.
- [ ] **Step 4: Registrar.** Em `.claude/rules/obras.md`, seção curta: os três papéis, a função
  `obras_responsavel_ou_admin`, quem valida × quem envia, o e-mail do diário montado na hora do envio (decisão de
  02/12), documentos/faseamento fora; spec e plano. Em `.claude/rules/sql.md`, a linha do arquivo com a data de
  aplicação e o resultado da verificação.
- [ ] **Step 5: Commit, merge no master e push.**
  ```bash
  git add .claude/rules/obras.md .claude/rules/sql.md
  git commit -m "docs(obras): responsáveis da obra aplicados em produção (SQL + verificação)"
  ```
  Merge de `feat/obras-responsaveis` no `master` e `git push`. O deploy no EasyPanel é manual (não há webhook);
  depois do deploy, conferir o `Last-Modified` dos chunks. Avisar o Jose de que falta cadastrar o Matheus como
  controle operacional nas OBRAs, pela tela de Configurações.
