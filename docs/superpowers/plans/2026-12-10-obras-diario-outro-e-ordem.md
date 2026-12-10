# Diário: motivo do "Outro" e código do cronograma — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Escolher "Outro" numa atividade que não andou exige um motivo escrito, que sai no diário (cliente e interno), e a tela do diário mostra o código do cronograma no lugar do número interno.

**Architecture:** Coluna anulável `causa_texto` em `obras_rdo_avanco`; o tipo `AvancoRdo` ganha `causaTexto?`; a action de salvar valida e grava; as três leituras (`page.tsx`, `avancosDe` em `_actions.ts`, `_pdf/carregar-rdo.ts`) mapeiam; `montarConteudoDiario` monta "Outro — texto". A tela recebe `codigo` em `AtividadeDiario` (calculado em `montarDiario` com `codigosDeAtividades`).

**Tech Stack:** Next.js (App Router, Server Actions), Supabase, Jest + Testing Library (SWC, sem checagem de tipo nos testes).

**Spec:** `docs/superpowers/specs/2026-12-10-obras-diario-outro-e-ordem-design.md` (a ordem do e-mail/PDF já foi feita em `4f9f1f6d`).

## Global Constraints

- Texto exato da tela: rótulo `Qual foi o motivo? (obrigatório)`, aviso `Este texto vai no diário do cliente.`, erro `Atividade <código>: escreva o motivo do "Outro"`.
- Linha do diário: `<descrição> (<de>%) — causa: Outro — <texto>` (sem texto, diário antigo: `causa: Outro`, como hoje).
- Limite de 300 caracteres, `trim()` no servidor; texto só é guardado com causa `outro` em atividade que não andou (`!concluida && para <= de`); fora disso grava `null`.
- O texto vai no diário do cliente **e** no interno.
- SQL antes do app: a action passa a gravar `causa_texto` sempre (texto ou `null`).
- Nunca `export type` em arquivo `'use server'` (tipos ficam em `_tipos.ts`).

## Review Focus

1. Trocar a causa de "Outro" para outra e salvar: o texto antigo não pode ficar gravado nem sair no diário → teste na Task 1 (grava `null`).
2. Marcar "Concluída hoje" ou subir o % depois de escrever o motivo: não exige nem grava o texto → testes nas Tasks 1 e 3.
3. Texto só com espaços conta como vazio (tela e servidor) → testes nas Tasks 1 e 3.
4. HTML no texto digitado sai escapado no e-mail → teste na Task 2.
5. Diário antigo com "Outro" sem texto continua saindo `causa: Outro` → teste na Task 2.

---

### Task 1: Banco, tipo e gravação do motivo

**Files:**
- Create: `sdd-sql-obras-diario-outro.sql`
- Modify: `app/obras/obras/[id]/diario/_tipos.ts` (`AvancoRdo`)
- Modify: `app/obras/obras/[id]/diario/_actions.ts` (validação ~linhas 124-143, `upsert` ~linha 189, `avancosDe` ~linha 333)
- Modify: `app/obras/obras/[id]/diario/page.tsx:89-95` (mapeia `causa_texto`)
- Modify: `app/obras/obras/_pdf/carregar-rdo.ts:84-90` (mapeia `causa_texto`)
- Test: `app/obras/obras/[id]/diario/__tests__/actions.test.ts`

**Interfaces:**
- Produces: `AvancoRdo.causaTexto?: string | null`; coluna `obras_rdo_avanco.causa_texto text` (check `char_length(causa_texto) <= 300`); `RdoCompleto.avancos[].causaTexto?: string | null` (preenchido por `avancosDe` e `carregar-rdo`).

- [ ] **Step 1: SQL.** `sdd-sql-obras-diario-outro.sql`: cabeçalho com data, motivo e ordem (SQL antes do app), em transação: `alter table public.obras_rdo_avanco add column if not exists causa_texto text;` e a constraint nomeada `obras_rdo_avanco_causa_texto_tam check (causa_texto is null or char_length(causa_texto) <= 300)` (criada só se não existir). Bloco de verificação: a coluna existe com tipo `text` e a constraint existe.

