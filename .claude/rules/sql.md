---
paths:
  - "*.sql"
  - "**/*.sql"
---

# Regras para SQL e migrations

## Não existe CLI de migration. É tudo manual.

Cada mudança de schema vira um arquivo `sdd-sql-*.sql` na raiz que **alguém roda à mão**.
Consequência que já mordeu de verdade: **código mergeado ≠ schema aplicado.** Antes de concluir
que um bug é de código, verifique se o SQL correspondente rodou em produção.

Em 2026-08-09 o `master` tinha um mês de código não deployado dependendo de dois SQLs que
ninguém havia rodado: `sdd-sql-v04.sql` e `sdd-sql-track-b.sql`. Subir naquele estado quebraria a
criação de checklist e a tela de veículos. Ambos foram aplicados na mesma data.

**Antes de qualquer deploy, confira coluna por coluna no banco.** O arquivo estar no repositório
não significa absolutamente nada.

## Como aplicar

Projeto de produção: **`iyytcavcgukfjnjjrerx`** (org `wqgsiumpnccxqmnqhpin`, nome
"jose.guilherme@manfac.com.br's Project", região `us-east-1`, Postgres 17). **Confirme o
ref antes de escrever** — há mais de um projeto visível na conta.

**Troubleshooting do MCP do Supabase (OAuth):** o consentimento deixa escolher a quais
projetos o app tem acesso, e é fácil conceder sem incluir o projeto certo. Sintoma:
`list_organizations` responde, mas `list_projects` volta `{"projects":[]}` e qualquer
chamada ao ref dá "You do not have permission to perform this action". Correção: revogar
o grant em Dashboard → perfil → OAuth Apps e reconectar marcando o projeto. **Teste de
sanidade: `list_projects` tem que listar `iyytcavcgukfjnjjrerx` antes de qualquer
escrita.**

Caminho que funciona quando o OAuth do MCP falha (Personal Access Token + Management
API), sem o Claude ver o valor:

```bash
TOKEN=$(tr -d '\r\n' < /c/Users/joao-/.supabase-pat)
curl -s -X POST "https://api.supabase.com/v1/projects/iyytcavcgukfjnjjrerx/database/query" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"query":"select 1"}'
```

Isso roda como `postgres` — **acima da RLS**. Poder de aplicar migration e de estragar.

O PAT é gerado pelo João em Dashboard → Account → Access Tokens e gravado em
`C:\Users\joao-\.supabase-pat` por um PowerShell dele. **Nunca pelo `!` do chat**, que traz o
valor para o contexto. Ele expira: `401` significa token vencido, não código errado.

> ⚠️ **O `Set-Content` com argumentos invertidos cria um arquivo cujo NOME é o token.** Aconteceu
> duas vezes em 20/09/2026. Se acontecer, o token tem que ser revogado — o valor vaza para
> qualquer listagem de diretório. Use `-Path` e `-Value` nomeados, ou o script que pede o valor
> por `Read-Host`.

Duas notas de ambiente: **não há Python na máquina** — para formatar JSON, use `node -e`.
E o `/tmp` do Git Bash **não é** o `/tmp` do Windows: grave arquivos temporários no
scratchpad da sessão.

## Escreva a migration para ser conferível

Todo `sdd-sql-*.sql` deste projeto segue o padrão, e SQL novo deve seguir também:

1. `begin;` … `commit;` — nada pela metade.
2. Uma **seção 0** que aborta a transação se um pré-requisito não estiver aplicado.
3. Um **bloco de verificação depois do commit**, que devolve uma linha por invariante com `OK` ou
   `*** FALHOU ***`. É isso que torna a aplicação auditável: a de motivos de remarcação devolve
   18 linhas, e qualquer `FALHOU` é motivo para parar e não deployar.

Escrever a verificação custa 20 minutos e é o que permite aplicar em produção sem medo.

## Duas armadilhas de PL/pgSQL que já morderam aqui

### 1. Guarda de autorização falha ABERTO com NULL

```sql
if not minha_funcao() then raise exception '...'; end if;
```

**Não dispara** se a função devolver `NULL` — `NULL in (...)` é `NULL`, e `not NULL` é `NULL`.
A RLS não expõe isso porque policy trata `NULL` como negado; a guarda imperativa, não.

Toda função de autorização daqui tem que devolver `true`/`false`. `exists(...)` já garante;
`in (lista)` precisa de `coalesce(..., false)`. Onde a comparação for explícita, use
`is not true` em vez de `not`.

### 2. Trigger compartilhada por tabelas de colunas diferentes

```sql
if TG_TABLE_NAME = 'equipes' and new.ativo is distinct from old.ativo then
```

Isso é **uma** expressão SQL: `new.ativo` é resolvido contra o registro real quando ela executa, e
o `and` **não protege**. Numa tabela sem a coluna, levanta `42703 record "new" has no field`.

O teste de tabela tem que ser um `if` **externo**, com o campo aninhado dentro.

> Esse bug passou por dois code reviews e um `/security-review` sem ser visto, e só apareceu na
> primeira escrita real. **SQL só é verificado de verdade rodando.**

## Os triggers do Sofia bloqueiam até a service role

Os `trg_bloquear_*` são `security definer` e disparam para **qualquer** role, inclusive
`postgres` e `service_role`. Pelo SQL Editor ou pela Management API, `auth.jwt()` é NULL e
`sofia_is_admin()` é false — então editar à mão as colunas guardadas falha com
"Apenas administradores..." (depois de `sdd-sql-sofia-gestor-frotas.sql`: "Apenas
administradores ou gestores de frotas...", guarda `sofia_pode_gerir() is not true`; a limitação
continua igual).

Contorno: `alter table ... disable trigger`, corrigir, **reabilitar**. Não esqueça de reabilitar.

## `sdd-sql-admin-usuarios.sql` PARTE 2 — já aplicada, histórico da ordem

