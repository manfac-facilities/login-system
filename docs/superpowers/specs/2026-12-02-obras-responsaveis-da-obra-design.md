# Obras — Responsáveis da obra: engenheiro, coordenador e controle operacional

**Data:** 02/12/2026 · **Ramo:** `feat/obras-responsaveis` · **Módulo:** Gestão de Obras, modalidade OBRA
**Mockup aprovado (02/12):** https://claude.ai/artifact/RWf1CEmpHCm6Cw2jYYZ5c4 (tela 1: bloco em Configurações; tela 2: "Ver como")

## 1. O pedido, nas palavras do Jose (chat de 02/12/2026)

```
o Matheus (COP) não consegue editar o cronograma base, o ideal é que ele tenha acesso também
```

Diante das opções (coordenador edita / Matheus como engenheiro onde falta / papel COP global):

```
pode ser o item 1, mas ideal ter uma papel coordenador e outro de controle operacional (que é o Matheus) e ai dar a opção da gente cadastrar todos os 3 ou algum dos 3
```

Sobre o alcance (A = só cronograma e status; **B = A + enviar relatórios e registrar comunicação**; C = tudo do engenheiro):

```
B
```

Sobre quem valida (1 = coordenador/controle operacional também validam; **2 = engenheiro valida, eles enviam**):

```
a validação do diário e relatórios deve ficar com o engenheiro ou admin, acho que se adequa mais na opcao 2
```

Depois, "pode seguir" para o resumo do desenho e "pode seguir" para o mockup.

Duas respostas depois da revisão da spec (escolhas no formulário, 02/12):
- Diário validado e enviado mais tarde: **"Aceitar como está"**. O e-mail mostra o cronograma do momento do
  envio, como já acontece hoje no reenvio, sem mudar o banco.
- "Responder ao cliente" no portal: **"Sim, também respondem"** (coordenador e controle operacional).

## 2. Intenção

O Matheus é o **controle operacional (COP)** das obras: acompanha o cronograma, cobra as atualizações e
cuida dos envios ao cliente. Hoje ele não consegue fazer nada disso, porque o sistema só reconhece
dois papéis com poder de escrita, o engenheiro da obra e o administrador. A obra passa a ter **três
responsáveis cadastráveis**: engenheiro, coordenador e controle operacional. Os três são opcionais, e
cada um tem um alcance definido. **Validar continua sendo do engenheiro ou do admin**, e os outros dois
enviam o que já foi validado.

Isso segue a especificação do SGO (`docs/cliente/2026-10-29-sgo-especificacao-eduardo.md` §3 e §7):
"encarregado registra o RDO → engenheiro valida → COP envia o informe diário".

## 3. Estado atual (medido em produção em 02/12/2026)

| OBRA | Engenheiro | Coordenador |
|---|---|---|
| CD RJ PROFARMA (`CDRJ-TELHADO`) | — | — |
| DP MACAE 3 (`1026-014683`) | gabriel.vidal@manfac.com.br | — |
| OBRA TESTE (`TESTE-OBRA`) | gabriel.vidal@manfac.com.br | — |
| PLK NORTESHOPPING (`PLK-NORTESHOP`) | — | — |

- `matheus.oliveira@manfac.com.br` tem `hub_system_access` com slug `obras` (`has_access = true`).
- `obras_obra.engenheiro_email` é preenchido em Configurações (`configuracoes/_config.tsx`, só admin, e a
  action confere se a pessoa tem acesso ao Obras ou é admin). `obras_obra.coordenador_email` é preenchido
  em Dados da obra (`dados/_coordenador.tsx`, só admin, sem conferir acesso) e hoje só libera o faseamento.
  Os dois estão protegidos por `obras_obra_parametros_guarda` (só admin altera).
- No banco, a trava "engenheiro ou admin" é `obras_engenheiro_ou_admin(obra)`, usada por **21 funções**:
  cronograma, status, plano da semana, envio, mapa, documentos, medições, locações, relatórios, situação
  para o cliente e faseamento. `obras_rdo_estado` não usa essa função: compara o `engenheiro_email` direto.
- O diário (`diario/_actions.ts`, `validarEEnviarAction`), o semanal (`comunicacao/semanal/_actions.ts`,
  `validarEEnviarSemanalAction`) e os relatórios mensal/fase/entrega
  (`comunicacao/relatorio/[tipo]/[referencia]/_actions.ts`, `validarEEnviarRelatorioAction`) **validam e
  enviam num clique só**. Se o documento já está validado, a mesma action só reenvia a quem ainda não
  recebeu.

## 4. Objetivos, não objetivos e anti-objetivos

**Objetivos**
1. Cadastrar, por obra, engenheiro, coordenador e controle operacional, cada um opcional, num bloco só,
   e só pelo admin.