- [ ] **Step 2: Testes que falham** em `describe('salvarRascunhoAction — gravação')`:
  - `'"Outro" sem motivo (vazio ou só espaços) → recusa sem gravar'`: avanço `{ numero: 7, de: 0, para: 0, causa: 'outro', causaTexto: '   ' }` → `{ ok: false, erro: 'Escreva o motivo do "Outro" nas atividades que não andaram' }`, `db.obras_rdo_avanco` vazio.
  - `'"Outro" com motivo grava o texto aparado, até 300 caracteres'`: `causaTexto: '  falta de tempo  '` → linha com `causa_texto: 'falta de tempo'`; com `'x'.repeat(400)` → `causa_texto` de 300.
  - `'motivo só fica com "Outro" em atividade que não andou'`: `causa: 'cliente', causaTexto: 'x'` → `causa_texto: null`; `numero: 6, de: 0.5, para: 0.7, causa: 'outro', causaTexto: 'x'` (andou) → `causa_texto: null` e salva.
  - Ajustar `'cria o rascunho e as linhas de avanço'`: a linha esperada ganha `causa_texto: null`.

- [ ] **Step 3: Rodar** `npx jest "diario/__tests__/actions"` → os testes novos FALHAM.

- [ ] **Step 4: Implementar.** No laço da action: `naoAndou = !concluida && para <= de`; `causaTexto = a.causa === 'outro' && naoAndou ? texto(a.causaTexto)?.slice(0, 300) ?? null : null` (reusar o `texto()` existente se ele já faz trim/vazio→null; senão, trim + vazio→null); se `a.causa === 'outro' && naoAndou && !causaTexto` → `falha('Escreva o motivo do "Outro" nas atividades que não andaram')`. O `upsert` mapeia explicitamente `{ rdo_id, numero, de, para, concluida, causa, causa_texto }` (não espalhar `...a`). `avancosDe`, `page.tsx` e `carregar-rdo.ts` acrescentam `causaTexto: (a.causa_texto as string | null) ?? null`.

- [ ] **Step 5: Rodar** `npx jest "diario/__tests__"` → PASS.

- [ ] **Step 6: Commit** `feat(obras): diário grava o motivo do "Outro" (causa_texto) e recusa "Outro" sem motivo`.

### Task 2: Motivo no diário (e-mail, PDF e prévia)

**Files:**
- Modify: `app/obras/obras/_lib/email-diario.ts` (`RdoCompleto.avancos`, bloco 5b `naoAvancou`)
- Test: `app/obras/obras/_lib/__tests__/email-diario.test.ts` (`describe('não avançou hoje (item 12)')`)

**Interfaces:**
- Consumes: `RdoCompleto.avancos[].causaTexto?: string | null` (Task 1).
- Produces: `NaoAvancouDiario.causa` = `'Outro — <texto>'` quando causa `outro` com texto; o PDF (`_pdf/rdo.tsx`) já usa `a.causa`, sem mudança.

- [ ] **Step 1: Testes que falham:**
  - `'"Outro" com motivo: cliente e interno mostram o texto'`: avanço `{ numero: 4, de: 0, para: 0, concluida: false, causa: 'outro', causaTexto: 'falta de tempo' }` → `texto` e `html` dos dois lados contêm `Atividade 4 (0%) — causa: Outro — falta de tempo`.
  - `'"Outro" sem motivo (diário antigo) continua "causa: Outro"'`: sem `causaTexto` → contém `Atividade 4 (0%) — causa: Outro` e não contém `Outro —`.
  - `'motivo com HTML sai escapado'`: `causaTexto: '<b>x</b>'` → `html` contém `&lt;b&gt;x&lt;/b&gt;` e não contém `<b>x</b>`.
- [ ] **Step 2: Rodar** `npx jest email-diario` → FALHAM.
- [ ] **Step 3: Implementar:** no 5b, `rotulo = a.causa === 'outro' && a.causaTexto?.trim() ? \`${c.rotulo} — ${a.causaTexto.trim()}\` : c.rotulo`; o resto (esconder causa da Manfac ao cliente) não muda. `RdoCompleto.avancos` ganha `causaTexto?: string | null`.
- [ ] **Step 4: Rodar** `npx jest email-diario` → PASS.
- [ ] **Step 5: Commit** `feat(obras): diário mostra o motivo do "Outro" ao cliente e no interno`.

### Task 3: Tela — código do cronograma e caixa do motivo