**PARTE 2** dropa `authenticated full access` de `hub_system_access`, deixando só
`authenticated read`. **Já foi aplicada** — medido em 20/09/2026, confirmado na tabela de
migrations abaixo. Registro do porquê da ordem importava, não instrução pendente: até o
deploy do código que escreve por service role (`alternarAcessoAction` em
`app/admin/_actions.ts`), essa tabela dependia da policy antiga para o toggle de
`/admin/acessos` funcionar — rodar a PARTE 2 antes teria quebrado esse toggle com "Erro ao
atualizar acesso". O script é idempotente: reaplicar o arquivo inteiro é seguro.

## Estado das migrations em produção

Conferido no banco em **20/09/2026**. Atualize esta tabela no mesmo commit em que aplicar uma.

| Arquivo | Estado |
|---|---|
| `passo1`–`passo4`, `v03`, `audit-log`, `autorizacao`, `feedback-cliente`, `conversor-os` | aplicados (o app do Conversor saiu do hub em 14/10/2026; a tabela `conversor_os_imports` e o arquivo `.sql` permanecem) |
| `v04` | aplicado por inteiro; o índice `veiculos_equipe_ativo_uniq` entrou em 2026-08-10 |
| `track-b` | aplicado |
| `track-c-integridade` | aplicado em 2026-08-10 |
| `admin-usuarios` PARTE 1 | aplicado em 2026-08-07 |
| `admin-usuarios` PARTE 2 | **aplicado.** Medido em 20/09/2026: `hub_system_access` tem apenas a policy `authenticated read` (SELECT), ou seja `authenticated full access` já foi dropada. O `AGENTS.md` se contradizia sobre isto até 20/09 |
| `v04-seguranca` | aplicado em 2026-08-10 (migration `v04_seguranca_rls_sofia`), na versão que lê `hub_user_roles`. **Não rode cópia antiga** — a antiga trazia três e-mails fixos que hoje contradiriam o banco |
| `obras-v0` | aplicado em 2026-09-10. 5 tabelas `obras_*`, bucket `obras-fotos` e 3 policies de storage. A seção 7 passou sem o erro de ownership que o runbook previa |
| `obras-fonte` | aplicado em 2026-09-14 (frente **D1 do Duda**, commit `1c23dd3`). Coluna `fonte` nullable, sem default, com o check `obras_obra_fonte_check` aceitando só `'field'` |
| `obras-field-reconciliacao` | aplicado em 2026-09-14 (frente **D2 do Duda**). Colunas `field_id`, `field_ausente_desde` e `field_ausente_em`; índice `obras_obra_field_id_unico` (parcial); checks `obras_obra_field_id_nao_vazio` e `obras_obra_alerta_field_tem_suspeita` |
| `obras-sync-execucao` | aplicado em 2026-09-14 (frente **D3 do Duda**), função `obras_iniciar_sync_execucao`; os dois jobs de cron (arquivo `sdd-sql-obras-cron-jobs.sql`) entraram em 2026-09-16 |
| `obras-relatorio-diario-cron` | aplicado em 2026-10-09 (4/4 OK): job `obras-relatorio-diario` (`1 11 * * *` = 08:01 BRT) → `POST /api/obras/relatorio-diario`, arquivo `sdd-sql-obras-relatorio-diario-cron.sql` |
| `obras-historico` | **aplicado em 2026-09-20.** Tabela `obras_historico` + RPC `obras_aplicar_alteracao` |
| `obras-motivos-remarcacao` | **aplicado em 2026-09-20.** RPC `obras_remarcar_inicio`, colunas `detalhe` e `registrado_por` em `obras_remarcacao`. Verificação devolveu 18 linhas, todas `OK` |
| `obras-desfazer-diario-atomico` | **aplicado em 2026-09-21.** RPC `obras_desfazer_diario` (security invoker, depende da RLS `obras access`). Verificação 3/3 `OK`; testada com rollback: sem acesso levanta e não apaga, dia sem diário preserva a tarefa, com acesso apaga diário e tarefa aberta e preserva a respondida |
| `hub-comunicados` | **aplicado em 2026-09-22.** Tabelas `hub_comunicados` e `hub_comunicados_lidos` + função `hub_tem_acesso_sistema(slug)`. Verificação 12/12 `OK`; teste de RLS (`sdd-sql-hub-comunicados-teste-rls.sql`) 13/13 `OK` com rollback confirmado (0 linhas depois). Escrita só pelo PAT/service role |
| `obras-cancelamento` | **aplicado em 2026-09-23** (aprovado pelo João; revisão independente sem bloqueante). Etapa `cancelado` no CHECK, 5 colunas `cancelado_*`, CHECK `obras_obra_cancelamento_coerente`, trigger `obras_obra_transicao_cancelamento`, bloco `Cancelamento` no histórico, RPC `obras_aplicar_alteracao` com as 5 colunas. Verificação 11/11 `OK`; teste de comportamento 11/11 `OK`, nada gravado (0 canceladas, 0 histórico). Rollback: restaurar a RPC ANTES de dropar colunas |
| `obras-cliente` | **aplicado em 2026-09-30** (autorizado pelo João; revisão independente sem bloqueante). Coluna `obras_obra.cliente text` (nullable, sem default, sem índice), preenchida pela sync a partir do Field (`GET /customers/:id`). Verificação 6/6 `OK` (RLS e policy `obras access` inalteradas, sem GRANT de coluna). Rollback: `alter table public.obras_obra drop column if exists cliente` — só depois de reverter o código que faz select dela |
| `perf-rls-initplan` | **aplicado em 2026-10-07** (autorizado pelo João; revisão independente sem bloqueante). 32 `ALTER POLICY` (11 `obras_*`, 3 `obras fotos*` em storage.objects, 18 `sofia access`): funções de acesso e `auth.jwt()` embrulhadas em `(select ...)` para avaliar uma vez por consulta. Texto conferido 32/32 contra produção logo antes de aplicar; verificação 5/5 `OK`; contagens por perfil (obras, sofia, sem acesso, admin) idênticas antes/depois; `select * from obras_historico` como usuário: 148 ms → 1,5 ms. Rollback: `sdd-sql-perf-rls-initplan-ROLLBACK.sql`. Cockpit (`dashboard_manutencao_has_access`) e `hub_comunicados*` ficaram de fora |
| Fornecedores `001`–`006` (repo `fornecedores`, `supabase/hub-install/`, branch `feat/reenvio` `302f4f5`) | **aplicado em 2026-10-10** (autorizado pelo João). Tabelas `frn_*`, funções, bucket `fornecedores-anexos` (privado). Verificação 001 6/6, 002 7/7, 003 4/4, 004 6/6, 005 12/12, 006 2/2 `OK`. A 006 carregou **1.226** fornecedores do catálogo Omie (origem `carga_inicial`, homologados) e **não roda de novo**. **`007` (cron de pagamentos) NÃO aplicado** — espera as chaves do Omie |
| Fornecedores `008_frn_proposta_opcional.sql` (PR fornecedores #4) | **aplicado em 2026-10-12** pelo João. Recria `frn_enviar_contrato` sem exigir a proposta comercial (pedido do cliente). Verificação 2/2 `OK` |
| Fornecedores `009`–`012` (repo `fornecedores`, `supabase/hub-install/`, branch `feat/melhorias` `58d073b`) | **aplicado em 2026-10-14** (madrugada; autorizado pelo João; revisão independente da Frente A aprovada, com rerrevisão; roteiro `docs/fornecedores/roteiro-aplicacao-009-012.md` revisado). Condições versionadas (`frn_condicoes_versoes`, 12 v1 `seed 009`), papel `configurador`, aprovação em ordem Eduardo → José (`frn_ct_ordem` **NOT VALID** de propósito, D1), modelo de contrato versionado (`frn_modelos_contrato`, v1 `seed 011`) e registro de e-mails (`frn_avisos`, sem grant, policy `using (false)`). Aplicado do blob LF (`git show`). Verificação 009 12/12, 010 6/6, 011 6/6, 012 4/4 `OK`; Pós 2 22/22 `OK`; foto antes = depois (10 tabelas): no CT-0001 só `condicao_versao = 1`. Registro: `docs/fornecedores/revisao-banco-melhorias-{antes,depois}.json`. Rollback: `supabase/rollback/009-012-ROLLBACK.sql` (não apaga dado; **trava M1** aborta se o app novo já foi usado). **Nunca reaplicar 001–008 sem 009–012 logo em seguida:** a `005` recria `frn_dias_pagamento(text,int)` e os corpos que leem o catálogo atual, desfazendo a leitura pela versão pinada |
| Financeiro `023` e `024` (repo `financeiro`, `supabase/hub-install/`, branch `integracao/reenvio` `a64753e`) | **aplicado em 2026-10-10.** Antes de aplicar, conferido que nenhuma tabela/função criada já existia. 023 (`fin_solicitacao_integracoes` + `fin_criar_solicitacao_integrada`) não tem bloco de verificação próprio; 024 15/15 `OK` (`fin_solicitacoes` intacta). **`025` (cron Omie) NÃO aplicado.** Atenção: aplicado a partir de PRs ainda abertos — merge #1→#2→#3 na `main` do financeiro |
| `retencao-historicos` | **aplicado em 2026-10-21** pelo Jose Guilherme no SQL Editor (o MCP cancelava escrita), após revisão independente aprovada com ajustes. Função `hub_limpar_historicos_execucao()` (sem security definer; execute revogado de public/anon/authenticated/service_role) + job `hub-limpar-historicos-execucao` `41 7 * * *`. Mantém 14 dias de `cron.job_run_details` e 30 dias de `sync_runs`/`obras_sync_execucao`; nunca apaga a última rodada terminada por recurso, execução `rodando` nem a marca d'água de obras. 1ª limpeza de `sync_runs` em lotes de 500/30 s por job temporário `hub-limpeza-inicial-sync-runs` (se desagenda sozinho) porque o `SyncFreshnessBadge` assina `sync_runs` com `event "*"`. Verificação 9/9 `OK`. `extrato_chamados` fica em 30 dias (pedido do cliente). Contexto: alerta de Disk IO de 20/10 e upgrade Nano → Micro em 21/10 |
| `sofia-gestor-frotas` | **aplicado em 2026-10-28** via PAT (autorizado por escrito pelo João), verificação 18/18 `OK` e teste 37/37 `OK`; `sofia_gestores`: igor.jesus@manfac.com.br concedido em 30/10/2026 (autorizado por escrito pelo João; `sofia_pode_gerir()` = true com a sessão dele). Tabela `sofia_gestores` (sem policy, sem grant para anon/authenticated; service_role com SELECT/INSERT/DELETE), função `sofia_pode_gerir()`, os 2 corpos de trigger `sofia_bloquear_*_nao_admin` e `excluir_multas_em_massa` com a guarda trocada para `sofia_pode_gerir() is not true`. Verificação 18/18 `OK`; depois `sdd-sql-sofia-gestor-frotas-teste.sql` (JWT forjado, rollback forçado) 37/37 `OK`. **Aplicar ANTES do deploy do app** (o app chama a RPC; sem ela nega até para admin). Rollback no fim do arquivo: reverter o app antes |
| `sofia-correcoes-f1-f3` | **aplicado em 2026-10-28** via PAT (autorizado por escrito pelo João), verificação 12/12 `OK` e teste 35/35 `OK`. **Depende de `sofia-gestor-frotas`** (a seção 0 aborta sem `sofia_pode_gerir()`). 3 funções **security invoker** guardadas por `sofia_pode_gerir() is not true`, todas gravando antes/depois em `audit_log.dados`: `corrigir_km_atomico` (trava veículo → lançamento, recalcula `veiculos.km_atual` = maior lançamento), `corrigir_abastecimento` (não mexe em `km_atual`) e `editar_equipe_atomico` (código e motorista; trava veículos → equipe → motoristas; nunca escreve `veiculos`). Nenhuma tabela, coluna, trigger ou policy muda. Verificação 12/12 `OK`; depois `sdd-sql-sofia-correcoes-f1-f3-teste.sql` (JWT forjado, rollback forçado) 35/35 `OK`. Ordem: gestor (+teste) → este (+teste) → deploy. Rollback: reverter o app, depois dropar as 3 funções (o `audit_log` fica) |
| `revisoes-pecas-trocadas` | **aplicado em 2026-10-28** via PAT (autorizado por escrito pelo João), verificação 4/4 `OK`. Coluna `revisoes.pecas_trocadas text` nullable |
| revoke em `audit_log` (sem arquivo, uma linha) | **aplicado em 2026-10-28**: `revoke update, delete on public.audit_log from authenticated`. Sobram INSERT, SELECT, REFERENCES, TRIGGER e TRUNCATE (TRUNCATE não é alcançável pelo PostgREST) |
| `sofia-extratos` | **aplicado em 2026-10-29** via PAT (autorizado por escrito pelo João), verificação 24/24 `OK` e teste 42/42 `OK` em produção (tabelas vazias depois do teste). Escrito em 28/10/2026, branch `feat/frotas-extratos-backend`. **Depende de `sofia-gestor-frotas` e do Financeiro 001/002** (`fin_papeis`, `financeiro_tem_papel`) — a seção 0 aborta sem eles. 5 tabelas só-inserção (`sofia_extrato_ligacoes` cartão/tag→equipe com `vigente_desde`, `sofia_equipe_centro_custo` com `vigente_desde`, `sofia_extrato_envios`, `sofia_extrato_linhas` unique `(plataforma, codigo_transacao)`, `sofia_extrato_saldos`); policies `sofia_extrato_ler` (`sofia_has_access`) e `sofia_extrato_gravar` (`sofia_pode_gerir` + carimbo = e-mail do JWT), **sem UPDATE/DELETE para authenticated nem service_role**. View `sofia_extrato_consumo` (invoker) resolve equipe/CC na data de uso e dá `motivo_sem_centro_custo`; RPC invoker `sofia_registrar_extrato` (ON CONFLICT DO NOTHING); views do financeiro `sofia_extrato_consumo_financeiro`/`sofia_extrato_saldos_financeiro` sobre funções definer guardadas por `sofia_extrato_pode_ler()` (financeiro/diretor/gestor/admin). Rodado só em PGlite local com stubs: verificação 24/24, reaplicação 24/24, `sdd-sql-sofia-extratos-teste.sql` 42/42. Rollback no fim do arquivo (apaga os extratos — exportar antes) |
| `sofia-extratos-d3` | **aplicado em 2026-10-29** via PAT (autorizado por escrito pelo João), verificação 8/8 `OK` e teste 10/10 `OK` em produção (tabelas vazias depois). Escrito em 29/10/2026, branch `feat/frotas-d3-encerrar-ligacao`. Depende de `sofia-extratos` (seção 0 aborta sem ele). Única mudança: `sofia_extrato_ligacoes.equipe_id` aceita NULL (= ligação encerrada na `vigente_desde`; a view `sofia_extrato_consumo` já dá `sem_equipe`). Policies, grants e só-inserção inalterados. PGlite local: verificação 8/8, reaplicação 8/8, `sdd-sql-sofia-extratos-d3-teste.sql` 10/10. **SQL antes do deploy do app.** Rollback (`set not null`) só volta se não houver linha com `equipe_id` nulo |
| `sofia-cc-rateio` (`sdd-sql-sofia-cc-rateio.sql` + `-teste.sql`, branch `feat/frotas-cc-rateio`) | **aplicado em 2026-12-16** via MCP do Supabase (autorizado pelo Jose Guilherme na conversa; o João não revisou), verificação 22/22 `OK`; contagem e soma da view iguais antes/depois (2.630 linhas, R$ 121.089,44). O `-teste.sql` NÃO foi rodado em produção (insere em `auth.users`, banco compartilhado); rodou só no PGlite, 23/23. Escrito em 16/12/2026, pedido do financeiro. Rateio de equipe em vários centros de custo: colunas `lote`/`ordem`/`percentual` em `sofia_equipe_centro_custo` (default = 1 parte, 100%; continua só inserção), trigger por comando que recusa lote ≠ 100%, `sofia_extrato_consumo` com uma linha por parte (+`rateio_parte`, `rateio_partes`, `rateio_percentual`, `valor_transacao` no fim) e `sofia_extrato_consumo_ler()`/view do financeiro recriadas com essas colunas e `arquivo_nome`. **Depende** de `sofia-extratos` e `-d3` (seção 0). Só em PGlite local com stubs: verificação 22/22 (e reaplicação 22/22), teste 23/23, testes antigos dos extratos 42/42 e 10/10 depois dele. **SQL antes do deploy** (o app novo grava as colunas novas; o antigo segue funcionando). Aplicar só com autorização escrita do João. Rollback no fim do arquivo, com trava se já houver rateio cadastrado |
| `sofia-alertas-cron` (`sdd-sql-sofia-alertas-cron.sql`) | **NÃO APLICADO** (escrito em 30/10/2026, branch `feat/frotas-email-diario`). Só o job `sofia-alertas-diarios` (`1 10 * * 1-5` = 07:01 BRT, seg–sex) → `POST /api/frotas/alertas-diarios`; sem tabela nem função. **Antes:** `SOFIA_ALERTAS_SECRET` no EasyPanel + Deploy, e o mesmo valor no Vault. Verificação 5/5 `OK`. Aplicar só com autorização escrita do João. Rollback: `cron.unschedule('sofia-alertas-diarios')` |
| `obras-enviar-faturamento` | **APLICADO** (constatado em 16/12/2026; a saída da verificação não foi conferida). Escrito em 22/10/2026, branch `enviar-para-faturamento`. 4 colunas `fat_enviado_*` em `obras_obra`, RPCs `obras_enviar_para_faturamento` (authenticated) e `obras_devolver_faturamento` (só service_role) e gatilho `obras_obra_cancelar_envio_faturamento`. Não mexe em `obras_aplicar_alteracao`. Constatação de 16/12/2026, só leitura no catálogo de produção: as duas RPCs, a função de gatilho `obras_obra_cancelar_envio_faturamento` e as colunas `fat_enviado_em/por/obs/etapa_anterior` existem. A verificação do arquivo tem 10 linhas |
| `obras-diario-autoria` | **aplicado em 2026-10-27** (autorizado pelo João; revisão independente sem bloqueante), via PAT, verificação 7/7 `OK`. Colunas `registrado_por_email text` e `atualizado_em timestamptz` em `obras_diario` (nullable, sem default). Aplicar ANTES do deploy (o upsert do diário grava as duas) e conferir a verificação 7/7 `OK`. Rollback: `drop column` das duas, só depois de reverter o código |
| `obras-modalidade-obra` (`sdd-sql-obras-modalidade-obra.sql`) | **aplicado em 2026-10-29** pelo José. 10 tabelas/RLS do cronograma e diário da OBRA, `obras_obra.modalidade` e demais colunas; conferido: 28 atividades, 10 feriados, 3 OBRAs |
| `obras-modalidade-obra-2` (`sdd-sql-obras-modalidade-obra-2.sql`) | **aplicado em 2026-10-29** pelo José. Teste de comportamento 33/34 — o caso 26 falhava só pelo texto esperado (`t/f` × `true/false`), corrigido; conferido no banco: RPC com `modalidade`, 13 triggers, 4 policies de storage. Recria `obras_aplicar_alteracao` com `modalidade` (guarda md5), guardas de engenheiro/admin, fotos do RDO imutáveis no storage, caminhos canônicos. Sem ele "Tornar OBRA"/"Voltar para SPOT" falha |
| `obras-leva1` (`sdd-sql-obras-leva1.sql`) | **aplicado em 2026-10-30** pelo José, verificação 18/18 `OK`; conferido no banco: colunas novas, `obras_atividade_status_hist` com RLS, backfill = 4 linhas. `obras_atividade.inicio_fixo`, `obras_atividade_exec.dias_restantes`, `obras_rdo.clima_manha`/`clima_tarde` (máquina de estados do RDO recriada com as duas), tabela só-inserção `obras_atividade_status_hist` (com JWT exige engenheiro/admin). Teste de comportamento: `docs/obras/2026-10-30-verificacao-obras-leva1.sql` (rollback). Rollback: reverter o app, depois dropar a tabela e as colunas |
| `obras-leva1b` (`sdd-sql-obras-leva1b.sql`) | **aplicado em 2026-10-31** pelo José, teste 11/11 OK. `obras_atividade.ordem`/`etapa_ordem` (backfill com o trigger de imutabilidade desligado só no UPDATE, religado na mesma transação — conferido ligado), `obras_rdo.sem_impedimento` + `obras_rdo_estado` com a coluna |
| `obras-leva2` (`sdd-sql-obras-leva2.sql`) | **aplicado em 2026-10-31** pelo José, verificação 34/34 OK. `obras_registro` (24 h autor/admin, criado_em forçado), `obras_envio` tipos ata/imediata + `registro_id`, `obras_envio_autor` só no INSERT, `obras_obra.peso_avanco`, `obras_feriado.obra_id` |
| `obras-leva3` (`sdd-sql-obras-leva3.sql`) | **aplicado em 2026-10-31** pelo José, verificação 67/67 OK. `obras_restricao`, `obras_plano_semana`/`obras_plano_item` + rpc `obras_fechar_plano`, `obras_semanal` (conteudo congelado no validado), envio tipo semanal + `semanal_id`, trigger `obras_envio_vinculo_obra` |
| `obras-leva4` (`sdd-sql-obras-leva4.sql`) | **aplicado em 2026-10-31** pelo José, verificação 63/63 OK. `obras_relatorio` (mensal/fase/entrega, conteudo congelado), envio tipos mensal/fase/entrega exigem `relatorio_id` (mesma obra e tipo; FK sem set null — envio feito não se apaga) |
| `obras-leva5` (`sdd-sql-obras-leva5.sql`) | **aplicado em 2026-10-31** pelo José (verificação `docs/obras/2026-10-31-verificacao-obras-leva5.sql`). Portal do cliente: `obras_portal_acesso`, `obras_portal_codigo`, `obras_portal_sessao` (hash), rpc `obras_portal_emitir_codigo`; documentos e mensagens do portal; situação/analista |
| `obras-financeiro-a` (`sdd-sql-obras-financeiro-a.sql`) | **aplicado em 2026-10-31** pelo José, depois da leva5 (verificação `docs/obras/2026-10-31-verificacao-obras-financeiro-a.sql`). `obras_obra.obra_pai_id` (OS filha), `obras_pode_ver_valores`, leituras security definer `obras_fin_compras`/`obras_fin_fornecedores`/`obras_fin_notas`, `obras_restricao.cmp_pedido_id` + `obras_restricao_pedidos` (sem valores). Nenhuma escrita em `cmp_*`/`fin_*`/`frn_*` |
| `obras-financeiro-bc` (`sdd-sql-obras-financeiro-bc.sql`) | **aplicado em 2026-11-01** pelo José, depois de Financeiro 044, Compras 016 e Fornecedores 013; teste 114/114 OK em produção; conferido no banco (tabelas, colunas e funções). **Depende** da Fase A, do Financeiro `044_fin_obra_vinculos.sql`, do Compras `016_cmp_locacao_periodo.sql` e do Fornecedores `013_frn_obra_preaprovacao.sql` (a seção 0 aborta sem eles). Tabelas `obras_cliente_pessoa` (só admin grava), `obras_medicao_cliente` (engenheiro da obra/mãe ou admin; número por OS; soma não recusada ≤ 100% com a OS travada; aprovada final), `obras_locacao_estado` (pedido de locação da mesma obra); ajudante `obras_engenheiro_ou_admin_mae`; leituras `obras_fin_vinculos`, `obras_fin_caixinha_sem_obra`, `obras_fin_locacoes`, `obras_fin_medicoes_fornecedor_atrasadas`; `obras_fin_notas` (+`medicao_ids`), `obras_fin_fornecedores` (obra da medição, +`contrato_da_obra`) e `obras_fin_compras` (+`fornecedor_documento`) recriadas; `obras_fin_vinculos` com `fornecedor_documento`; guarda `obras_obra_valor_guarda`; medição com nota não muda %/valor, não sai de aprovada nem é recusada. Verificação 24/24 e teste `docs/obras/2026-11-01-verificacao-obras-financeiro-bc.sql` 114/114 só em PGlite local com o DDL de produção copiado (stubs); reaplicação idempotente conferida. SQL antes do deploy do app |
| `obras-leva6` (`sdd-sql-obras-leva6.sql`) | **aplicado em 2026-11-01** pelo José, depois da financeiro-bc; teste 94/94 OK em produção; conferido no banco. Mapa da obra: `obras_mapa`, `obras_ambiente`, `obras_ponto_foto` (numero por obra atribuído no banco), `obras_ambiente_atividade`; `obras_rdo_foto.ambiente_id/ponto_id/atividade_numero` e `obras_impedimento.ambiente_id` (mesma obra, trigger; vínculos da foto congelam com o RDO validado); planta em `<obra>/mapa/<uuid>.(jpg|jpeg|png|webp)` só engenheiro/admin. Depende da leva5 (seção 0). Verificação 20/20 e teste `docs/obras/2026-11-01-verificacao-obras-leva6.sql` 94/94 OK só em PGlite local com stubs. **SQL antes do deploy do app** |
| `obras-leva6b` (`sdd-sql-obras-leva6b.sql`) | **APLICADO** (escrito em 01/11/2026, branch `feat/obras-leva6b-sql`; **conferido em produção em 03/11/2026**: os 8 corpos de função batem byte a byte com o arquivo depois de normalizar CRLF; tabelas e colunas existem). Planta de faseamento: `obras_obra.coordenador_email` (na guarda só-admin `obras_obra_parametros_guarda`, recriada), `obras_pode_fasear(uuid)` (definer, fechada; engenheiro/admin ou coordenador, NULL/vazio nunca passa), `obras_fase` (numero por obra no banco) e `obras_fase_revisao` (revisao = max+1 no banco; um rascunho por fase; emitida imutável, não volta nem se apaga; na emissão o trigger congela retrato da trava, planta do mapa (`planta_path/largura/altura`) e `fase_nome/fase_numero`; camadas jsonb ≤ 300 itens, coordenadas 0–1, ≤ 256 KiB; regras ≤ 12 × 200; carimbo ≤ 20 chaves de ≤ 40, ≤ 8 KiB; validadores sem execute para anon), rpc `obras_emitir_fase_revisao(uuid)`; `obras_envio` tipo `faseamento` + `fase_revisao_id` (mesma obra, revisão emitida; FK on delete cascade), `obras_envio_vinculo_obra` e `obras_envio_guarda` recriados (coordenador registra envio faseamento). Depende da leva6 (seção 0). Verificação 23/23 e teste `docs/obras/2026-11-01-verificacao-obras-leva6b.sql` 86/86 OK só em PGlite local com stubs; reaplicação idempotente e rollback (bloco comentado no fim, com os corpos de produção) conferidos. SQL antes do deploy do app |
| `obras-material` (`sdd-sql-obras-material.sql`) | **aplicado em 2026-11-03** pelo José, depois do Compras `017_cmp_obras_restricao.sql`; conferido no banco no mesmo dia: os 6 corpos de função (4 do hub + guarda e `cmp_criar_solicitacao` do 017) idênticos aos arquivos, coluna `cmp_solicitacoes.obras_restricao_id`, tabela, 3 policies e 4 triggers no lugar (escrito em 03/11/2026, branch `feat/obras-material-antecipado`). Material antecipado: `obras_material_resposta` (só o "não precisa"; unique obra+atividade; RLS select/insert/delete por `obras_has_access()`, sem update), `obras_compras_prazos()` (definer, devolve `prazos`/`expediente` vigentes de `cmp_configuracoes`), `obras_restricao_compras(uuid)` (definer, solicitações ligadas pela origem, sem valores) e a trava `obras_restricao_compra_ativa_guarda` em `obras_restricao` (before delete / update of tipo). **Depende do Compras `017`** (coluna `cmp_solicitacoes.obras_restricao_id`; a seção 0 exige): aplicar o 017 primeiro. Verificação 11/11 e teste `docs/obras/2026-11-03-verificacao-obras-material.sql` 34/34 OK **só em PGlite local**. Ordem: Compras 017 → este SQL → app do Compras → app do hub |
| `obras-faturamento` (`sdd-sql-obras-faturamento.sql`) | **EM USO pelo Financeiro (aplicado em produção)**: `obras_marcar_faturada`/`obras_desmarcar_faturada` existem e o Financeiro as chama. O cabeçalho do arquivo ainda diz "NÃO APLICADO" (desatualizado; o arquivo não foi alterado). A `obras-spot-financeiro` recria as duas RPCs |
| `obras-spot-financeiro` (`sdd-sql-obras-spot-financeiro.sql`) | **APLICADO** (constatado em 03/11/2026: `obras_nota_externa`, `obras_spot_faturado_centavos` e `obras_pode_marcar_locacao` existem no banco, e o Financeiro `045` também; a saída da verificação não foi conferida por esta sessão. Escrito em 01/11/2026, branch `feat/obras-spot-financeiro`). Tabela `obras_nota_externa` (só admin insere/apaga), `obras_spot_faturado_centavos`, `obras_reais_txt`, recria `obras_marcar_faturada`/`obras_desmarcar_faturada` (faturamento parcial só SPOT), permissão de marcar locação do SPOT. **Altera `obras_historico_campo_check`** (acrescenta o campo `'faturamento parcial'`; aborta se o check não estiver no estado esperado). Depende da Fase A, B/C e do `obras-faturamento`. Verificação/teste de comportamento: `docs/obras/2026-11-01-verificacao-obras-spot-financeiro.sql`. Ordem: hub SQL → Financeiro `045` → app do Financeiro (logo depois da `045`) → `docs/obras/2026-11-01-macae2-nf735.sql` (antes de qualquer nota nova da 0426-012516) → app do hub. Rollback no fim do arquivo (o campo no check só sai sem linha com ele no histórico) |
| `obras-ciclo-cliente` (`sdd-sql-obras-ciclo-cliente.sql`) | **aplicado em 02/12/2026** pelo José, antes do deploy do app (que subiu no mesmo dia); verificação pós-commit **16/16 OK conferida no banco** pela sessão; a saída do roteiro com rollback (`docs/obras/2026-12-02-verificacao-ciclo-cliente.sql`, 28 casos) não foi vista pela sessão. Tabelas `obras_ciclo_*` (8, RLS), funções `obras_ciclo_{gravar_conferencia,aplicar_conferencia,ignorar_item,registrar_aprovacao,faturado_lote}`, bucket privado `obras-ciclo`, `obras_historico_campo_check` + `'fat_pedido'`. Os jobs (`sdd-sql-obras-ciclo-cliente-cron.sql`) **aplicados em 02/12/2026** pelo José, depois de configurar os e-mails na tela Cobranças (conferidos ativos no `cron.job`); ensaio dos dois clientes iniciado no mesmo dia, até 16/12/2026. A faxina `docs/obras/2026-12-02-faxina-d1000-aprovadas.sql` foi **aplicada em 02/12/2026** com o ok do Jose (18 OS D1000 para fecharOS, conferido no banco) |
| `obras-responsaveis` (`sdd-sql-obras-responsaveis.sql`, branch `feat/obras-responsaveis`) | **aplicado em 03/12/2026** via MCP (ok do Jose no chat), verificação pós-commit **12/12 `OK`** e teste `docs/obras/2026-12-02-verificacao-obras-responsaveis.sql` **102/102 `OK`** em produção (rollback; conferido depois: 0 obras/acessos de teste gravados). Antes de aplicar, os 9 corpos vivos bateram por md5 com o retrato `docs/obras/2026-12-02-responsaveis-funcoes-antes.sql`; a própria transação confere o md5 dos 10 corpos gravados. Coluna `obras_obra.controle_operacional_email`, função `obras_responsavel_ou_admin(uuid)` (definer, fechada) e 9 guardas recriadas (`obras_obra_parametros_guarda` + trigger com a coluna nova no `update of`, `obras_versao_guarda`, `obras_atividade_guarda`, `obras_atividade_exec_guarda`, `obras_atividade_status_hist_guarda`, `obras_rdo_estado`, `obras_semanal_estado`, `obras_relatorio_estado`, `obras_envio_guarda`). **SQL antes do app.** Rollback: reverter o app, depois o retrato (restaura os 9 corpos e a lista do trigger; a coluna fica) |
| `obras-batimento` (`sdd-sql-obras-batimento.sql`, branch `feat/spots-programacao`) | **aplicado em 03/12/2026** pelo José, antes do deploy do app; verificação pós-commit **9/9 OK conferida no banco** pela sessão (a primeira tentativa não gravou nada; a segunda gravou). Escrito em 03/12/2026. Duas tabelas, `obras_batimento_conferencia` e `obras_batimento_nota`, com RLS `obras_has_access()` e gatilhos de autoria (autor = e-mail do JWT, hora = `now()`). Verificação de 9 linhas e roteiro de 13 casos (`docs/obras/2026-12-03-verificacao-batimento.sql`), **nenhum executado em produção** (esperado 9/9 e 13/13 `OK`; rodados só em PGlite local com stubs). O roteiro **segura ACCESS EXCLUSIVE nas duas tabelas durante o script** se rodar depois de aplicada. Rollback no cabeçalho do arquivo (só depois de reverter o app). Sem o SQL, só o Batimento quebra |
| `obras-diario-outro` (`sdd-sql-obras-diario-outro.sql`, branch `fix/obras-diario-ordem-outros`) | **aplicado em 10/12/2026** via MCP (ok do José no chat), verificação **3/3 `OK`** + linhas antigas intactas (todas com `causa_texto` null). Coluna `obras_rdo_avanco.causa_texto text` (anulável, check `obras_rdo_avanco_causa_texto_tam` ≤ 300): motivo escrito do "Outro" no diário. **SQL antes do app** (a gravação manda `causa_texto` sempre). Rollback: reverter o app, depois `drop column` |
| `obras-faturada-antes-da-etapa` (`sdd-sql-obras-faturada-antes-da-etapa.sql`, branch `feat/obras-faturada-antes-da-etapa`) | **NÃO APLICADO** (escrito em 16/12/2026). Cria/altera: check `obras_historico_campo_check` + `'nota antes da etapa'` e `'faturado automático'`; tabela `obras_valor_pela_nota` (RLS só de select); `obras_spot_notas`, `obras_registrar_valor_pela_nota` (só service_role) e `obras_conferir_valor_pela_nota` (authenticated, a conferência vale uma vez); `obras_marcar_faturada`/`obras_desmarcar_faturada` recriadas, com guarda de md5 na seção 0; `obras_faturar_se_coberta` (definer, só service_role), o gatilho de restrição `obras_obra_faturar_se_coberta` (deferrable initially deferred) e o gatilho `obras_nota_externa_reavaliar`. Verificação pós-commit: **13 linhas, todas `OK`**; roteiro com rollback `docs/obras/2026-12-16-verificacao-faturada-antes-da-etapa.sql`: **32 casos, `RESUMO: 32/32 OK`** (o 32 é a ficha numa sessão authenticated, por `obras_aplicar_alteracao`). Os dois só rodaram até aqui no PGlite com stubs. O roteiro trava `obras_obra`/`obras_historico`/`obras_nota_externa` enquanto roda: rodar longe do minuto da sincronização do Field. **Ordem:** roteiro em produção (rollback) → SQL do hub → Financeiro `060_fin_fat_texto_obras_selo.sql` + `npm run types` + deploy do Financeiro → carga `docs/obras/2026-12-16-faturada-antes-da-etapa-carga.sql` (Parte A, depois Parte B, na mesma sessão) → deploy do hub. Rollback comentado no fim do arquivo: recria marcar/desmarcar a partir de `sdd-sql-obras-spot-financeiro.sql` primeiro; exportar a tabela antes de apagá-la; o check só volta aos 23 valores se nenhuma linha usar os campos novos |
| `sofia-manutencao` (`sdd-sql-sofia-manutencao.sql` + `-teste.sql`, branch `feat/frotas-manutencao`) | **APLICADO em 04/11/2026** via PAT (autorizado por escrito pelo João), verificação 22/22 `OK` e teste 30/30 `OK` em produção (escrito em 03/11/2026). Colunas `revisoes.prever_proxima`, `revisoes.origem`, `veiculos.intervalo_revisao_km`; tabela `manutencoes` (RLS, UPDATE por coluna, sem DELETE); RPCs `sofia_abrir_manutencao` e `sofia_concluir_manutencao`. **Depende** de `sofia-gestor-frotas` (seção 0 aborta sem ele). Verificação 22/22 e teste 30/30, ambos **só em PGlite**; revisão independente sem bloqueante (`docs/frotas/2026-11-03-revisao-sql-manutencao.md`). **Aplicar só com autorização escrita do João citando os arquivos. ORDEM: os dois SQL (manutenção e multa-avaria) imediatamente antes do Deploy.** Sem este SQL, `/sofia/revisoes`, histórico, manutenções e o formulário de revisão quebram |
| `sofia-multa-avaria` (`sdd-sql-sofia-multa-avaria.sql` + `-teste.sql`, branch `feat/frotas-multa-fotos-checklist`) | **APLICADO em 04/11/2026** via PAT (autorizado por escrito pelo João), verificação 24 `OK` + AVISO 2 (legado esperado) e teste 51/51 `OK` em produção; nada de teste ficou gravado (escrito em 03/11/2026). Multa por etapa (`multas.etapa` + colunas novas, trigger `trg_multas_etapa`, RPC `sofia_multa_registrar_etapa`, tabela `multa_etapas`); só admin autoriza desconto; `checklist_avarias`, `checklist_fotos.avaria_id/tipo_foto`; foto avulsa imutável (ninguém apaga); excluir checklist/sinistro inteiro só admin, com `audit_log` e cascata; storage dos buckets `checklist-fotos`/`sofia-anexos` restrito a `sofia_has_access()`. **Depende** de `sofia-gestor-frotas`. Verificação 24 OK + 1 AVISO (v04: multas já autorizadas) e teste 51/51, ambos **só em PGlite**; revisão independente (`docs/frotas/2026-11-03-revisao-sql-multa-avaria.md`) com B1/B2 corrigidos. **Aplicar só com autorização escrita do João. ORDEM: aplicar os dois SQL imediatamente antes do Deploy.** Depois deste SQL o app antigo no ar **não consegue mudar status de multa** (a trigger recusa escrita direta) e a tela Descontos **perde as multas** (seleção `motoristas(nome)` fica ambígua, PGRST201) até o deploy do app novo subir. Rodar os testes (rollback forçado) logo após aplicar |

## Jobs de cron que não são deste repositório

O banco tem `field-sync-every-5-min`, `financeiro-producao-catalogo` e
`financeiro-producao-lancamento`. **Não mexa** sem saber de quem são.

Os nossos são `obras-ciclo-resumo-gabriel` (`33 10 * * 1-5`, 07:33 BRT), `obras-ciclo-extrato` (`13 11 * * 1`, 08:13 BRT segunda), `obras-ciclo-diretoria` (`3 19 * * 5`, 16:03 BRT sexta) — os três desde 02/12/2026 —, `obras-field-incremental` (`*/5 * * * *`), `obras-field-completa` (`2 6 * * *`), `obras-relatorio-diario` (`1 11 * * *`, 08:01 BRT — e-mail do Painel gerencial pela Locaweb), `sofia-alertas-diarios` (`1 10 * * 1-5`, 07:01 BRT seg–sex — NÃO APLICADO, e-mail de alertas da Gestão de Frotas) e `hub-limpar-historicos-execucao` (`41 7 * * *`, 04:41 BRT — retenção de `cron.job_run_details`, `sync_runs`, `obras_sync_execucao`).
A completa saiu de `5 6` em 20/09/2026 porque colidia com a incremental, perdia a trava e morria
em silêncio — não rodou nenhuma vez entre 17 e 20/09. **Ao agendar job novo, não use um minuto
múltiplo de 5.**