2. Engenheiro, coordenador e controle operacional (e o admin) **montam e revisam o cronograma e atualizam
   o % das atividades**.
3. Os três **preparam o rascunho** do semanal e dos relatórios mensal, de fase e de entrega.
4. **Só engenheiro e admin validam** o diário e os relatórios.
5. Os três **enviam** diário e relatórios **já validados**, e enviam ata e comunicação imediata.
6. O engenheiro não perde nada: "Validar e enviar" num clique continua existindo para ele.

**Não objetivos** (continuam com o engenheiro ou o admin, como hoje): plano da semana e Lookahead,
mapa e fotos por ponto, documentos da obra, medições, locações, situação para o cliente (analista),
cronograma por IA. Faseamento continua com engenheiro, coordenador ou admin, **sem** o controle
operacional. Várias pessoas por papel; papel global (fora da obra); tela de cadastro fora de Configurações.

**Anti-objetivos** (seria falha mesmo funcionando):
- coordenador ou controle operacional conseguirem validar um diário ou relatório, por qualquer caminho
  (tela, action ou escrita direta no banco pelo navegador);
- envio de diário ou relatório **não validado** por quem não valida;
- guarda que falha **aberto** com NULL (obra sem responsável, e-mail vazio, sessão sem e-mail);
- alguém que não é admin conseguir se cadastrar como responsável de uma obra.

## 5. Abordagens consideradas

| | Abordagem | Troca | Decisão |
|---|---|---|---|
| A | **Colunas por obra** (nova `controle_operacional_email` ao lado de `engenheiro_email` e `coordenador_email`) **+ uma função nova** "responsável ou admin", usada só nas travas do cronograma, do rascunho e do envio; validar fica na trava atual | Pequena, mesmo padrão de `obras_pode_fasear`; uma pessoa por papel | **Escolhida** (o Jose deixou o como comigo) |
| B | Tabela de papéis por obra (obra, papel, e-mail) | Várias pessoas por papel e base dos papéis do SGO, mas exige migrar engenheiro e coordenador e reescrever as 21 travas | Descartada por ora |
| C | Papel COP global, fora da obra | Não exige cadastro por obra, mas o Jose pediu cadastro por obra | Descartada |

## 6. Desenho

### 6.1 Quem faz o quê

| Ação | Engenheiro | Coordenador | Controle operacional | Admin |
|---|---|---|---|---|
| Montar e revisar o cronograma, atualizar o % (gaveta "Atualizar status") | sim | sim | sim | sim |
| Criar, editar e apagar o **rascunho** do semanal e dos relatórios de período; "Sugerir com IA" | sim | sim | sim | sim |
| **Validar** diário, semanal e relatórios de período | sim | — | — | sim |
| **Enviar** diário, semanal e relatórios **já validados** (inclui reenviar a quem não recebeu) | sim | sim | sim | sim |
| Enviar ata e comunicação imediata | sim | sim | sim | sim |
| Responder ao cliente (mensagens do portal) | sim | sim | sim | sim |
| Faseamento | sim | sim | — | sim |
| Registrar contato (reunião, ligação, visita) | todos com acesso ao Obras, como hoje | | | |
| Plano da semana, mapa, documentos, medições, locações, situação para o cliente | sim | — | — | sim |
| Cadastrar os responsáveis | — | — | — | sim |

"Responsável" daqui em diante = engenheiro, coordenador ou controle operacional da obra. "Validador" =
engenheiro da obra ou admin.

### 6.2 Banco — `sdd-sql-obras-responsaveis.sql` (raiz)

Segue o padrão de `.claude/rules/sql.md`: `begin;`/`commit;`, seção 0 que aborta se faltar pré-requisito
(coluna `coordenador_email`; funções `obras_is_admin`, `obras_engenheiro_ou_admin`, `obras_pode_fasear`; os
triggers listados abaixo) e verificação pós-commit com uma linha `OK`/`*** FALHOU ***` por invariante.

1. **Coluna:** `alter table public.obras_obra add column if not exists controle_operacional_email text;`
   (sem check; a comparação é sempre `lower(trim())`, como nas outras duas).
2. **`obras_obra_parametros_guarda`:** incluir `controle_operacional_email` nos dois ramos (INSERT e UPDATE)
   e nas mensagens. Só admin grava.
3. **Função nova `public.obras_responsavel_ou_admin(p_obra uuid) returns boolean`**: `language sql stable
   security definer set search_path = pg_catalog, public`; devolve
   `coalesce(obras_engenheiro_ou_admin(p_obra), false)` **ou** e-mail da sessão igual ao `coordenador_email`
   **ou** ao `controle_operacional_email`, cada comparação com `nullif(lower(trim(...)), '')` dos dois lados
   e `coalesce(..., false)`. Nunca devolve NULL. `revoke execute ... from public, anon, authenticated`
   (igual às outras funções de autorização).