**Files:**
- Modify: `app/obras/obras/[id]/diario/_tipos.ts` (`AtividadeDiario.codigo: string`)
- Modify: `app/obras/obras/[id]/diario/_preenchimento.ts` (`linha()` preenche `codigo`)
- Modify: `app/obras/obras/[id]/diario/_passos.tsx` (`CartaoAtividade`, `IncluirAtividade`, `validar()`, chip "Concluída hoje")
- Test: `app/obras/obras/[id]/diario/__tests__/preenchimento.test.ts`, `.../passos.test.tsx` (fixtures ganham `codigo`)

**Interfaces:**
- Consumes: `AvancoRdo.causaTexto` (Task 1); `codigosDeAtividades(calc.atividades, feriados)` de `../../_lib/cronograma` (já importado em `_preenchimento.ts`).
- Produces: `AtividadeDiario.codigo` ("2.4"); fallback `String(numero)` se a atividade não tiver código.

- [ ] **Step 1: Testes que falham:**
  - `preenchimento.test.ts`: `'cada atividade traz o código do cronograma'` → `r.atividades[i].codigo` igual a `codigosDeAtividades(calc.atividades, feriados).get(numero)` (e o mesmo em `outras`).
  - `passos.test.tsx` (fixtures: atividade 6 → `codigo: '2.1'`, 11 → `'2.2'`, outras com códigos próprios):
    - `'cartão mostra o código do cronograma, não o número interno'`: texto `2.1 · Escoramento sob a treliça` presente; `6 · Escoramento` ausente.
    - `'"Outro" abre o motivo obrigatório com o aviso; sem texto não salva'`: clicar chip `Outro` da atividade 6 → aparece textbox `Qual foi o motivo? (obrigatório)` e o texto `Este texto vai no diário do cliente.`; clicar `Salvar rascunho` → `alert` com `Atividade 2.1: escreva o motivo do "Outro"` e `salvarRascunhoAction` não chamado; texto só com espaços também não salva.
    - `'com o motivo escrito, salva com causaTexto'`: digitar `falta de tempo` → `salvarRascunhoAction` chamado com avanço `{ numero: 6, causa: 'outro', causaTexto: 'falta de tempo' }`.
    - `'outra causa esconde a caixa'`: depois de `Outro`, clicar `Clima` → textbox some.
    - Ajustar a mensagem do teste existente de "percentual caiu", se houver, para o código.
- [ ] **Step 2: Rodar** `npx jest "diario/__tests__/(passos|preenchimento)"` → FALHAM.
- [ ] **Step 3: Implementar.** `_preenchimento.ts`: `const codigos = codigosDeAtividades(p.calc.atividades, p.feriados)` antes de `linha`, `codigo: codigos.get(a.numero) ?? String(a.numero)` (reaproveitar o `codigos` já calculado para a sugestão). `_passos.tsx`: cartão e lista de inclusão mostram `{a.codigo} · {a.descricao}` (manter `data-testid="atividade-${a.numero}"`); com `naoAndou && av.causa === 'outro'`, `<label>` + `<textarea maxLength={300}>` com os textos exatos, ligado a `causaTexto`; `validar()` acha a primeira atividade da `lista` (ordem da tela) com `!concluida && para <= de && causa === 'outro' && !causaTexto?.trim()` e devolve a mensagem com o código; a mensagem de "percentual caiu" também usa o código (`lista.find` pelo número).
- [ ] **Step 4: Rodar** `npx jest "obras/obras"` → PASS (todas as suítes do módulo).
- [ ] **Step 5: Commit** `feat(obras): diário mostra o código do cronograma e pede o motivo do "Outro"`.

### Task 4: Aplicar o SQL, registrar e revisar

- [ ] **Step 1:** `npx tsc --noEmit -p .` e `npm run lint` sem erro novo nos arquivos tocados.
- [ ] **Step 2:** Revisão por agente separado (quem executou não confere) sobre o diff do ramo contra `master`.
- [ ] **Step 3:** Aplicar `sdd-sql-obras-diario-outro.sql` em `iyytcavcgukfjnjjrerx` (conferir o ref antes) e rodar a verificação: coluna `causa_texto text` e constraint presentes.
- [ ] **Step 4:** Registrar em `.claude/rules/sql.md` (aplicado em 10/12/2026) e em `.claude/rules/obras.md` (seção do diário: código na tela, "Outro" com motivo, ordem do cronograma no e-mail/PDF). Commit `docs(obras): ...`.
- [ ] **Step 5:** Merge no `master` (o SQL já aplicado). Deploy fica com o José/João (manual no EasyPanel).
