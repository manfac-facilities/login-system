# Registro da construção do Ciclo do cliente (noite de 01 para 02/12/2026)

Cópia do ledger do coordenador: cada tarefa, cada revisão, cada decisão tomada sem o Jose ("Ruling") e cada achado menor adiado. As decisões estão listadas também no resumo da madrugada.

# SDD ledger — plan: C:\Users\jguil\claude\wt-spots-ciclo\docs\superpowers\plans\2026-12-02-spots-frente1-ciclo-cliente.md

Spec: docs/superpowers/specs/2026-12-02-spots-frente1-ciclo-cliente-design.md (alcançável). Worktree: C:\Users\jguil\claude\wt-spots-ciclo, ramo feat/spots-ciclo-cliente, base 4c5b093.
Contexto: Jose autorizou seguir até o fim durante a noite 01→02/12. Proibido: aplicar SQL em produção, push, merge, deploy, e-mail real.

## Pre-flight scan

| Par / tarefa | Produz × consome | Achado |
|---|---|---|
| T1 × T3 | `obras_ciclo_faturado_lote(uuid[]) → (obra_id, faturado_centavos)` | ok |
| T1 × T4b | `obras_ciclo_registrar_aprovacao(uuid,date,text,text)` | ok |
| T1 × T6/T7/T8 | `p_itens` {obra_id, os, tipo, regra, estado_esperado, mudanca, texto}; mudanca {aprovacao, etapa, fechou_os, pedido}; estado {etapa, aprovacao, valor, fat_pedido} | ok, mesmas chaves |
| T1 × T10 | `obras_ciclo_envio.modo` (ensaio/ativo/interno) × decisão `nao_envia` | Ruling 1 |
| T1 × T11 | update de config/cliente só admin (RLS) + isAdmin na action; contato desativado por update | ok |
| T1 × T12 | `obras_ciclo_prova`; histórico campo `os_aprovada_em`, `marco_fechou_os`, `marco_faturou` | ok (estão no check) |
| T2 × T3 × T4 | `OsCiclo` camelCase, `UltimaConferencia`, `Contato` | ok |
| T5 × T6 | `ChamadoDesk`, `aprovacaoValida`, `chamadoNosso` | ok |
| T6 × T7 × T8 | `OsParaConferir`, `ItemConferencia`, regra `div_valor` compartilhada | ok |
| T9 × T10 | `ItemExtrato.etapa` ('aprovarOS'\|'pendFat') × `paradas30` do resumo do Gabriel | Ruling 2 |
| T9 × T10 | `enviarEmail({responderPara, nomeRemetente})` | Ruling 3 |
| T4 × T4b | `_fila.tsx` criado em T4, modificado em T4b | ok |
| T1 | teste confere a lista inteira do check do histórico (mapa §1.3) | ok |
| T2, T3, T5, T6, T7, T9, T10, T11, T12 | testes nomeados × código especificado | ok |
| T4 | teste de UI com Testing Library (já no package.json) | ok |
| T13 | só docs/SQL não executado | ok |

Ruling 1: envio de extrato não enviado grava `modo` conforme o estado do cliente ('ensaio' ou 'ativo') e `resultado = 'nao_enviado'`; resumos do Gabriel e da Diretoria usam `modo = 'interno'` — o check de modo da T1 cobre os três — custo se errado: só leitura do histórico de envios.
Ruling 2: `ItemExtrato.etapa` passa a ser `EtapaDoCiclo` (Task 2), para o resumo do Gabriel listar também OS do COP paradas — inofensivo para o extrato, que filtra aprovarOS/pendFat — custo se errado: tipo um pouco mais largo.
Ruling 3: o extrato ao cliente chama `enviarEmail` com `nomeRemetente: 'Gabriel · Manfac'` e `responderPara` da config do cliente (spec §6.5) — custo se errado: só texto do remetente.