4. **Cronograma e status**: em `obras_versao_guarda`, `obras_atividade_guarda`, `obras_atividade_exec_guarda`
   e `obras_atividade_status_hist_guarda`, trocar `obras_engenheiro_ou_admin` por `obras_responsavel_ou_admin`,
   mantendo `is not true` e o resto do corpo idêntico. Mensagens: "só o engenheiro, o coordenador, o controle
   operacional da obra ou administrador altera o cronograma" (e equivalentes).
5. **Diário — `obras_rdo_estado`**: a checagem de "toda mudança de estado" vira por transição:
   `rascunho → validado` exige validador (engenheiro ou admin, como hoje); `validado → enviado` exige
   `obras_responsavel_ou_admin(new.obra_id) is true`. O restante (transições permitidas, conteúdo congelado,
   `validado_por`) não muda.
6. **Semanal e relatórios — `obras_semanal_estado` e `obras_relatorio_estado`**: a guarda de escrita
   (INSERT, UPDATE, DELETE com JWT) passa a aceitar responsável ou admin; **além disso**, um UPDATE que leva
   `rascunho → validado` exige `obras_engenheiro_ou_admin(new.obra_id) is true`. `validado → enviado` aceita
   responsável ou admin. A policy que só deixa apagar rascunho continua.
7. **Envio — `obras_envio_guarda`**:
   - `faseamento`: igual a hoje (`obras_pode_fasear`);
   - validador (engenheiro ou admin): qualquer tipo, como hoje;
   - responsável que não é validador: `ata` e `imediata` liberados; `diario` exige `rdo_id` de RDO em
     `validado` ou `enviado`; `semanal` exige `semanal_id` com estado `validado`/`enviado`; `mensal`, `fase`
     e `entrega` exigem `relatorio_id` com estado `validado`/`enviado`; `tipo` nulo ou documento ausente →
     recusa;
   - quem não é responsável nem admin: recusa.
   Sem JWT (service role, cron) passa, como hoje.
8. **Verificação pós-commit** (mínimo): coluna existe; função nova existe, é `security definer` e está fechada
   para `anon`/`authenticated`; cada uma das 8 funções alteradas contém a chamada esperada (via
   `pg_get_functiondef`); `obras_obra_parametros_guarda` menciona `controle_operacional_email`;
   `obras_responsavel_ou_admin` devolve `false` (não NULL) sem JWT.

**Teste de comportamento com rollback** em `docs/obras/2026-12-02-verificacao-obras-responsaveis.sql`, no
padrão dos anteriores (simula a sessão com `set_config('request.jwt.claims', ...)` e `set local role
authenticated`; termina em `rollback`). Casos mínimos, numa obra de teste criada dentro da transação:
COP e coordenador criam versão, atividade, exec e histórico; usuário do Obras sem papel é recusado;
COP **não** valida RDO, semanal nem relatório; COP marca `validado → enviado` e insere envio de diário de RDO
validado; COP **não** insere envio de diário de RDO em rascunho; COP **não** insere envio de faseamento;
coordenador insere; COP edita o rascunho do semanal; não admin **não** altera `controle_operacional_email`;
obra com os três campos nulos e sessão com e-mail vazio nunca passam; engenheiro continua fazendo tudo o que
fazia.

### 6.3 App

Regra de autorização no app espelha a do banco (o banco é a última palavra).

1. **Helper puro** `app/obras/obras/_lib/responsaveis.ts`: `papelNaObra(obra, email, admin)` →
   `{ engenheiro, coordenador, controleOperacional, responsavel, validador }`, com `lower(trim())`,
   vazio nunca casa; `responsavel` = qualquer dos três **ou** admin; `validador` = engenheiro **ou** admin.
   Justificado: usado em mais de 3 lugares (cronograma, diário, semanal, relatórios, comunicação).
2. **Configurações** (`configuracoes/page.tsx`): bloco novo **"Responsáveis da obra"** (`_responsaveis.tsx`)
   no topo da coluna direita, com Engenheiro, Coordenador e Controle operacional, e a linha de ajuda de cada
   papel como no mockup. A action nova `salvarResponsaveisAction` (em `configuracoes/_actions.ts`): só admin;
   cada e-mail não vazio passa pelo `EMAIL` regex e precisa ter acesso ao Obras ou ser admin (regra que já
   vale para o engenheiro); grava os três de uma vez. O campo Engenheiro **sai** de `_config.tsx`, e
   `salvarConfigObraAction` deixa de gravar `engenheiro_email`.
3. **Dados da obra**: o bloco "Coordenador" (`dados/_coordenador.tsx`) dá lugar a **"Responsáveis da obra"
   só para leitura**, para todos com acesso (os três e-mails, "não definido" quando vazio).
   `salvarCoordenadorAction` sai.
