---
paths:
  - "app/obras/**"
  - "app/api/obras/**"
  - "app/portal-obra/**"
  - "lib/portal-obra/**"
---

# Módulo Controle de Obras

Maior módulo do hub: 81 arquivos `.ts`/`.tsx`. Mapa completo em
`docs/onboarding-duda/inventario-hub-2026-09-20.md` (seção 2) — leia lá antes de
perguntar "onde fica X". Este arquivo só registra o que não está óbvio.

## Onde fica o quê

- **`_lib/tipos.ts`** (845 linhas) — tipos e regras centrais (`Etapa`, `Obra`,
  `derivar`, `faseDe`, `critico`, `estourou`, severidade). Arquivo mais importado
  do módulo; mexer aqui tem raio de alcance grande.
- **`_lib/importacao.ts`** (690 linhas) — parsing da planilha legada (dois formatos).
  Não é mais a fonte dos dados, mas o código continua vivo.
- **`_lib/ficha-campos.ts`** (368 linhas) — validação dos blocos editáveis da ficha.
- **`_lib/field/`** — cliente HTTP do Field Control. **Fronteira pública é só
  `index.ts`** (o próprio arquivo diz "IMPORTE DAQUI, não dos arquivos internos").
- **`obra/[id]/`** — a Ficha: `_ficha.tsx` (870 linhas, monta a tela), `_actions.ts`
  (741 linhas, Server Actions de salvar/liberar/mudar etapa), `_triagem.tsx`
  (647 linhas, modo de definição inicial, não é aba separada).
- **`sincronizar/`** — tela e lógica da sincronização com o Field: `_execucao.ts`
  (337 linhas, executa a varredura), `_sincronizacao.ts` (428 linhas, planeja o
  diff), `_criterio-de-entrada.ts` (o filtro do cliente).
- **`base/`, `diario/`, `tarefas/`** — telas do SPOT; a barra de dois níveis (SPOT | OBRAS) vive em
  `_ui/navegacao-obras.tsx`, item ativo por `posicaoDaRota` (`_ui/navegacao.ts`, por `usePathname`).
- **`importar/`** — importação manual de planilha; legado, mantido mas não é a fonte.
- Testes ficam ao lado do código (`__tests__/` em cada subpasta), **mais** um
  `app/obras/__tests__/` de nível de módulo para `_lib/` e componentes de topo
  (`tipos.test.ts` 811 linhas, `importacao.test.ts` 792, `ficha-editavel.test.ts` 758).

## Como o dado entra

A obra nasce no Field Control — **não existe cadastro manual em produção**
(`importar/` é legado). O caminho:

1. `app/api/obras/sincronizar/route.ts` — rota chamada pelo `pg_cron`, autenticada
   por `OBRAS_CRON_SECRET` (header `Bearer`, comparação em tempo constante). Chama
   `prepararExecucao`/`executarExecucaoPreparada` de `sincronizar/_execucao.ts`.
2. `sincronizar/_actions.ts` (`sincronizarComFieldAction`) é o mesmo caminho para o
   clique manual em "Puxar do Field" — mesma execução, origem diferente.
3. `sincronizar/_execucao.ts:185` lê `process.env.FIELD_API_KEY` **diretamente**
   (única leitura de `process.env` no módulo) e desce a chave por parâmetro
   (`criarClienteField({ chaveApi })`). **A partir daí `_lib/field/` não lê
   `process.env` de propósito** — mudar isso quebra o objetivo de a camada Field
   ser testável sem mock de ambiente.
4. `sincronizar/_criterio-de-entrada.ts` decide o que entra: última atividade em
   pendente, agendada ou em andamento (critério do cliente, `feedback-20`).
5. Cron, dois jobs (estado em 20/09/2026, ver armadilha abaixo):
   `obras-field-incremental` em `*/5 * * * *`; `obras-field-completa` em
   `2 6 * * *` — só ela detecta OS arquivada/sumida no Field, e roda ~18 min (medido em 30/11/2026, ~780 OS Spot; era ~3 min com 185). O botão "Puxar do Field" de `/obras/sincronizar` faz a mesma varredura completa, esperando com a tela aberta; a tela é só de admin, com atalho "Sincronizar com o Field" no topo da Base SPOT (só admin vê, desde 30/11/2026). O botão foi usado em produção pela primeira vez em 30/11.
6. A incremental faz três perguntas ao Field: OS com `updated_at>=` e com `created_at>=`
   (marca d'água) e, desde 30/11/2026, **atividades com `updated_at>=`** (no máximo 15 min
   atrás), relendo as OS Spot delas. Motivo: **o Field não muda o `updatedAt` da OS quando só
   a atividade muda**, e a situação do critério mora na atividade (OS 3318426 ficou fora do
   hub por isso). `_lib/field/cliente.ts`, `ordensComAtividadeAlterada`.

## Armadilhas — só as que já morderam

1. **`export type` num arquivo `use server` derruba a tela inteira**
   (`ReferenceError: <Tipo> is not defined`). `tsc` e os testes não pegam isso —
   em teste os tipos somem direito, só aparece em runtime real. Corrigido em
   `e26d7ce`; regressão coberta em `4071df1`, que varre os arquivos `use server`
   do hub. Se adicionar `export type` a `_actions.ts` de novo, confira manualmente.
   (`docs/cliente/2026-08-31-sistema-controle-de-obras/ESTADO.md:205`)

2. **Os dois jobs de cron podem colidir e um morre em silêncio.** Até 20/09 ambos
   disparavam às 06:05 UTC; quem perdia a trava `obras_sync_execucao_uma_rodando`
   recebia 409 `ja_estava_rodando` e **não gravava linha nenhuma** — nem em
   `obras_sync_execucao`, nem erro visível. `cron.job_run_details` mostrava
   `succeeded` mesmo assim, porque para o `pg_cron` a chamada HTTP foi feita. Isso
   deixou a varredura completa sem rodar de 17/09 a 19/09 (4 dias cego para OS
   arquivada). Corrigido movendo `obras-field-completa` para `2 6 * * *` — ao tocar
   em qualquer um dos dois cron schedules, mantenha uma folga de minutos entre eles.
   (`ESTADO.md`, seção 20/09, "A colisão do cron das 06:05 foi corrigida hoje")

3. **A coluna `origem` da execução não prova que o agendamento rodou.**
   `app/api/obras/sincronizar/route.ts:52` grava `origem: 'agendada'` para
   **qualquer** chamada que passe pelo segredo — inclusive testes manuais feitos
   por humano com `curl`. Para confirmar que o cron de fato disparou, use
   `tipo: 'incremental'` combinado com `cron.job_run_details`, nunca a coluna
   `origem` sozinha. (`ESTADO.md`, seção 16/09, "Armadilha ao verificar isto no futuro")

