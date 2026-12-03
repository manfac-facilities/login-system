# Gestão de SPOTs, Frente 2 — Programação das equipes, Batimento de obras e navegação do SPOT

**Data:** 03/12/2026 · **Pedido:** Jose Guilherme · **Mockup aprovado:** v3,
`docs/obras/mockups/2026-12-03-mockup-frente2-programacao-v3.html` (publicado em
https://claude.ai/artifact/QaTGfgPf73Np5t5enMg8J5, versão 2) · **Material do cliente (literal):**
`docs/cliente/2026-12-02-gestao-spots-frente2-programacao-e-painel.md`,
`docs/cliente/2026-12-02-gestao-spots-respostas-equipes-prestadores.md`,
`docs/cliente/2026-12-02-gestao-spots-respostas-nomes-equipes.md`,
`docs/cliente/2026-12-01-gestao-spots-pedido-jose.md` (Frente 2 nasce lá).
Aprovação: "pode seguir com as alterações e a implantação das propostas" (03/12/2026).

## 1. Intenção e porquê

O Jose quer **enxergar onde o COP e os responsáveis estão colocando energia, em dinheiro**, para não acontecer de obra cara
ficar sem começar enquanto equipe trabalha em obra pequena. Também quer ver o que foi programado, quais obras estão sem equipe,
ir "batendo obra a obra" e ver onde cada equipe está alocada. E o SPOT "já está um pouco confuso a nível de estrutura e telas".

Medido na base de 02/12/2026 (só leitura): das 102 OS SPOT antes da execução, 30 estavam vencidas (R$ 122.302) contra 18 em
execução (R$ 110.942); a maior OS da lista (DP PENHA 2, R$ 56.818,76) estava vencida com a equipe dela numa OS sem valor;
59 das 102 não têm valor (GLP1 e Garantia).

## 2. Objetivos, não objetivos, anti-objetivos

**Objetivos**
1. Navegação do Gestão de Obras em dois níveis (SPOT | OBRAS), com o SPOT na ordem da vida da OS.
2. Tela **Programação** com três abas: **Quadro** (A programar | Reprogramar | Programado | Em execução, com valor),
   **Equipes × obras** e **Agenda**.
3. **Busca e filtros** iguais nessas telas e no Batimento, guardados no link.
4. Tela **Batimento de obras** (em teste) para conferir obra a obra, com a marcação gravada.
5. Ver **obras sem equipe** em qualquer uma dessas telas.

**Não objetivos (fica fora desta entrega)**
- Editar a programação nas telas novas. Mudar equipe, início ou duração continua na ficha da OS (fluxo atual, com motivo de
  remarcação). As telas novas mostram e levam à ficha.
- Turno diurno/noturno (o dado não existe).
- Corrigir o texto de `obras_obra.equipe` nas OS (faxina de grafias e apelidos). Nesta entrega a normalização é só de exibição.
- Cadastro de equipes e prestadores com contrato (lista oficial, Gestão de Fornecedores). Fica para depois.
- Mudar o Painel gerencial. Ele fica como está (o Jose trocou a proposta do painel pela tela de Batimento).
- Diário por equipe e agente de WhatsApp (hub novo).

**Anti-objetivos (seria falha mesmo funcionando)**
- Quebrar link ou favorito existente: as rotas de hoje não mudam.
- Gravar qualquer coisa em `obras_obra` a partir das telas novas.
- Expor ao navegador dado do Field ou de pessoas além do necessário (ver §9).
- Contar como "ociosa" uma equipe que está em manutenção agendada no Field.

## 3. Restrições

- Next.js 16 do projeto (ler `node_modules/next/dist/docs/` antes de mexer em rotas, layouts e `searchParams`); Server
  Actions só exportam função async; Tailwind v4; tema do hub (fundo `#0a1628`, navy `#0d2050`, bordas `#1e3a5f`, texto
  secundário `#94a3b8`, laranja `#f05a28`).
- "Hoje" é sempre a data de São Paulo (já existe helper em `app/obras/ciclo/_lib/hoje.ts`; reaproveitar).
- Acesso: as telas novas seguem a mesma porta das outras telas do Obras (`obras_has_access()`); quem não tem vê o estado vazio
  padrão "Esta tela é de quem é responsável pelas obras".
- Banco: migration manual `sdd-sql-*.sql` com seção 0 e bloco de verificação (ver `.claude/rules/sql.md`); não aplicada
  pelo código; o Jose aplica antes do deploy.
- Responsável aparece com círculo e nome curto (componente `app/obras/_ui/responsavel.tsx`, mapa de `obras_pessoa`).

## 4. Abordagens consideradas

1. **Telas novas em rotas novas + navegação em dois níveis (escolhida).** Rotas de hoje intactas; as novas ganham lugar
   próprio; o agrupamento resolve a confusão sem mexer por dentro das telas existentes.
2. Pôr o Quadro dentro da Base SPOT (como outra visão do kanban por etapa). Menos rota nova, mas a Base já é pesada e mistura
   consulta com programação; e não resolve a navegação.
3. Mudar rotas para `/obras/spot/...`. Mais "limpo" na URL, mas quebra links, favoritos e os e-mails do ciclo que já apontam
   para `/obras/ciclo/...`. Rejeitada.

## 5. Navegação (o que o Jose decidiu no mockup v3)

Nível 1: **SPOT** | **OBRAS**. OBRAS = tudo em `/obras/obras/**` (tela atual da aba OBRAS, sem mudança).

Nível 2 do SPOT, nesta ordem, com as subabas:

| Item | Rótulos de subaba | Rotas (existentes ficam iguais) |
|---|---|---|
| Base | — | `/obras/base` (e a ficha `/obras/obra/[id]`) |
| Programação | Quadro · Equipes × obras · Agenda | **novas:** `/obras/programacao`, `/obras/programacao/equipes`, `/obras/programacao/agenda` |
| Campo | Diário do dia · Tarefas | `/obras/diario`, `/obras/tarefas` |
| Ciclo do cliente | (as subabas que a tela já tem) | `/obras/ciclo/**` |
| Batimento de obras (selo "em teste") | — | **nova:** `/obras/batimento` |
| Painel gerencial | — | `/obras/painel` |

Item ativo do nível 2 é o que contém a rota atual; a ficha `/obras/obra/[id]` marca "Base". O componente atual
`app/obras/_ui/abas-obras.tsx` é substituído pela barra de dois níveis; o resto do layout não muda. No celular os dois níveis
rolam na horizontal, como a barra de hoje.

## 6. Classificação das OS da Programação (função pura, testada)

**Universo:** `obras_obra` com `modalidade = 'spot'` (nula conta como SPOT, como no resto do módulo) e
`etapa in ('definir','levantamento','andamento','paralisado')`.

**Definições** (hoje = data de São Paulo; `dur = duracao ?? 1`, mínimo 1):
- **Mesmos números da ficha:** `fim = fimCalc` de `derivar`, o **último dia do prazo, inclusivo: `inicio_plan + dur − 1`**
  (OS de 1 dia que começa em 05/12 termina em 05/12), a data que a ficha mostra como "Final calculado"; a OS está
  **vencida** quando `hoje > fim`, isto é, a partir do dia seguinte ao último dia (o mesmo dia em que `derivar` passa o
  atraso de zero). Assim o Quadro e a ficha aberta por "Abrir ficha" nunca se contradizem. (Atualizado em 03/12 com a
  decisão da B8: `docs/cliente/2026-12-03-decisao-b8-ultimo-dia.md`; antes o fim era `inicio_plan + dur`.)
- **Sem equipe** = `equipe` vazia ou, após normalizar (§7), um destes: `DEFINIR`, `MANFAC` sem número (atualizado na revisão
  final, 03/12), `PRESTADOR A CONTRATAR`, `OUTRO`,
  `PRESTADOR`, `PARCEIRO`. Os dois últimos ganham o selo "prestador sem nome".
- Coluna, nesta ordem de teste:
  1. **A programar** — sem equipe ou sem `inicio_plan`;
  2. **Reprogramar** — `etapa = 'paralisado'` ou `hoje > fim`;
  3. **Em execução** — `inicio_plan <= hoje`;
  4. **Programado** — o resto (início no futuro).
- Em Reprogramar: "venceu há N dias" com `N = hoje − fim` quando `hoje > fim`; paralisada com prazo ainda aberto mostra
  "prazo até dd/mm".
- **Obra grande** = `valor >= 10000` (constante única, `VALOR_OBRA_GRANDE`; escolha minha, o Jose não definiu outro corte).
- **Sem valor** = `valor` nulo ou 0.
- **Remarcações** = número de linhas de `obras_remarcacao` da OS.

Motivo do critério por datas: nas OS SPOT o `inicio_real` não é preenchido (conferido no banco em 02/12), então "começou" só
pode sair de `inicio_plan`.

## 7. Equipes: normalização e listas (só exibição)

Função pura `equipeCanonica(texto)`:
- Grafias de equipe Manfac viram `MANFAC - n` (sem zero à esquerda): `MANFAC-6`, `MANFAC- 6`, `MANFAC 6`, `Manfac - 3`,
  `MANFAC - 06` → `MANFAC - 6` / `MANFAC - 3`.
- Apelidos decididos pelo Jose em 02/12 (`docs/cliente/2026-12-02-gestao-spots-respostas-nomes-equipes.md`): `YURI ALAN` →
  `MANFAC - 20`; `JEAN` → `MANFAC - 17`; `PARCEIRO ANDERSON` → `ANDERSON CRUZ`. Os demais nomes de prestador aparecem como
  estão (caixa alta, espaços normalizados).
- Genéricos que contam como **sem equipe**: vazio, `DEFINIR`, `MANFAC` sem número (atualizado na revisão final, 03/12),
  `PRESTADOR A CONTRATAR`, `OUTRO`, `PRESTADOR`, `PARCEIRO`.
- **Equipe** = canônica começando com `MANFAC - `; **Prestador** = qualquer outro nome.
- Equipe inativa vem de `equipes.ativo = false` (comparando `equipes.codigo` canonizado): selo "cadastro: inativa" e, se
  tiver OS na Programação, "inativa com OS em campo" (tom neutro, sem julgamento).

## 8. As telas

**Barra de busca e filtros (componente único, nas quatro telas):**
- Busca única: loja, OS, equipe (canônica e original), prestador, responsável (chave e nome). Casa parcial, sem acento, sem
  caixa e sem pontuação ("manfac 23" acha `MANFAC - 23`).
- Período: Hoje · Esta semana · Próxima semana · Este mês · Intervalo (de/até). Semana = segunda a domingo. Filtra OS cujo
  intervalo `[inicio_plan, fim]` cruza o período; OS sem data só aparecem com período "Todos" (padrão).
- Cliente · Responsável · Equipe/prestador (com "sem equipe definida") · Etapa · Valor (Todos / ≥ R$ 10 mil / Sem valor).
- Atalhos com contagem: **Sem equipe** (laranja), Sem data, Vencidas, Remarcadas 2×+, Paralisadas.
- Estado no link (`?q=&periodo=&de=&ate=&cliente=&resp=&equipe=&etapa=&valor=&atalho=`) com `window.history.replaceState` (não `router.replace`, que
  relê o banco; atualizado na construção, 03/12), sem recarregar dados; "limpar filtros". No celular, os filtros secundários ficam em "Mais filtros".
- Filtragem no navegador sobre os dados já carregados (102 a ~450 linhas).

**Programação · Quadro (`/obras/programacao`):**
- Quatro colunas (§6) com nº de OS e soma em R$ no cabeçalho; cartões do maior valor para o menor; cartão: valor em destaque,
  OS, loja, cliente, equipe (canônica), responsável (círculo), início–fim; em Reprogramar, "venceu há N dias" e
  "remarcada N×"; obra grande em Reprogramar/A programar ganha destaque laranja; sem equipe ganha selo laranja.
- Interruptor **"Ocultar OS sem valor (N)"**, ligado por padrão (escolha minha); nunca oculta a coluna A programar; some
  quando o filtro de valor está ativo.
- Faixa no topo: "Em execução agora: R$ X em N OS" × "Esperando: R$ Y em M OS (reprogramar + a programar)".
- Caixa "Obras grandes paradas × equipes em obras pequenas": para cada obra grande em Reprogramar, a equipe dela e o que essa
  equipe tem em execução hoje (com valor), e a próxima programada.
- Clique no cartão abre painel lateral com os dados e o link "Abrir ficha" (`/obras/obra/[id]`).

**Programação · Equipes × obras (`/obras/programacao/equipes`):**
- Bloco no topo **"Sem equipe definida"** com as OS (valor, coluna, datas).
- Duas listas, **Equipes** e **Prestadores**, ordenadas por R$ (programado + execução). Por linha: em execução hoje (OS +
  valor), próximas programadas (até 3, com data), R$ total, reprogramar pendente.
- Equipe sem OS SPOT em execução hoje: se tiver atividade do Field hoje (§9), mostra **"Manutenção – OS XXX"**,
  **"Obra – OS XXX"** ou (atualizado na revisão final, 03/12) **"SPOT – OS XXX no Field"** (a primeira, e "+N" se houver
  mais); senão, **"ociosa hoje"** em laranja.
  Conta qualquer atividade de hoje que não esteja cancelada, inclusive já concluída (`done`/`reported`): a equipe trabalhou.
  "Ociosa" não se aplica a prestadores.
- (atualizado na construção, 03/12) A lista inclui equipes **sem OS**: as ativas do cadastro `equipes` e as com atividade do Field.
  Equipe inativa nunca é "ociosa hoje".
- (atualizado na revisão final, 03/12) O filtro de **Período** não esconde equipe sem OS (nem a linha de resumo das ociosas):
  com "Hoje", a equipe parada é justamente o que se procura. Os demais filtros (busca, cliente, responsável, equipe, etapa,
  valor, atalho) escondem a equipe que não tem OS que bata.

**Programação · Agenda (`/obras/programacao/agenda`):**
- Grade equipe × **14 dias corridos** a partir de hoje (sábado e domingo com fundo mais escuro; há OS SPOT com início em fim
  de semana). Linhas: equipes que têm algo no período, prestadores em grupo próprio e "Sem equipe definida" em grupo próprio.
- Célula: OS SPOT pelo intervalo `[início, fim]` **inclusive**, com o `fim` da ficha (atualizado na construção, 03/12), que é o último dia do prazo: OS de 1 dia ocupa 1 célula (atualizado em 03/12 com a decisão da B8) (cor por coluna do Quadro) e atividade do Field pelo dia agendado
  ("Manutenção – OS XXX" ou "Obra – OS XXX", listrado). Várias OS no mesmo dia mostram a de maior valor e "+N", sem cor de
  alerta, como no mockup v3: as GLP1 e Garantias vêm em lote (ex.: MANFAC - 13 com 10 OS em 05/12) e um vermelho de
  "conflito" pintaria a grade inteira.
- Filtros da barra valem aqui: com filtro, só aparecem as equipes com OS que batem, e as OS que não batem ficam apagadas.

**Batimento de obras (`/obras/batimento`, selo "em teste"):**
- Universo: carteira SPOT aberta (`modalidade` spot e `etapa` ≠ `faturado`, `cancelado`), agrupada por etapa na ordem do
  `CICLO`.
- Colunas: OS, Loja, Cliente, Equipe, Responsável, Início, Fim, Valor, Dias na etapa (`hoje − desde_etapa`), Remarcações,
  **Conferida** (quem e quando, na semana) e **Observação** (até 200 caracteres, com quem escreveu e quando; independente da
  conferência).
- Ordenação: Valor (padrão, decrescente), Início, Dias na etapa. Topo: "X de N conferidas esta semana" com barra; interruptor
  "Só não conferidas".
- Conferir/desconferir e editar a observação gravam na hora (§10); "semana" = segunda-feira (data de São Paulo) da semana atual.
  Na segunda seguinte tudo volta a "não conferida" (o histórico fica na tabela).
- Nota fixa: "em teste: se não ajudar, a tela sai".

## 9. Dados e leitura

Cada página é Server Component que lê e entrega ao componente cliente só o necessário:
- `obras_obra`: `id, os, loja, cliente, etapa, valor, equipe, pcm, inicio_plan, duracao, desde_etapa, modalidade`.
- `obras_remarcacao`: contagem por `obra_id` das OS do universo.
- `obras_pessoa` (área Obras): `chave, nome, iniciais`.
- `equipes`: `codigo, ativo` (leitor `lerEquipesCadastro`, devolve `{ ativas, inativas } | null`; atualizado na construção, 03/12). A RLS dessa tabela é a da Gestão de Frotas (`sofia_has_access()`), então quem só tem o Obras
  leria zero linhas: ler no servidor com service role **depois** de checar `obras_has_access()`, só essas duas colunas.
- **Field:** `activities` agendadas de hoje a hoje+13 (data de São Paulo), `archived` falso, status ≠ `canceled`, de técnicos
  cujo `technicians.name` começa com `MANFAC`. O vínculo com o hub é **`obras_obra.field_id = activities.order_id`** (o `os`
  do hub não serve: a sincronização troca pelo "OS Cliente" nas OS da DPSP). Cada atividade vira:
  - (atualizado na revisão final, 03/12) ligada a OS SPOT do hub → tipo `spot`, **"SPOT – OS XXX no Field"**: conta para
    "ociosa" em Equipes × obras (qualquer atividade de hoje que não esteja cancelada tira de "ociosa"; aparece a primeira, com
    "+N"), porque as datas do hub podem diferir das do Field e ignorá-la dava "ociosa hoje" falso; **a Agenda não a pinta**
    (a OS já aparece lá pelas datas do hub);
  - ligada a OS de modalidade `obra` → **"Obra – OS XXX"**;
  - sem vínculo → **"Manutenção – OS XXX"**, com `XXX = work_orders.field_identifier` (o mesmo XXX nos três tipos).
  Ao cliente vão só `{ equipeCanonica, dia, tipo: 'manutencao'|'obra'|'spot', os }`. Ler no servidor com service role depois de
  checar `obras_has_access()` (padrão das rotas do ciclo), selecionando só essas colunas. Medido em 03/12: 41 atividades
  ligadas ao hub e 236 sem vínculo nos próximos 14 dias.
- `obras_batimento_conferencia` da semana atual e `obras_batimento_nota` (§10).

## 10. Banco: duas tabelas novas (migration nova, `sdd-sql-obras-batimento.sql`)

Conferência e observação são independentes, como no mockup v3: a conferência vale pela semana; a observação é da obra e fica
até alguém trocar (ex.: "aguardando material"), com seu próprio autor e hora.

```
obras_batimento_conferencia (
  obra_id uuid not null references obras_obra(id) on delete cascade,
  semana date not null,               -- segunda-feira (São Paulo) da semana conferida
  conferido_por text not null,        -- e-mail do JWT, forçado por gatilho
  conferido_em timestamptz not null default now(),
  primary key (obra_id, semana)
)
obras_batimento_nota (
  obra_id uuid primary key references obras_obra(id) on delete cascade,
  texto text not null check (char_length(btrim(texto)) between 1 and 200),
  escrito_por text not null,          -- e-mail do JWT, forçado por gatilho
  escrito_em timestamptz not null default now()
)
```
- Conferir = insert; desconferir = delete da linha da semana; apagar a observação = delete da nota.
- RLS ligada nas duas: select, insert, update e delete para `obras_has_access()` (mesma régua das outras tabelas do Obras);
  `anon` sem nada.
- Gatilhos `before insert or update`: autor = e-mail do JWT (recusa se nulo) e hora = `now()`; o cliente não escolhe autor
  nem hora.
- Gravação pelo cliente Supabase com a sessão do usuário (sem service role), via Server Action com validação de entrada
  (uuid, observação ≤ 200).
- Seção 0 aborta se `obras_has_access()` ou `obras_obra` não existirem; bloco de verificação depois do commit com uma linha
  por invariante ("RESUMO: N/N OK"). Roteiro de teste com rollback no padrão de `docs/obras/2026-12-02-verificacao-ciclo-cliente.sql`.

## 11. Testes e verificação

- Funções puras com testes: classificação (§6, incluindo bordas: sem data, dur nula, paralisada com prazo aberto, prazo
  vencendo hoje, `hoje > fim`), `equipeCanonica` (todas as grafias e apelidos de §7), filtros (busca sem acento, período por sobreposição,
  atalhos), semana de São Paulo, manutenção × SPOT no Field.
- Componentes: Quadro (colunas, ordem por valor, interruptor), Equipes (ociosa × manutenção), Agenda ("+N" no mesmo dia), Batimento
  (ordenar, só não conferidas), barra de filtros (estado no link), navegação (item ativo por rota).
- `TZ=UTC npx jest app/obras app/api/obras __tests__/sql-obras __tests__/use-server-exports-async` verde e `npx tsc --noEmit -p .`.
  (Os testes de UI de `app/obras/obra/[id]/__tests__/` às vezes estouram 5 s na suíte inteira; dívida A40, pré-existente.)

## 12. Implantação

1. Jose aplica `sdd-sql-obras-batimento.sql` (e roda o roteiro de verificação) no projeto `iyytcavcgukfjnjjrerx`.
2. Push e Deploy.
3. Aviso ao COP: a barra mudou (nada mudou por dentro das telas existentes).

## 13. O que fica com o construtor

Nomes de arquivos e componentes, divisão em módulos puros, como montar a grade da Agenda, estilos finos (seguir o mockup v3),
mensagens de estado vazio, e a decisão RLS × service role na leitura do Field (§9), registrada no plano.

## 14. Escolhas minhas (para o Jose conferir)

1. Obra grande a partir de R$ 10 mil; OS sem valor ocultas por padrão no Quadro.
2. Telas novas só mostram; programar continua na ficha.
3. Rotas de hoje não mudam; telas novas em `/obras/programacao/**` e `/obras/batimento`.
4. Normalização de equipe só na exibição; faxina dos textos nas OS fica para depois.
5. Agenda de 14 dias corridos, com fim de semana; várias OS no mesmo dia mostram "+N", sem vermelho de conflito (como no v3).
6. "Conferida" vale por semana (segunda a domingo) e qualquer usuário do Obras pode conferir e desconferir; a observação é
   independente e fica até ser trocada.
7. Atividade do Field de técnico MANFAC: sem vínculo com o hub = "Manutenção – OS XXX"; ligada a OS de OBRA = "Obra – OS XXX";
   ligada a OS SPOT do hub = "SPOT – OS XXX no Field", só em Equipes × obras (atualizado na revisão final, 03/12; ver §9);
   qualquer atividade de hoje que não esteja cancelada tira a equipe de "ociosa".
8. Fim e vencimento iguais aos da ficha (`fimCalc` de `derivar`), para as telas não se contradizerem. O fim é o último dia
   do prazo, inclusivo (`início + duração − 1`); vencida a partir do dia seguinte (atualizado em 03/12 com a decisão da B8).
9. O selo de equipe inativa lê `equipes` no servidor com service role, depois de checar o acesso ao Obras (a RLS dela é a da
   Gestão de Frotas).

## 15. Revisão do construtor (03/12/2026)

Seis perguntas, todas resolvidas acima sem voltar ao Jose: observação × conferência (§10, duas tabelas), vínculo do Field pelo
`field_id` (§9), fim igual à ficha (§6), "+N" no lugar de conflito (§8), leitura de `equipes` (§9) e atividade concluída
conta como trabalho (§8).