## Tarefas
Task 1: dispatched (base 4c5b093, implementer opus)
Task 1: implementer DONE_WITH_CONCERNS (commit 43ecb64). Rulings sobre as preocupações:
Ruling 4: "hoje" = data de São Paulo nas funções SQL (aceito) — o banco roda em UTC e current_date erraria das 21h às 24h — custo se errado: nenhum.
Ruling 5: guardas extras do aplicar (outro cliente/fora do SPOT/cancelada, aprovação existente ou futura, pedido já gravado, marco futuro preenchido → item pulado) aceitas — falham fechadas — custo: itens pulados que alguém resolve à mão.
Ruling 6: faturado_lote só SPOT e revoke de anon aceitos — fecham exposição — custo: nenhum.
Ruling 7: obras_ciclo_operador sem policy de escrita (edição por SQL) mantido; a spec dizia "o administrador edita", mas não há tela no plano — anotar no resumo da madrugada — custo: edição por SQL até existir tela.
Ruling 8: item.obra_id sem FK vai para docs/DIVIDAS.md na Task 13 — custo: id solto se a OS for apagada (rara).
Task 1: review → Needs fixes (2 Important). 
Ruling 9: (Important 2, conflita com o brief que pede só a guarda obras_has_access) obras_ciclo_faturado_lote passa a aceitar também auth.role() = 'service_role' (leitura só) — a Task 10 lê com o admin client e sem isso o extrato cairia em erro todo dia — custo se errado: service role já lê tudo; nenhum ganho de acesso para usuário.
Ruling 10: (Important 1) ida para pendFat segue a validação do app: marcos anteriores nulos recebem least(hoje, data de fechamento); item pulado com motivo se a data de fechamento for anterior à aprovação (atual ou do mesmo item) ou ao marco_relatorio já gravado — custo se errado: alguns itens pulados que alguém resolve à mão.
Task 1: minor (deferred): contatos sem atualizado_por/atualizado_em (trilha de quem trocou e-mail de contato).
Task 1: minor (deferred): p_prova_caminho não confere prefixo provas/<obra>/.
Task 1: minor (deferred): motivo do histórico não cita o nome do arquivo da conferência.
Task 1: minor (deferred): cliente sem check em contato/operador/cliente.
Task 1: minor (deferred): troca do check do histórico com lock exclusivo (padrão anterior).
Task 1: minor (deferred): verificação nº 11 deixa de valer após admin mudar config (anotado no arquivo).
Task 1: ⚠️ historico.ts não tem fat_pedido em CampoHistorico/ROTULO_CAMPO → carregar para a Task 12 (ficha).
Task 1: fix round 1/5 (2 addressed, 0 open; commits 43ecb64..0c696ab)
Task 1: complete (commits 4c5b093..0c696ab, review clean after 1 fix round)
Ruling 11: em TS, "hoje" é sempre calculado por quem chama (página/rota) na data de São Paulo (Intl 'America/Sao_Paulo', AAAA-MM-DD), para casar com o SQL (Ruling 4); as funções puras recebem `hoje` — custo: nenhum.
Task 2: dispatched (base 0c696ab, implementer sonnet)
Task 2: implementer DONE (ac9b736); tsc --noEmit do projeto limpo (controlador).
Task 2: complete (commits 0c696ab..ac9b736, review clean)
Task 2: minor (deferred): criadoEm.slice(0,10) toma data UTC na conferência (fronteira dias > aviso pode errar 1 dia à noite).
Task 2: minor (deferred): limite dias === diasAviso sem teste; filtros cliente positivo, vez cop e etapa sem teste.
Task 2: minor (deferred): `f.vez ?? 'gabriel'` morto para o tipo; diasEntre com data malformada dá NaN → mais30.
Task 3: dispatched (base ac9b736, implementer sonnet)
Task 3: implementer DONE (9e24e8c)
Task 3: review → Approved com 1 Important (ensaio contaria como cobrança no mapa de última cobrança) → fix round 1.
Task 3: minor (deferred): testes não cobrem paginação, erro em obras_obra, lerUltimasConferencias e lerContatos.
Task 3: minor (deferred): clientes ['DPSP','D1000'] fixos em lerUltimasConferencias; fallback por papel pode pegar contato de outro analista; sb.rpc/from sem try/catch.
Task 3: fix round 1/5 (1 addressed, 0 open; commits 9e24e8c..1ac66e6) — coluna modo/'ativo' conferida no SQL pelo controlador.
Task 3: complete (commits ac9b736..1ac66e6, review clean after 1 fix round)
Task 4: dispatched (base 1ac66e6, implementer sonnet)
Task 4: implementer DONE (2f3bcc8)
Task 4: review → Needs fixes (3 Important).
Ruling 12: (Important 2, plan-mandated: o layout da Task 4 lista os 4 links) links da subnavegação para /conferencia e /cobrancas ficam — o ramo só vai ao master inteiro, depois das Tasks 8 e 11 — custo se errado: 404 temporário só dentro do ramo.
Ruling 13: (Important 3) o layout não confere acesso; cada página confere (padrão do módulo) — levar às dispatches das Tasks 8 e 11 a exigência de checagem na página — custo se errado: nenhum enquanto as páginas checarem.
Task 4: minor (deferred): título fixo "Fila do Gabriel" com vez=cop/todas; filtro da fila só em useState (não vai à URL); `!hasSystemAccess` em vez de `=== true` (padrão de base/page.tsx); teste de vencida não distingue clientes; dataBR com slice(0,10) em UTC.
Task 4: fix round 1/5 (1 addressed, 0 open; commits 2f3bcc8..dd60d7a)
Task 4: complete (commits 1ac66e6..dd60d7a, review clean after 1 fix round; 2 Important decididos por Ruling 12/13)
Task 4b: dispatched (base dd60d7a, implementer sonnet)
Task 4b: implementer DONE (99e1de4)
Task 4b: review → Approved com 2 Important (corpo lido antes do limite de tamanho; arquivo órfão se a RPC lançar) → fix round 1.
Task 4b: minor (deferred): data inexistente (2026-13-45) não validada na rota (a RPC recusa futura; erro de cast sairia cru); extensão sem checar MIME; .jpeg sem teste; arquivo vazio tratado como sem arquivo; estado do arquivo não limpa ao cancelar.
Task 4b: fix round 1/5 (2 addressed; 1 nova Important de desenho: apagar a prova na exceção ambígua da RPC pode deixar a aprovação apontando para arquivo removido; commits 99e1de4..30215cb)
Ruling 14: na exceção (resultado desconhecido) a rota NÃO apaga a prova — arquivo órfão é dano menor que apagar dado de cliente (AGENTS.md, exceção 3); só apaga quando a RPC devolve error explícito — custo: arquivo órfão raro no bucket.
Task 4b: minor (deferred): sem Content-Length (chunked) o corpo volta a ser lido inteiro; storage.upload sem try/catch (rejeição vira 500); spy formData em r0 trivial no teste.
Task 4b: fix round 2/5 (1 addressed, 0 open; commits 30215cb..10302e5)
Task 4b: complete (commits dd60d7a..10302e5, review clean after 2 fix rounds)
Task 5: dispatched (base 10302e5, implementer sonnet)
Task 5: implementer DONE (84baf36); Ruling 15: operador = coluna 'Nome do Operador' (a do filtro da memória de 27/11) — custo: nenhum.
Task 5: review → Approved com Important (Sequência vazia vira 0; sem teste de data em texto/dataFinalizacao; statusAtual/dataFinalizacao por ordem de linha) → fix round 1.
Ruling 16: (Important 1, plan-mandated) rodapé excluído só pelo regex do chamado fica — o brief manda assim e o rodapé real é texto — custo: linha de rodapé com formato de chamado entraria (improvável).
Task 5: minor (deferred): valores negativos viram null; float de Excel com Math.round; `?? null` redundante; doConjunto recria o Set; teste de cabeçalho assume ordem.
Task 5: fix round 1/5 (3 addressed, 0 open; commits 84baf36..cd5684b)
Task 5: complete (commits 10302e5..cd5684b, review clean after 1 fix round)
Task 5: minor (deferred): caso "maior Sequência com status vazio cai para a menor" sem teste; `!` desnecessários.
Ruling 17: (lacuna da tabela §6.4) OS em aprovarOS sem aprovação no hub, "Resolvido" no desk e sem aprovação válida no desk → divergência nova `div_resolvido_sem_aprovacao` (não vai para pendFat) — falha fechada — custo: alguns casos resolvidos à mão.
Task 6: dispatched (base cd5684b, implementer opus)
Task 6: implementer DONE (173d87d).
Ruling 18: div_resolvido_sem_aprovacao vale para relatorio e aprovarOS; div_resolvido_sem_data nova (Resolvido sem data de finalização não vai a pendFat); cancelado só gera div_cancelada — todas falham fechadas — custo: mais divergências para resolver à mão.
Nota para o fim: medir o volume de divergências com o arquivo real do desk de 27/11 e o hub (só leitura) antes de entregar.
Task 6: complete (commits cd5684b..173d87d, review clean)
Task 6: minor (deferred): testes sem caso fecharOS/pendFat sem aprovação recebendo só {aprovacao}, faturado não Resolvido, duas divergências na mesma OS; texto de div_aprovada_hub_sem_desk não distingue "aprovação fora do período" de "Aguardando de outra empresa"; datas de finalização anteriores à aprovação só aparecem como puladas ao aplicar; aprovarOS com aprovação gravada e sem Resolvido não gera aviso; sufixo "seguraria" repetido; estaResolvido duplica norm.
Carregar para a Task 8: OsParaConferir só de SPOT do cliente da conferência, `valor` como número (não string).
Task 7: dispatched (base 173d87d, implementer sonnet)
Task 7: implementer DONE (9fffb47). Controlador conferiu: nomes de coluna do parser batem com o cabeçalho real do consolidado de 05/11 (inclusive "DATA APROVAÇÂO ORÇAMENTO").
Ruling 19: várias linhas da mesma OS somam o valor para div_valor (OS faturada em partes) — custo se errado: falso div_valor visível na tela.
Task 7: review Approved; Important "vários itens por OS" conferido pelo controlador: obras_ciclo_conferencia_item não tem unicidade por obra (só PK id e índice por conferencia_id) → não é lacuna.
Task 7: complete (commits 173d87d..9fffb47, review clean)
Task 7: minor (deferred): dataISO sem teste de Date/dd-mm e serial numérico vira null; pedido "A, B" na mesma célula; célula de erro vira "[object Object]"; parâmetro `texto` sombreia a função; faltam testes de soma de linhas, valor nulo, buffer corrompido, NUM OS com .0/zero à esquerda.
Task 8: dispatched (base 9fffb47, implementer sonnet)
Simulação (só leitura) desk 27/11 × hub de hoje: 368 de 514 OS DPSP cruzadas; 10 atualizações (só aprovação) e 41 divergências (16 aprovada fora do hub, 9 hub depois/desk antes, 8 aprovada no hub sem desk, 5 cancelada, 2 valor, 1 resolvido antes da execução). Resumo em scratchpad/simulacao/resumo.md → levar ao resumo da madrugada (Task 13).
Task 8: implementer DONE (9a60ecc). Ruling 20: cruzadas = OS SPOT do hub achadas no arquivo; resumo {atualizacoes, divergencias}; só .xlsx; tela mostra a conferência mais recente de cada cliente mesmo aplicada — custo: nenhum relevante.
Task 8: review → Needs fixes (1 Critical: Abrir OS aponta /obras/obras; 4 Important: histórico sem lidas/cruzadas/puladas e "aplicadas" previsto; semNumeroDeOs descartado; divergência ignorada volta sempre; teste de Content-Length não prova). + achado do security review automático: Content-Length ausente/inválido passa (rotas conferencia e aprovacao).
Ruling 21: (Important 4, regra da spec §6.4 sem tarefa no plano) fica na Task 8: a rota descarta divergência nova com mesmo os+regra+texto de um item já `ignorado` do mesmo cliente — custo se errado: uma divergência que mudou só no texto volta (correto).
Ruling 22: (security review) as duas rotas de upload recusam Content-Length ausente ou inválido (400) — navegador sempre manda com FormData — mexe na rota da Task 4b nesta rodada — custo: cliente HTTP sem Content-Length é recusado (aceitável).
Task 8: minor (deferred): motivo não-string lança e uuid inválido sai cru; ilike x eq do cliente; `!hasSystemAccess` na página; UI sem try/catch nas actions (botão preso), resultado do aplicar some após refresh, input file não limpa, conferência só com divergências fica "não aplicada", "1 atualizações"; upload falho devolve 400; faltam testes de lotes >500, erro do hub, upload falho, sem sessão nas actions.
Task 8: fix round 1/5 (6 addressed, 0 open; commits 9a60ecc..857ab49)
Task 8: complete (commits 9fffb47..857ab49, review clean after 1 fix round)
Task 8: minor (deferred): leitura dos ignorados sem paginação (>1000 voltariam — lado seguro); embed !inner não exercido no banco real.
Task 9: dispatched (base 857ab49, implementer sonnet)
Task 9: implementer DONE (6b3d611); EmailSimples importado de app/obras/obras/[id]/comunicacao/_email.ts (caminho real).
Task 9: review → Approved com 2 Important (responderPara sem sanitizar; `\` no nomeRemetente) → fix round 1.
Task 9: minor (deferred): teste de injeção no nome; "+R$ 0,00" sem variação; testes de Gabriel/diretoria só checam termos.
Carregar para a Task 10: quem chama arredonda tempoMedioDias (Math.round) antes de montarResumoDiretoria.
Task 9: fix round 1/5 (2 addressed, 0 open; commits 6b3d611..d2fb26b) — evidência de teste conferida pelo controlador (enviar + emails: 9/9).
Task 9: complete (commits 857ab49..d2fb26b, review clean after 1 fix round)
Task 9: minor (deferred): regex aceita domínio com ponto duplo.
Task 10: dispatched (base d2fb26b, implementer opus)
Task 10: implementer DONE (99e2b79).
Ruling 23: corrida de dois disparos no mesmo minuto (extrato duplicado) e estouro dos 180 s com duas novas tentativas ficam em DIVIDAS (o job dispara uma vez; reexecução manual é rara) — custo se errado: um extrato repetido ao cliente.
Ruling 24: extrato sem nenhuma OS não sai (nao_enviado "Nenhuma OS a cobrar.") e a seção do resumo do Gabriel passa a "OS paradas há mais de 30 dias" com OS de qualquer vez (spec §6.5) — custo: nenhum.
Task 10: review → Needs fixes (2 Important: responder_para sem validar formato na guarda; contas dos resumos sem teste).
Ruling 25: dois Minor que tocam o e-mail ao cliente sobem para esta rodada: pendFat com não faturado = 0 fica fora do extrato, e decidirExtrato trata como ativo só `=== 'ativo'` — anti-meta nº 1 — custo: nenhum.
Task 10: minor (deferred): aviso do ensaio vencido não aparece no e-mail ao Gabriel; modo 'ativo' arbitrário quando a leitura de clientes falha; aprovadas conta correção de data antiga; título "30" fixo e "clientes sem contato" lista desligados e falta de responder_para; conta de tempo em DIVIDAS otimista; exceção no meio do laço deixa clientes sem linha.
Task 10: fix round 1/5 (3 addressed, 0 open; commits 99e2b79..1e52112)
Task 10: complete (commits d2fb26b..1e52112, review clean after 1 fix round)
Task 11: dispatched (base 1e52112, implementer sonnet)
Task 11: implementer DONE (5177197).
Task 11: complete (commits 1e52112..5177197, review clean)
Task 11: minor (deferred): page usa `!hasSystemAccess`; iniciarEnsaio não confere estado atual; estado local não ressincroniza após refresh; sem limite de tamanho/duplicidade de contato; "Dia X de 14" fixo após adiar.
Task 12: dispatched (base 5177197, implementer sonnet)
Task 12: implementer DONE (fac5ba0); fat_pedido no check do SQL da Task 1 conferido.
Task 12: review → Approved com 2 Important (erro da leitura de provas derruba a ficha inteira; window.open depois de await pode ser bloqueado) → fix round 1.
Task 12: minor (deferred): ProvaDoMarco duplicado; default [] em provas esconde esquecimento.
Task 12: fix round 1/5 (2 addressed, 0 open; commits fac5ba0..31894fb) — controlador conferiu que provas=null chega ao Esteira (default [] só para undefined).
Task 12: complete (commits 5177197..31894fb, review clean after 1 fix round)
Task 12: minor (deferred): window.open sem noopener (w.opener = null); teste não confere o texto "prova indisponível"; aba em branco fica aberta se a action lançar.
Task 13: dispatched (base 31894fb, implementer sonnet)
Task 13: implementer DONE (0be8c10).
Task 13: review Approved; ponto marco_os_aprov conferido pelo controlador: as 18 OS já têm os_aprovada=true e marco_os_aprov=aprovacao → sem buraco.
Task 13: complete (commits 31894fb..0be8c10, review clean)
Task 13: minor (deferred): verificação final da faxina repete o literal do motivo.
Final review: With fixes (I1 pedido "[object Object]"; I2 fila diz COP para OS do cliente sem contato; I3 fila sem alerta de pulada; I4 verificação de privacidade do bucket fraca). Suíte 205/2783 conferida pelo revisor.
Ruling 26: onda única de correção leva I1–I4 e os menores baratos M1 (fuso da idade da conferência), M3 (texto "não está no hub como SPOT da DPSP"), M4 (faxina com data de São Paulo), M5 (duas frases erradas no resumo), M6 (lista das 7 OS com trio divergente, por SELECT), M8 (aviso do ensaio vencido no e-mail), M9 (noopener e content-type pela extensão), M10 (testes da fila para I2/I3) — custo: nenhum relevante.
Ruling 27: M2 (D1000 faturada pulada inteira) fica como escolha — pedido em OS faturada não muda nada para o Financeiro — custo: pedido não gravado em OS já faturada.
Ruling 28: M7 (fila agrupada por cliente e etapa) fica com ordenação por dias e filtros por cliente/etapa — custo: visual diferente do mockup.
Final fix wave: dispatched (base 0be8c10, opus)
Final fix wave: DONE (cb64b98..f46cdee). Controlador conferiu em produção (SELECT): as 14 policies atuais de storage.objects citam bucket_id → a verificação 7 nova não vai reprovar ao aplicar. M6: 55 OS com trio divergente no total; 7 em etapa do ciclo listadas no resumo.
Final fix wave: re-review clean (todos os achados resolvidos, sem quebra nova).