## Estado em 23/09/2026

No ar: build de **23/09 19:38 UTC** (master `2b7d2fa`) — ficha editável (no ar desde
20/09), marcos da esteira gravados, histórico de alterações ligado, e os ajustes de
23/09: etapa `aprovarOS` exibida como "Executado - pendente aprovação OS", data de
fechamento da OS informável/corrigível, equipe/prestador em texto livre. Faixa
"Novidade" (`hub_comunicados`) no ar, comunicado 01 publicado; e-mail pendente do
Resend. Os 4 e-mails com slug `obras` têm conta e já entraram. Deploy segue manual,
com o código de acesso ao EasyPanel com o cliente. Próximo: cancelamento de obra
(mockup aprovado 23/09; exige migration `sdd-sql-obras-cancelamento.sql`).

**No ar desde o deploy de 24/09 14:03 UTC (master `3f08943`):** cancelamento de
obra (merge `fed48eb`; migration `obras-cancelamento` já aplicada em 23/09) e as dívidas da ficha
(merge `29b526e`): troca de etapa atômica (etapa + marcos numa chamada só da RPC, com linha
"Esteira · Etapa" no Histórico), auto-avanço da Autorização carimba os marcos, liberação da
Triagem valida datas no servidor, e os três blocos detectam edição concorrente pela versão do
bloco (`versaoDoBloco`). Dívidas A1, A13, A16, B5, B7 fechadas; bordas novas em A31–A36.

## Relatório diário por e-mail (no ar desde 09/10/2026)

`app/api/obras/relatorio-diario/route.ts` — chamada pelo pg_cron `obras-relatorio-diario` às 08:01 BRT
com `OBRAS_CRON_SECRET`. Lê o painel (`app/obras/painel/_leitura.ts` + `montarPainel`) com service role,
gera PNG 2x com `next/og` (`_imagem.tsx`, **sem `overflow: hidden`** — o render passa de 5 min) e envia
pela Locaweb (`SMTP_*`, mesmas do Compras; `email-ssl.com.br:465`) um e-mail por destinatário: slug
`obras` com `has_access = true` + administradores, menos quem está em `OBRAS_RELATORIO_SEM_ENVIO` (desde 14/11/2026). Falha de leitura/imagem → ninguém recebe; falha de
envio → 1 nova tentativa após 60 s. Registro = `net._http_response` (some em ~6 h). Corpo
`{"previa":true}` devolve o PNG; `{"somentePara":"<e-mail da lista>"}` manda a uma pessoa só.
Docs: `docs/relatorio-email/`.

## OBRAS (modalidade obra) — desde 29/10/2026

`obras_obra.modalidade` ('spot' default | 'obra'). Cronograma, diário (RDO), impedimentos e e-mail ao cliente.

- **Código:** `app/obras/obras/` (lista, cronograma, diário, impedimentos, comunicação).
  `_lib/`: `calendario.ts` (dias úteis/feriados), `cronograma.ts` (plano, de/para, atraso), `leitura.ts`
  (leitura única das tabelas), `email-diario.ts` (monta o e-mail, lado cliente × interno), `enviar.ts`
  (envio por destinatário), `ultimo-diario.ts` (último envio ao cliente com destinatário).
- **Tabelas:** `obras_cronograma_versao`, `obras_atividade`, `obras_atividade_exec`, `obras_rdo` (+`_avanco`,
  `_foto`), `obras_impedimento`, `obras_destinatario`, `obras_envio`, `obras_feriado`. Colunas novas em
  `obras_obra`: `modalidade`, `data_base`, `engenheiro_email`, `atividade_trava`.
- **Regras que mordem (todas no banco, não só no app):**
  - Versão salva do cronograma é imutável; mudança = revisão v2, v3… (o rascunho é reaproveitado).
  - Diário: `rascunho → validado → enviado`, máquina de estados forçada por trigger.
  - Cronograma/execução/histórico de status: engenheiro, coordenador ou controle operacional da obra, ou admin
    (`obras_responsavel_ou_admin`, desde 03/12/2026); `obras_envio` segue as regras de "Responsáveis da obra" (fim
    deste arquivo); sem JWT (service role, cron) passa.
  - Parâmetros da obra só admin (`obras_obra_parametros_guarda`, erro `OBRAS_PARAMETROS`): `modalidade`, `data_base`,
    `engenheiro_email`, `coordenador_email`, `controle_operacional_email`, `atividade_trava`, `peso_avanco`, `obra_pai_id`.
  - Caminho de foto é canônico (`<obra>/rdo/<data>/<uuid>.jpg`, `<obra>/impedimento/<uuid>.jpg`) e a foto
    congela após a validação (storage write-once em `/rdo/`).
  - E-mail do cliente nunca mostra R$, peso nem item oculto; impedimento oculto vira "outros fatores".
  - Base SPOT, diário/tarefas, painel gerencial e e-mail das 08:01 filtram `modalidade='spot'`.
- **Atraso e diário (José, 08/12/2026; `docs/cliente/2026-12-08-macae3-diario-atraso.md`):**
  - Atividade com início fixo **no mesmo dia** em que a predecessora termina projeta no mesmo dia; com início fixo antes
    disso, a projeção espera a predecessora terminar.
  - Dias de atraso só são atribuídos por **impedimento registrado**, inclusive os da Manfac. O resto é `semCausa`: "sem causa
    registrada" no painel e no interno, "em apuração" ao cliente. A causa marcada no diário não soma dias.
  - Validar diário com causa "Cliente / loja" em atividade que não andou exige impedimento do cliente vigente no dia.
  - "Dia N" conta do primeiro diário **com execução** (`lerDiaDaObra`), não da data-base.
  - **Dia com diário validado está encerrado:** `lerObraGrande` projeta o que não foi feito a partir do próximo dia útil (painel,
    e-mail, PDF e portal). Sem diário validado, o próprio dia ainda conta. Prévia de rascunho: 4º parâmetro, com o que foi marcado.
  - "Amanhã" do diário (`_lib/amanha.ts`) acompanha o que é marcado até alguém escrever nele: Continuar / Retomar o que não foi
    feito hoje / Já previstas / Passam para dd/mm. "Se o cliente liberar" só no que depende do cliente.
  - Peso do avanço **por duração**: atividades de 1 dia da mesma etapa no mesmo dia (início previsto) dividem o peso desse
    dia; as mais longas pesam a duração. Por valor não muda. Só em `calcularCronograma`, não recalcule em outro lugar.
  - E-mail do diário com só o avanço atrás (data de entrega igual à da base): "Avanço abaixo do previsto, entrega mantida",
    não "Atrasado". "Por responsabilidade do cliente" só sai com impedimento dele visível e vigente no dia **e** causa
    "Cliente / loja" em todas as atividades atrás do previsto.
  - Encerramento do impedimento = dia da liberação, que **já conta como trabalhado** (`diasParados` em `calendario.ts`): aberto 07 e
    encerrado 08 = 1 dia. O topo do painel da obra lista os abertos com o botão Encerrar e a data da liberação.
  - **Validar o diário exige resposta para cada impedimento aberto até o dia:** "Ainda permanece" (parâmetro `permanecem` das actions,
    não gravado) ou encerrar. O servidor recusa sem resposta; salvar rascunho e enviar o já validado não pedem.
  - Impedimento encerrado no dia do diário continua em "Onde está travado" daquele dia, com "encerrado em dd/mm/aaaa".