4. **Cronograma** (`cronograma/page.tsx`, `cronograma/_actions.ts`): `podeEditar` e a guarda da action passam
   a `responsavel`. A mensagem `SEM_PERMISSAO` muda para o texto da §6.2 item 4.
5. **Diário** (`diario/page.tsx`, `_validar.tsx`, `_actions.ts`):
   - A página passa `validador` e `responsavel` para o componente.
   - Validador com RDO em rascunho: **"Validar"** (action nova `validarDiarioAction`: grava o que está na tela,
     aplica o avanço e valida, **sem enviar**) e **"Validar e enviar"** (como hoje).
   - Responsável não validador com RDO em rascunho: só "Ver prévia" e o texto "Aguardando a validação do
     engenheiro (nome)".
   - Qualquer responsável com RDO validado: **"Enviar"**; enviado com destinatário pendente: "Enviar de novo"
     (como hoje).
   - `validarEEnviarAction`: com RDO em rascunho exige validador; com RDO validado/enviado aceita responsável.
   - O e-mail continua montado na hora do envio: o texto do RDO já está congelado desde a validação, mas o %
     do cronograma, o atraso, os impedimentos e os materiais são os do momento do envio. Decisão do Jose
     (02/12): aceitar assim, sem congelar.
6. **Semanal e relatórios de período**: `_lib/autorizar-relatorio.ts` passa a autorizar **responsável** e a
   devolver `validador`. "Salvar" e "Sugerir com IA" aceitam responsável. "Validar e enviar" com rascunho
   exige validador; com validado aceita responsável. Ação nova "Validar" (sem enviar) para o validador, nos
   dois formulários. Botões e textos como no mockup.
7. **Comunicação** (`comunicacao/page.tsx`, `_actions.ts`): as guardas de `enviarAtaAction` e
   `enviarImediataAction` passam a `responsavel`, e a mensagem `SO_ENGENHEIRO` muda. Na página, a variável
   `podeEnviar` hoje libera três blocos ("Responder ao cliente", "Documentos da obra" e "Comunicação
   imediata"): ela se divide. **Documentos da obra continua com engenheiro ou admin** (o banco,
   `obras_docs_pode_escrever`, também); Comunicação imediata e **Responder ao cliente** passam a
   `responsavel`, e a guarda de `responderMensagemAction` (`comunicacao/_mensagens.ts`, hoje só no app,
   engenheiro ou admin) passa a `responsavel`.
8. **O que não muda no app:** Lookahead/plano, mapa, documentos, medições, locações, analista/situação
   (`[id]/page.tsx` `podeEditar`), faseamento, Visão do CEO.

### 6.4 Ordem de deploy

1. `sdd-sql-obras-responsaveis.sql` em produção (**só com o ok do Jose**), com a verificação toda `OK`.
2. Teste de comportamento com rollback, todo `OK`.
3. Merge e deploy do app.

O SQL vai **antes** porque o app novo lê `controle_operacional_email` (sem a coluna, Configurações e Dados
da obra quebram) e mostra botões que o banco antigo recusaria. O SQL sozinho, sem o app novo, é inofensivo:
o app antigo continua barrando quem não é engenheiro.

4. Depois do deploy, um admin cadastra o Matheus como controle operacional nas OBRAs, pela tela.

### 6.5 Testes do app

- `papelNaObra`: os três papéis, admin, vazio, maiúsculas e espaços, e o e-mail de um papel não vale por outro.
- As actions alteradas (cronograma, diário, semanal, relatório, comunicação, resposta ao cliente, Configurações): o responsável
  passa; o usuário sem papel é recusado; com documento em rascunho, o responsável não validador é recusado
  ao validar e ao "Validar e enviar"; a action "Validar" não envia.
- Nenhum `export type` novo em arquivo `use server` (armadilha 1 de `.claude/rules/obras.md`).

## 7. Decisões que são minhas (para o Jose conferir)

- Uma pessoa por papel, como já é com o engenheiro.
- O coordenador sai de Dados da obra e vai para o bloco único; em Dados da obra os três aparecem só para leitura.
- Ata e comunicação imediata são enviadas direto pelos responsáveis, porque não têm passo de validação.
- Faseamento não ganha o controle operacional.
- A pessoa cadastrada em qualquer dos três papéis precisa ter acesso ao Obras (hoje só se exigia do engenheiro).
- O nome "Responsáveis da obra" é o do bloco na OBRA. Ele **não** tem relação com o "Responsável da obra" da
  ficha SPOT (lista de `obras_pessoa`), que continua como está.

## 8. Fica com quem constrói

Estrutura dos componentes, textos finais (seguindo o mockup), testes de componente, e se a ação "Validar"
dos relatórios reaproveita a mesma action com um parâmetro ou é uma action separada.