- **Diário: ordem e "Outro" (José, 10/12/2026; `docs/cliente/2026-12-10-macae3-diario-ordem-e-outros.md`):**
  - E-mail, PDF e prévia listam "O que a Manfac fez" e "Não avançou" na **ordem do cronograma** (`plano`), nunca pelo
    `numero` interno (atividade incluída depois tem número alto). Fora da versão vigente vai para o fim.
  - A tela do diário mostra o **código do cronograma** (`AtividadeDiario.codigo`, "2.4"), não o `numero`.
  - Causa "Outro" em atividade que não andou exige o motivo escrito (`obras_rdo_avanco.causa_texto`, até 300; tela e
    servidor). Sai como "causa: Outro — <texto>" **no diário do cliente e no interno**. Com outra causa, ou se a
    atividade andou/concluiu, grava `null`. Diários anteriores a 10/12 ficam sem texto.
- **SQL:** `sdd-sql-obras-modalidade-obra.sql` aplicado em 29/10/2026; `sdd-sql-obras-modalidade-obra-2.sql`
  (RPC com `modalidade`, guardas de engenheiro/admin, storage e caminhos canônicos) **aplicado em 29/10/2026**;
  Ver `.claude/rules/sql.md`.
- **Fora de escopo (ver `docs/DIVIDAS.md`):** clima, ronda/mapa (Fase 4), semanal/PPC/curva S/Gantt (Fase 2),
  página do cliente (Fase 3).

### Leva 1 do cronograma (branch `feat/obras-leva1`, 30/10/2026)

Spec: `docs/superpowers/specs/2026-10-30-obras-leva1-cronograma-design.md`.

- **Onde fica:** shell da obra (sidebar azul, menu inferior no celular) em `obras/_ui/shell.tsx`;
  painel em `obras/_ui/painel.tsx` (+ `kpi`, `curva-s`, `barras-periodo`, `evolucao-etapas`, `avanco-fisico`);
  cronograma em `obras/[id]/cronograma/` (`_tela` monta barra + `_arvore` + `_gantt`; `_atualizar-status` é a
  gaveta; `_dados.ts` monta o que a tela recebe); motor em `obras/_lib/cronograma.ts`, curvas em `_lib/curvas.ts`;
  leitura única em `_lib/leitura.ts` (`lerObraGrande` com banco, `montarObraGrande` puro).
- **Tema claro só dentro de `/obras/obras/**`:** `obras/layout.tsx` põe `.obra-tema` (tokens `--obra-*` em
  `obras/obras.css`) e o IBM Plex Mono (`.obra-num` para números/datas/%). Texto laranja usa `--obra-orange-texto`
  (#b94606), nunca `--obra-orange` (contraste). O cabeçalho escuro de /obras some dentro da obra
  (`_ui/fora-do-shell-obra.tsx`). Tudo em % físico, nunca R$.
- **Histórico de status:** `obras_atividade_status_hist` (só inserção) recebe uma linha por atividade na gaveta
  "Atualizar status" e na validação do diário. É a fonte da curva "Realizado" e do "Dados até". O histórico é gravado
  antes do exec (falha no histórico não muda o exec), ainda fora de transação (DIVIDAS).
- **Dias restantes** (`obras_atividade_exec.dias_restantes`): opcional; quando informado, **manda** na projeção
  do fim (pode antecipar), contado da `data_status` em que foi informado (a leitura acha no histórico), não de hoje. Volta a null quando o diário avança/conclui a atividade ou a gaveta a conclui. O % nunca
  regride (tela e servidor) e data de status futura é recusada.
- **Prévia visual sem banco:** `npm run dev` → `/previa-obras`, `/previa-obras/cronograma`
  (`?status=1` abre a gaveta), `/previa-obras/diario`. Fixture de Macaé 3; 404 em produção; fica fora de /obras
  porque o middleware exige sessão lá.
- **SQL:** `sdd-sql-obras-leva1.sql` aplicado em 30/10/2026 (ver `.claude/rules/sql.md`).

### Portal do cliente (Leva 5, branch `feat/obras-leva5`, 31/10/2026)

Spec: `docs/superpowers/specs/2026-10-31-obras-leva5-pagina-do-cliente-design.md`.

- **Onde fica:** páginas em `app/portal-obra/` (`(entrada)` = e-mail + código; `(obra)` = obras da sessão,
  guardas em `(obra)/_lib/guarda.ts`; `sair/` = logout por POST com conferência de Origin). Auth em
  `lib/portal-obra/` (`codigo.ts` pedido/conferência do código, `sessao.ts`, `segredo.ts`, `acesso.ts`,
  `limites.ts`). Lado do hub: configurações/comunicação/documentos em `app/obras/obras/`; analista e
  "Situação para o cliente" em `app/obras/obras/_lib/analista.ts` + `[id]/_analista-actions.ts`.
- **Não usa o Supabase Auth.** OTP próprio; o portal nunca importa `lib/supabase/server` nem `getUser`.
  Tudo com o cliente admin (service role), e todo carregador recebe o cliente por parâmetro.
- **Regras do código (OTP):** 6 dígitos, 10 min, uso único, 5 tentativas por código, 5 códigos/h por e-mail e
  20/h por IP. Só o HMAC fica no banco. Emissão atômica no rpc `obras_portal_emitir_codigo` (travas por
  e-mail e IP, aposenta os vivos, `criado_em = clock_timestamp()` e validade calculada **no banco**). A
  conferência pega o código **vivo** (`usado_em is null`, não vencido) e conta tentativa/uso por
  compare-and-swap. A resposta do pedido é sempre a mesma e o trabalho roda em `after()` (sem enumeração).
  Sessão: cookie `httpOnly`/`secure`/`lax`, path `/portal-obra`, 7 dias renováveis com teto de 30; o acesso
  (`obras_portal_acesso.ativo`) é relido a cada request, então desativar derruba a sessão.
- **Modalidade:** página, PDF, documento e mensagem do cliente recusam obra que não é `modalidade = 'obra'`.
- **Env:** `PORTAL_OBRA_SEGREDO` (≥ 32 caracteres; só no EasyPanel). Sem ele, ou curto, o portal falha fechado.
- **IA (desde 01/11/2026 na OpenAI, não mais Anthropic):** uma chamada só, `pedirAoModelo` em `_lib/ia-semanal.ts`
  (Responses API, SDK `openai`), usada pelo semanal/relatórios e pela Situação (`_lib/ia-situacao.ts`, JSON com
  esquema estrito). Env `OPENAI_API_KEY` (sem ela o botão some e a Situação sai em rascunho simples) e
  `OPENAI_MODEL` opcional (padrão `gpt-5.4-mini`, escolha do José).
- **IP do limite:** o **último** salto do `x-forwarded-for` (o que o Traefik do EasyPanel acrescenta). Pressupõe
  o Traefik em publish mode **host**; em ingress todos chegam com o mesmo IP e o limite de 20/h vira global.
- **SQL:** `sdd-sql-obras-leva5.sql` aplicado em 31/10/2026 (ver `.claude/rules/sql.md`). Ordem obrigatória no deploy: SQL antes do app
  (sem `obras_situacao_cliente`, a Visão geral do portal, o semanal e o relatório de período dão 500). Teste de
  comportamento: `docs/obras/2026-10-31-verificacao-obras-leva5.sql` (116 casos, rollback).

### Financeiro da obra — Fases B/C (branch `feat/obras-financeiro-bc`, 01/11/2026)

Spec: `docs/superpowers/specs/2026-11-01-obras-financeiro-fases-b-c-design.md`; plano `docs/superpowers/plans/2026-11-01-obras-financeiro-fases-b-c.md`.

- **Onde fica:** aba Dados da obra em `obras/[id]/dados/` (valor receita por OS, organograma do cliente); sub-telas
  `obras/[id]/financeiro/medicoes/` e `.../locacoes/`; o Resumo é `financeiro/page.tsx` → `_tela.tsx` + `_resumo.tsx`.
  Regras puras: `_lib/financeiro-obra.ts` (`consolidarFinanceiro` da Fase A + `consolidarMargem`/`custoDoVinculo`),
  montagem da tela em `_lib/financeiro-tela.ts`, % ⇄ valor em `_lib/medicao.ts`, aviso de locação em `_lib/locacao.ts`,
  alertas > 10 dias (medição ao cliente e de fornecedor) em `_lib/alertas.ts` (faixa do painel da obra).
- **Regras que mordem:** custo projetado = comprometido ÷ avanço físico da obra aberta (`calc.realizado`, 0–1; sem
  avanço → "—"); receita esperada exclui OS cancelada; sem valor receita a tela pede o valor em Dados da obra.
  Sem dupla contagem: vínculo com `de_medicao_fornecedor` fica fora (já está em Fornecedores); pedido de locação do
  Compras sai de "Compras" e entra em "Locações". Pagamento do Financeiro ao mesmo fornecedor (CPF/CNPJ, `fornecedor_documento`) de um
  pedido do Compras da família quita o pedido (realizado/pago na origem do pedido, até o valor dele) só enquanto o pedido não está pago no
  Compras — pedido com `pago_em` só absorve o pagamento do mesmo dia BRT (é o mesmo pagamento); só o
  excedente fica em "Pagamentos / rateio" (DIVIDAS M1). Margem projetada total e percentuais só sobre as OS
  com valor receita; liberado de OS cancelada fora; "liberado e não faturado" somado por OS. Tudo com o cliente da SESSÃO; valores só com
  `obras_pode_ver_valores` (a aba some para os demais). O painel só lê medições para os alertas quando
  `podeVerValoresDaRequisicao` (`[id]/_pode-ver-valores.ts`, `cache` do React compartilhado com o layout) é true —
  quem não vê valores não faz leitura extra (`[id]/_alertas-financeiros.ts`).
- **SQL e ordem de deploy:** Fase A (`sdd-sql-obras-financeiro-a.sql`) → Financeiro `044` → Compras `016` →
  Fornecedores `013` → `sdd-sql-obras-financeiro-bc.sql`; depois os apps. Teste de comportamento:
  `docs/obras/2026-11-01-verificacao-obras-financeiro-bc.sql` (rollback).
- **Merge na master só DEPOIS do SQL B/C aplicado em produção** com a verificação pós-commit **24/24 OK** e o
  teste de comportamento **114/114 OK**. Não há deploy por feature: qualquer deploy de outra coisa leva esta junto,
  e sem o SQL a aba Financeiro fica sem margem e Medições/Locações só avisam. (Dados da obra aguenta: sem
  `obras_cliente_pessoa`, o organograma mostra o aviso e "sem cadastro" continua com os botões de acesso e envio.)
### Mapa da obra e fotos por ponto (Leva 6, branch `feat/obras-leva6`, 01/11/2026)

Spec: `docs/superpowers/specs/2026-11-01-obras-leva6-mapa-fotos-design.md`.

- **Onde fica:** regras puras em `obras/_lib/mapa.ts`, leitura em `_lib/mapa-leitura.ts`; telas em `obras/[id]/mapa/`
  (`_tela` + `_desenho` SVG relativo 0–1; `montar/_editor` com arrasto por ponteiro; `ponto/[pontoId]/_comparar`
  antes × depois); permissão `mapa/_permissao.ts` (engenheiro com acesso `obras` ou admin, igual ao banco).
- **Diário:** com pelo menos um ambiente, o passo Fotos ganha "Por ponto (ronda)", "Por atividade" e "+ Foto avulsa",
  e `registrarFotoAction` exige ambiente ou ponto (regra só do app). Obra sem ambiente: diário de sempre.
- **Planta:** o servidor só recebe imagem (`<obra>/mapa/<uuid>.<jpg|png|webp>`), URL assinada de 600 s gerada no servidor.
  PDF é aceito na tela de montar: a 1ª página vira imagem no navegador (`montar/_pdf-para-imagem.ts`, `pdfjs-dist` por `import()`
  dinâmico; worker em `montar/_pdf-worker.ts`, separado porque `import.meta` não roda no Jest). **A planta nova nunca é WEBP:**
  o PDF vira JPEG 0,9 (PNG se o navegador não gerar JPEG) e o WEBP enviado direto vira JPEG no navegador (`webpParaJpeg`),
  porque o react-pdf da prancha de faseamento só lê JPEG/PNG. O servidor ainda aceita `.webp` (planta antiga): o PDF do
  faseamento a trata como sem planta, com o aviso de formato no rodapé (`plantaEntraNoPdf`/`AVISO_FORMATO_PLANTA` em
  `faseamento/_regras.ts`; prova real em `scripts/verificar-prancha-formato-planta.tsx`).
- **Portal (aba Mapa):** `portal-obra/(obra)/_lib/mapa.ts` (`lerMapaDoPortal`, `obraTemMapa`); aba só com ≥ 1 ambiente,
  página 404 sem mapa. Fotos só de RDO validado/enviado (filtro no banco e no código), impedimento só aberto e
  `exibir_ao_cliente`, atividade pelo código e pela situação do cronograma do portal, ponto só pelo número.
- **SQL:** `sdd-sql-obras-leva6.sql` **precisa estar aplicado antes do deploy** (20/20 + teste 94/94). Se o app subir
  antes, diário, foto e impedimento seguem como antes da Leva 6 (mapa ilegível = obra sem mapa; colunas novas só vão no
  insert quando preenchidas); só as telas do mapa dão erro.
- **Fotos do mapa:** `lerFotosDoMapa` sempre ordena pela data do RDO e limita (padrão 500); diário usa
  `lerReferenciasDosPontos` (1 foto por ponto). Nunca ler as fotos da obra inteira.

### Planta de faseamento (Leva 6b, branch `feat/obras-leva6b-faseamento`, 01/11/2026)

Spec: `docs/superpowers/specs/2026-11-01-obras-leva6b-faseamento-design.md`.

- **Onde fica:** `obras/[id]/faseamento/`. Regras puras, schemas (escritos à mão, API `safeParse`/`parse`) e a prancha
  react-pdf em `_lib/` (`camadas.ts`, `trava.ts`, `prancha-pdf.tsx`); tela em `page.tsx` → `_tela.tsx` (fases, abas
  "Editar camadas"/"Prancha A3", botões), editor SVG em `_editor.tsx` (arrasto por ponteiro, como o do mapa), desenho em
  `_desenho.tsx`, prévia HTML/SVG da folha em `_previa.tsx`; carga e render do PDF em `_pdf.ts` (rota
  `[revisaoId]/pdf` e envio); permissão em `_permissao.ts`. Coordenador cadastrado em Configurações → Responsáveis da obra
  (`configuracoes/_responsaveis.tsx`); Dados da obra só mostra.
- **Quem edita/emite/envia:** admin, ou com acesso `obras` o engenheiro da obra ou o coordenador
  (`obras_obra.coordenador_email`, só admin grava, por `salvarResponsaveisAction`). Igual a `obras_pode_fasear` (lower/trim; NULL/vazio
  nunca passa). Os demais veem em leitura; o banco recusa mesmo assim.
- **Regras que mordem:** coordenadas 0–1; ids únicos por camada (o schema recusa repetido); um rascunho por fase;
  emitida é imutável (trigger) e congela base, fase e trava — PDF e portal da emitida usam `planta_*`/`fase_*` da própria
  revisão, nunca o mapa vivo; rascunho usa a planta atual e sai com RASCUNHO. Obra sem planta = quadro branco + aviso.
  Editor só em tela ≥ 768 px. **Prévia nunca em `<iframe>`:** o hub manda `X-Frame-Options: DENY`.
- **Envio:** `obras_envio` tipo `faseamento` com `fase_revisao_id` (só emitida), um por lado, aos destinatários do
  relatório de fase (tipos `semanal`/`mensal`); aparece na linha do tempo da Comunicação com "Abrir PDF".
- **SQL:** `sdd-sql-obras-leva6b.sql` **precisa estar aplicado antes do deploy** (verificação 23/23 + teste 86/86). Sem
  ele a aba Faseamento mostra "ainda não está disponível", a Comunicação relê os envios sem `fase_revisao_id` (42703) e o
  portal ignora o faseamento (PGRST205/42P01/42703 = lista vazia).
- **Portal (aba Mapa):** seção "Faseamento" (`portal-obra/(obra)/obras/[obraId]/mapa/_faseamento.tsx`, leitura em `_lib/faseamento.ts`) com só a **última emitida de cada fase** (base e nome congelados da revisão); sem emitida a seção some, e a aba Mapa aparece também só com faseamento (`obraTemMapa` = ambiente OU emitida). PDF em `faseamento/[revisaoId]/pdf` (sessão do portal, cliente admin, modalidade obra): 404 igual para rascunho, outra obra, id inválido **e revisão antiga já substituída** (só a última emitida abre).

### Financeiro da OS no SPOT (branch `feat/obras-spot-financeiro`, 01/11/2026)

Spec: `docs/superpowers/specs/2026-11-01-obras-spot-financeiro-design.md`.

- **Onde fica:** `app/obras/obra/[id]/_financeiro/` — `resumo-spot.ts` (regras puras: faturado, falta, margem),
  `dados.ts` (leitura), `_actions.ts` (só locação: devolvida/renovada) e `bloco.tsx` (a aba na ficha SPOT). O
  `faltaSpot` (saldo para a fila e a trava) mora no Financeiro, `lib/faturamento/saldo-spot.ts`, não no hub.
- **Quem vê valores:** no SPOT, qualquer usuário com acesso ao Obras; na OBRA, igual a hoje (`obras_pode_ver_valores`).
- **Locação do SPOT:** devolvida/renovada marcada por qualquer usuário do Obras (não só o analista; ver `docs/DIVIDAS.md`).
  OBRAS continuam só com engenheiro da obra/mãe ou admin.
- **Faturamento parcial é só SPOT.** Soma das PARTES da obra nas notas autorizada/enviada não devolvidas
  (`fin_fat_nota_obras`; parte nula = total da nota, igual ao Financeiro) + `obras_nota_externa`; só vira `faturado` quando a soma >= valor. `fat_nfse` guarda a lista
  separada por vírgula ("735, 812"). Faturamento parcial das OBRAS ficou de fora (decisão de 01/11).
- **`obras_nota_externa`:** NF emitida fora do módulo de faturamento do Financeiro. Só administrador insere/apaga
  (`criado_por` = e-mail do JWT), e só por SQL/admin — não há tela nem action no app; inserir/apagar não reavalia a
  etapa sozinho.
- **Ordem de deploy:** `sdd-sql-obras-spot-financeiro.sql` (hub) → Financeiro `045` → app do Financeiro (branch
  `feat/spot-faturamento-parcial`, repo `financeiro`; logo depois da `045`) → `docs/obras/2026-11-01-macae2-nf735.sql`
  (antes de qualquer nota nova da 0426-012516; não depende do app do hub; se abortar com a OS já `faturado`, pedir
  ajuda, não escrever variante) → app do hub.
- **SQL aplicado** (constatado em 03/11/2026 pelos tipos gerados do banco; o Financeiro `045` também). Teste de comportamento
  com rollback em `docs/obras/2026-11-01-verificacao-obras-spot-financeiro.sql`. **No ar desde 03/11/2026:** app do Financeiro (main `b543501`), script da MACAÉ 2 aplicado (NF 735 em `obras_nota_externa`, valor de volta a R$ 156.412,32) e app do hub (master `79b5c3d`, chunks 15:52 BRT).

### Material antecipado (branch `feat/obras-material-antecipado` + Compras `feat/obras-restricao-origem`, 03/11/2026)

Spec: `docs/superpowers/specs/2026-11-03-obras-material-antecipado-design.md`. A atividade que vem aí (próximas 4 semanas)
pergunta "precisa de material?" antes de o prazo de pedir passar; "precisa" vira restrição `material` e o link leva ao Compras.

- **Onde fica:** regras puras em `app/obras/obras/_lib/material.ts` (janela, `pedirAte`, avisos, etapas, `comprasDeLinhas`,
  `semRespostaAgrupado`); leituras em `app/obras/obras/_lib/leitura.ts` (`lerAvisosMaterial`, `lerPrazosCompras`,
  `lerComprasDasRestricoes`, `lerNaoPrecisa`); actions
  (precisa / não precisa / desfazer) em `app/obras/obras/[id]/lookahead/_actions.ts`; passo "Vem aí" do diário em
  `diario/_vem-ai.tsx`; trilha Restrição → Solicitação → Cotação → Pedido → Entrega no Lookahead; alerta id `'material'`
  em `alertas.ts` (painel); seção **"Materiais" só no e-mail interno** (nunca no lado cliente, nunca valores em R$).
- **Janela e lista:** atividades da versão vigente com execução `nao_iniciado` e início até hoje + **28 dias**, **incluindo
  início já passado**. Saem da lista as com "não precisa" ou com qualquer restrição `material`.
- **Pedir até:** início − (`folga_processo_dias` + `entrega_material_dias`) dias de **expediente do Compras**, lidos de
  `obras_compras_prazos()` (chaves `prazos` e `expediente` de `cmp_configuracoes`). **Sem linha ou campo ausente** vale o
  padrão do Compras **4 + 5 = 9**; produção hoje tem linha `prazos` com **3 + 2 = 5** (seg–sex). **Erro de leitura →
  `lerPrazosCompras` devolve `null`, nunca o padrão:** a lista "Vem aí" aparece sem "pedir até" e sem selo "Pedir hoje"/
  "Vencido"; o Lookahead mostra "Pedir até —"; os avisos `sem_resposta` e `pedir` somem (dependem do N), `nao_chega` (sem a
  contagem de dias úteis) e `parada` ficam; "precisa" grava a restrição com `prazo: null`.
- **"Sem resposta" agrupado:** no painel, todos os `sem_resposta` viram **um** alerta ("N atividade(s) sem resposta sobre
  material com prazo de pedir vencido", tom negativo, "Responder" → diário); no e-mail interno, **uma** linha com o mesmo
  texto e os números das atividades. Os outros avisos seguem um por item (anti-objetivo da spec: a pergunta virar ruído).
- **Etapas do Compras:** `cancelada`/`recusada` não contam (volta a "Pedir até"); `atendida_estoque` e `concluida` =
  **entregue**; várias solicitações/pedidos = vale a **pior previsão**, e "entregue" só com todos entregues.
- **Leituras falham fechadas:** erro ao ler Compras/prazos/respostas nunca vira aviso falso — some só o aviso que dependia
  da leitura (`lerNaoPrecisa` devolve `null`; a restrição mostra "andamento indisponível").
- **Trava do hub `obras_restricao_compra_ativa_guarda`** (before delete / update of `tipo` em `obras_restricao`): recusa
  apagar ou trocar o tipo de restrição com solicitação ligada pela origem e **ainda não cancelada/recusada**. Mensagem
  `OBRAS_MATERIAL:` (as actions de apagar/editar mapeiam). Decisões: **dispara também no cascade ao apagar a obra** (falha
  fechada, não sobra id órfão; para apagar a obra, cancele a compra antes); **`concluida`/`atendida_estoque` e ambiente
  `teste` também travam** (literal da spec; restrição entregue só se libera, não se apaga).
- **Guarda do Compras (017):** trigger em `cmp_solicitacoes.obras_restricao_id` (restrição existe, `tipo = 'material'`,
  mesmo `obra_id`; coluna imutável depois de gravada), lendo a restrição com **`FOR SHARE`** (segura DELETE e UPDATE OF
  tipo concorrentes). **Só solicitação `tipo = 'material'` leva restrição** — a guarda recusa outro tipo, inclusive trocando
  o tipo depois (o trigger olha `tipo`); o app só manda `obras_restricao_id` em material, e o form tira a ligação ao trocar
  o tipo. **Sem FK**, como manda o Compras (`tests/hub-install-safety.test.ts`).
- **Ordem de deploy:** Compras `017` → `sdd-sql-obras-material.sql` → app do Compras → app do hub. Depois do 017 rodar
  **`npm run types` no Compras** (regenera `types/supabase.ts`). Sem o SQL o hub mostra a lista sem "pedir até" e sem
  andamento; sem o app do Compras o link funciona como hoje.
- **Estado:** construído e revisado; SQL **NÃO APLICADO** e nada no ar (ver `.claude/rules/sql.md`).

### Visão do CEO (no ar desde 04/11/2026)

- **Spec:** `docs/superpowers/specs/2026-11-04-obras-visao-ceo-design.md`.
- **Onde fica:** página `app/obras/obras/visao-ceo/` (`_permissao.ts`, `_tela.tsx`); regras puras em `_lib/carteira.ts`; leitura
  em `_lib/carteira-leitura.ts` (`lerCarteira`); leitura do Financeiro em `_lib/financeiro-ler.ts`. Link "Visão do CEO" na
  lista `app/obras/obras/page.tsx`, só para admin.
- **Quem vê:** só admin do hub (`podeVerVisaoCeo` = `isAdmin`, falha fechada) até os papéis do SGO. Valores por obra passam
  por `obras_pode_ver_valores`, dentro de `lerFinanceiroDaObra`.
- **O dinheiro reusa `lerFinanceiroDaObra`:** é o mesmo número da aba Financeiro. **Não recalcule por outro caminho.**
- **Regras que mordem:** "parada" = 3+ dias úteis decorridos sem aumento de % (não `dadosAte`); a obra só sai da carteira com
  execução 100% + valor informado em todas as OS + a faturar 0; obra sem valor ou com OS sem valor ("valor incompleto") fica
  fora das somas de faturamento (`semValor`); faturado e % faturado são os da aba (`percentuais.faturado`, só OS com valor),
  andamento por etapa é o do painel (`ResumoEtapa.percentual` + `previstoDaEtapa`), desvio é `atraso.total`; leitura que
  falha vira "indisponível"/"Não foi possível ler", **nunca zero**.
- **Sem SQL novo.** Dívidas em `docs/DIVIDAS.md` (04/11).

### Ciclo do cliente (SPOT) — no ar desde 02/12/2026 (SQL, deploy e jobs de e-mail aplicados; ensaio do extrato até 16/12/2026)

- **Spec:** `docs/superpowers/specs/2026-12-02-spots-frente1-ciclo-cliente-design.md` (§9 escolhas sem o Jose, §10
  perguntas). Resumo para o Jose: `docs/obras/2026-12-02-resumo-da-madrugada-ciclo.md`.
- **Rotas:** `/obras/ciclo` (painel "Produzido e não faturado"), `/obras/ciclo/fila` (Fila do Gabriel),
  `/obras/ciclo/conferencia` (DPSP pelo desk, D1000 pelo consolidado; dois passos: ler e aplicar), `/obras/ciclo/cobrancas`
  (ensaio e envio; só admin liga o envio e edita e-mails). APIs: `app/api/obras/ciclo/{conferencia,aprovacao,cobrancas}`.
  Cada página confere o acesso (o layout não confere).
- **Código:** regras puras em `app/obras/ciclo/_lib/` (`vez`, `painel`, `desk-dpsp`, `regras-dpsp`, `consolidado-d1000`,
  `cobranca`, `emails`, `leitura`, `marcos`). "Hoje" é sempre a data de São Paulo, calculada por quem chama.
- **Banco (`sdd-sql-obras-ciclo-cliente.sql`):** tabelas `obras_ciclo_{conferencia,conferencia_item,operador,contato,envio,config,cliente,prova}`;
  funções `obras_ciclo_{gravar_conferencia,aplicar_conferencia,ignorar_item,registrar_aprovacao,faturado_lote}`, todas com
  guarda `is not true`. Gravação do ciclo passa por RPC com histórico; **não grave `etapa`/marcos por update direto**.
- **Regras que mordem:** uma divergência segura a OS inteira na conferência (nada é aplicado nela); OS faturada em
  partes soma o valor; divergência já ignorada não volta com o mesmo texto; D1000 começa sem cobrar liberação no extrato;
  o ensaio manda só ao Gabriel e não conta como cobrança; leitura que falha nunca vira zero nem "enviado".
- **Estado: no ar desde 02/12/2026** (SQL, deploy, e-mails/contatos, jobs e faxina D1000 aplicados; ver `.claude/rules/sql.md`).
  A ordem usada foi: SQL principal → `docs/obras/2026-12-02-verificacao-ciclo-cliente.sql` (rollback forçado) → deploy →
  e-mails e contatos → `sdd-sql-obras-ciclo-cliente-cron.sql` → ensaio.

### Responsáveis da obra (branch `feat/obras-responsaveis`, SQL aplicado em 03/12/2026)

Spec: `docs/superpowers/specs/2026-12-02-obras-responsaveis-da-obra-design.md` (§6.1 é a matriz). Origem: o Matheus
(COP) não conseguia editar o cronograma base.

- **Três papéis por OBRA, todos opcionais:** `engenheiro_email`, `coordenador_email` e `controle_operacional_email`
  (coluna nova). **Só admin cadastra**, em Configurações → Responsáveis da obra (`configuracoes/_responsaveis.tsx`,
  `salvarResponsaveisAction`: cada e-mail precisa ter acesso `obras` ou ser admin; o trigger `OBRAS_PARAMETROS` confere
  admin de novo). Dados da obra mostra em leitura (`dados/_responsaveis.tsx`).
- **Banco:** `obras_responsavel_ou_admin(obra)` (security definer, sem execute para anon/authenticated) = engenheiro ou
  admin ou coordenador ou COP; devolve sempre t/f; compara com lower/trim; NULL/vazio nunca casa.
- **Quem faz o quê** (banco e app):
  - cronograma, execução, status e histórico de status: os três + admin;
  - rascunho de semanal e de relatórios (mensal/fase/entrega), inclusive apagar o rascunho: os três + admin;
  - **validar** diário, semanal e relatórios: **só engenheiro ou admin** (`obras_engenheiro_ou_admin`; recusa 42501
    com "só o engenheiro da obra ou administrador valida…");
  - **enviar o que já está validado** (marcar `enviado` e gravar `obras_envio`): os três + admin. O responsável que não
    valida grava ata e comunicação imediata direto (sem coluna de documento) e diário/semanal/mensal/fase/entrega só com o
    documento **da mesma obra** em `validado`/`enviado`, apontando **só a coluna do próprio tipo** (`rdo_id`,
    `semanal_id`, `relatorio_id`). Engenheiro/admin gravam qualquer envio, como antes;
  - responder ao cliente no portal: os três + admin;
  - faseamento: **inalterado** (`obras_pode_fasear`: engenheiro, coordenador ou admin; o COP não);
  - Documentos da obra e situação para o cliente: engenheiro ou admin (fora do escopo).
- **App:** `papelNaObra(obra, email, admin)` e `COLUNAS_RESPONSAVEIS` em `app/obras/obras/_lib/responsaveis.ts`
  (`validador` = engenheiro/admin; `responsavel` = os três/admin); `autorizarResponsavelDaObra` (preparar/enviar) ×
  `autorizarEngenheiroDaObra` (validar, situação) em `_lib/autorizar-relatorio.ts`.
- **Diário:** quem não valida vê "Aguardando a validação do engenheiro (…)" e, depois de validado, o botão Enviar. O
  e-mail do diário é **montado na hora do envio**, com os números como estão naquele momento (decisão do Jose em
  02/12/2026), não congelado na validação.
- **SQL:** `sdd-sql-obras-responsaveis.sql` **aplicado em 03/12/2026** (verificação 12/12 OK; teste
  `docs/obras/2026-12-02-verificacao-obras-responsaveis.sql` 102/102 OK, com rollback). Rollback das funções:
  `docs/obras/2026-12-02-responsaveis-funcoes-antes.sql` (restaura os 9 corpos e a lista do trigger; a coluna fica).
- **Ordem (vale para qualquer reaplicação ou rollback): SQL antes do app; merge no master só com o SQL aplicado e
  verificado.** O app novo lê `controle_operacional_email` (via `COLUNAS_RESPONSAVEIS`) no cronograma inteiro, em
  semanal e relatórios, na ata (e no PDF da ata do portal), no responder e em Configurações: sem a coluna, essas telas
  quebram (42703). Sem as funções novas, coordenador e COP recebem recusa do banco ao gravar. Nunca derrube a coluna sem
  reverter o app antes.

### Programação, Batimento e navegação do SPOT (Frente 2, branch `feat/spots-programacao`, 03/12/2026)

Spec `docs/superpowers/specs/2026-12-03-spots-frente2-programacao-design.md`; plano
`docs/superpowers/plans/2026-12-03-spots-frente2-programacao.md`. **SQL `sdd-sql-obras-batimento.sql` NÃO APLICADO** (ver `sql.md`).

- **Rotas novas:** `/obras/programacao` (Quadro), `/obras/programacao/equipes` (Equipes × obras), `/obras/programacao/agenda`
  (Agenda) e `/obras/batimento` (selo "em teste"). A barra tem dois níveis em `app/obras/_ui/navegacao.ts` (`ITENS_SPOT`,
  `posicaoDaRota`) e `navegacao-obras.tsx`: SPOT | OBRAS e, no SPOT, Base, Programação, Campo, Ciclo do cliente, Batimento,
  Painel. O Ciclo mantém o próprio subnav.
- **Onde fica o código:** `programacao/_lib/*` (`quadro`, `ocupacao`, `agenda`, `equipes-obras`, `equipes`, `field`, `filtros`,
  `semana`, `formato`, `classificacao`, `leitura`), `programacao/_ui/*` (barra de filtros, `use-filtros`, painel da OS,
  `equipe-os`), `batimento/_lib/*` (`batimento`, `leitura`), `batimento/_actions.ts` (`conferirAction`, `desconferirAction`,
  `salvarNotaAction`).
- **Regras que mordem:**
  - O **fim** da OS é `fimDaOs`, a mesma conta do `fimCalc` da ficha: o **último dia do prazo, inclusivo**, `início +
    duração − 1` (`ultimoDiaDoPrazo` em `_lib/tipos.ts`; decisão B8 do Jose, 03/12/2026,
    `docs/cliente/2026-12-03-decisao-b8-ultimo-dia.md`). Vence/atrasa no dia seguinte (`hoje > fim`). A Agenda pinta
    `[início, fim]` inclusive: OS de 1 dia ocupa 1 célula. O gantt do painel e do relatório diário usam `planFim`
    **exclusivo** (início + duração) só para a largura da barra.
  - Vínculo com o Field: `obras_obra.field_id = activities.order_id` (o `os` do hub não serve: a sincronização troca pelo "OS
    Cliente" na DPSP). Só técnicos `MANFAC…`. Atividade ligada a OS SPOT do hub vira tipo `spot` ("SPOT – OS XXX no Field"):
    conta para "ociosa" em Equipes × obras (as datas do hub podem diferir das do Field), mas a Agenda não a pinta.
  - **Service role** só para `equipes` e Field, **depois** da porta `obras_has_access()` e só com as colunas listadas
    (`lerEquipesCadastro`, `lerAtividadesField`).
  - Falha de leitura do Field = "sem dado do Field hoje", **nunca "ociosa"** nem "livre" na Agenda. Equipe inativa nunca é
    "ociosa" nem "livre". O filtro de Período não esconde equipe sem OS em Equipes × obras; os demais escondem.
  - Filtros no link por `window.history.replaceState`, **não** `router.replace` (este relê o banco).
  - Equipe canônica (`equipeCanonica`) só na **exibição**; o texto gravado na OS não muda. Nada aqui grava em `obras_obra`.
  - Batimento: universo = SPOT aberta (etapa ≠ faturado/cancelado); conferência por semana (segunda de São Paulo), observação
    de até 200 caracteres independente da conferência; autor e hora vêm do banco.
- **Ordem:** SQL antes do app. Sem o SQL só o Batimento mostra erro de leitura; a Programação não depende dele.

### OS faturada antes da etapa (branch `feat/obras-faturada-antes-da-etapa`, 16/12/2026 — SQL NÃO APLICADO)

Spec `docs/superpowers/specs/2026-12-16-faturada-antes-da-etapa-design.md`. SQL `sdd-sql-obras-faturada-antes-da-etapa.sql` (ver `sql.md`, com a ordem de deploy).

- **Onde fica:** `app/obras/_lib/nota-selo.ts` e `app/obras/_ui/selo-nota.tsx` (o selo); Base, Ficha (`obra/[id]/_nota-emitida.tsx`),
  Programação, Ciclo (quadros "Já faturadas, esperando a etapa") e Fila (`ciclo/fila/_ajustes.tsx` + `_actions.ts`, a conferência do
  valor ajustado). No Financeiro: `060_fin_fat_texto_obras_selo.sql`, `lib/faturamento/etapas-obras.ts` (`obraComSelo`),
  `tela-envio.ts` e `conferir.ts`.
- **Regras que mordem:**
  - A nota **nunca move a etapa**. Só **SPOT** ganha o selo; OBRA continua exatamente como antes.
  - `obras_faturar_se_coberta` é a **única escrita automática de etapa que esta mudança acrescenta** (a outra, que já
    existia, é `obras_marcar_faturada`, chamada pela entrega do Financeiro). Roda por gatilho adiado e **nunca derruba
    quem chamou**: erro vira linha de histórico "não aplicado".
  - Nota maior que o valor sobe o valor **só no caminho do pendFat** e grava em `obras_valor_pela_nota`, para um único "Conferido".
  - No painel do Ciclo, "produzido e não faturado" subtrai a soma das notas em **qualquer etapa**; o quadro soma `min(valor, nota)`.
  - O primeiro e-mail da Diretoria depois do deploy mostra uma queda única, vinda da regra nova.
