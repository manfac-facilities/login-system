# Gestão de SPOTs, Frente 1: do executado ao faturado (ciclo com o cliente)

Data: 02/12/2026 · Fontes: pedido e respostas do Jose (`docs/cliente/2026-12-01-gestao-spots-pedido-jose.md`,
`docs/cliente/2026-12-01-gestao-spots-retorno-mockup-frente1.md`, `docs/cliente/2026-12-02-gestao-spots-respostas-equipes-prestadores.md`),
mapa técnico (`docs/obras/2026-12-02-mapa-tecnico-frente1-spots.md`, citado aqui como **[mapa §n]**).
Mockup aprovado em 02/12 ("Pode seguir com a frente 1"): https://claude.ai/artifact/XugAoWxSfKDSr9xLe9r6Dt, versão 3
(cópia em `docs/obras/mockups/2026-12-01-mockup-frente1-dinheiro.html`).
Onde roda: **hub antigo** (`manfac-facilities/login-system`, módulo Gestão de Obras), por decisão do Jose em 01/12
(a migração para o hub novo vai demorar; o que for feito aqui entra na análise do Obras do hub novo).

> **Situação deste documento:** o Jose aprovou o mockup e pediu para seguir até o fim durante a noite de 01 para 02/12
> ("segue até o final e deixa o que estiver pendente de revisão pra eu ver amanhã"). Ele **não leu este documento** antes
> da construção. As escolhas que fiz sem ele estão na §9, e as perguntas que só ele responde estão na §10.

## 1. Intenção

Toda vez que alguém abre a Base SPOT, falta atualizar faturamento, execução ou status, e o status é trocado à mão por
quem mexe na OS. O Jose quer que a Base responda com confiança, entre outras coisas: "o que eu tenho pendente
faturamento do cliente, pendente aprovação, o que eu preciso cobrar do cliente que eu produzi e não recebi" e "onde
está parado e por quê (preciso saber como ou quem falo pra destravar, como posso ajudar?)".

O "produzido e não recebido" foi definido por ele: "pendente faturamento + Fechar OS/Enviar Relatório + Executado -
aprovar OS". Em 02/12 isso é **R$ 690 mil em 324 OS** [mapa §1.1].

Esta Frente cuida do trecho depois da execução, que é onde o dinheiro está parado:
- o **Gabriel** é o dono do ciclo com o cliente, da aprovação da OS até a liberação para faturar;
- **fechar OS no sistema do cliente é do COP**;
- a liberação de faturamento chega por e-mail do cliente e o Financeiro já fatura no hub na hora (por isso não existe fila do Financeiro);
- **quem informa as etapas do cliente é o próprio cliente,** pelo relatório dele: "não é o gabriel que informa oq está
  liberado pra faturar, é o email do cliente... oq temos de conferência é oq já fizemos com o extrato da DPSP do desk".
  Na D1000 essa conferência não existe hoje.

## 2. Metas, não-metas, anti-metas

**Metas**
1. **Painel "Produzido e não faturado":** valor e quantidade por etapa, por cliente e por quem tem a vez (Gabriel ou
   COP), tempo de espera e situação das conferências. Cada número abre a lista.
2. **Fila do Gabriel:** o que espera o cliente, com dias, valor, contato, origem da atualização e última cobrança. A
   única ação é **registrar a aprovação de OS da D1000 que chegou por e-mail da analista** (data e prova opcional).
3. **Conferência com o relatório do cliente,** a qualquer momento, subindo o arquivo:
   - DPSP: Relatório de Interações do desk;
   - D1000: Consolidado financeiro da Profarma.

   O hub lê o arquivo, mostra o que vai atualizar e as divergências, aplica com um clique e guarda o histórico.
4. **Cobranças por e-mail, feitas pelo hub sem clique:**
   - extrato semanal a cada cliente, em **modo ensaio** até um administrador liberar;
   - resumo diário ao Gabriel;
   - resumo executivo semanal à Diretoria.

   Inclui o cadastro de contatos do cliente.
5. **Ficha da OS:** os marcos do ciclo (aprovada, fechada no cliente, faturada) com data, fonte e prova.
6. **Aviso de conferência vencida:** DPSP com mais de 7 dias, D1000 com mais de 30 dias, no painel e no resumo do Gabriel.

**Não-metas (agora)**
- Equipes, agenda, turno, prestadores e a conclusão automática pelo Field: são a **Frente 2**.
- Agente no WhatsApp: será feito no hub novo.
- Ler sozinho a caixa de e-mail onde chegam relatórios e liberações. Fica para depois; por enquanto alguém sobe o arquivo.
- **Ligar a nota da D1000 à OS pelo pedido dentro do Financeiro** (`montarNotas`). É mudança em outro repositório e em
  território de dinheiro: está descrita na §6.6 como etapa separada, que só começa com o ok do Jose.
- Marcar OS como faturada a partir do consolidado: só divergência (§6.4).
- Papéis do SGO: a fila funciona com o slug `obras`.
- Fila ou e-mail do Financeiro (pedido do Jose).

**Anti-metas (falharia mesmo funcionando)**
- E-mail ao cliente com OS em etapa errada, ou saindo ao cliente antes de alguém liberar.
- O Gabriel digitando o que o cliente informou num relatório.
- Conferência que muda OS sem mostrar o que mudou, ou que muda valor da OS.
- Gravar etapa, marcos ou `fat_*` sem histórico [mapa §1.4, §8.5].
- Deixar uma OS "pulada para sempre" no faturamento [mapa §2.1, §8.1].
- Números do painel diferentes dos da Base SPOT e da ficha.

## 3. Restrições

- **Território de dinheiro e de dado de cliente:** toda escrita em etapa, marcos e `fat_*` passa por função no banco,
  com guarda de estado (`for update` e conferência do estado esperado), histórico em `obras_historico` e `quem`.
  Guardas de acesso em função nova usam `is not true` (nunca falham abertas com NULL) [mapa §2.1].
- **Sem ambiente de teste do Obras:** rodar local grava em produção e manda e-mail de verdade [mapa §7]. A construção
  testa com Jest (funções puras, actions com mock, texto do SQL) e com roteiro SQL de rollback forçado. **Nada é aplicado
  em produção sem o ok do Jose.**
- **Migrations manuais,** SQL antes do deploy do app, com verificação `N/N OK` e guarda de estado (`.claude/rules/sql.md`).
- **Server Action aceita 1 MB,** e o relatório do desk tem 1,57 MB [mapa §6.1]. O arquivo entra por rota de API.
- **E-mail pelo SMTP Locaweb existente** (`enviarEmail`, `app/obras/obras/_lib/enviar.ts`). Agendamento pelo pg_cron, no
  padrão de `/api/obras/relatorio-diario`, em minutos livres [mapa §3.4].
- **E-mail ao cliente sem margem nem custo;** o valor da OS pode aparecer.
- **Next 16:** ler `node_modules/next/dist/docs/` antes de escrever rota ou action; toda action autentica e autoriza dentro dela.
- **Hub novo:** cada mudança daqui é anotada na análise do Obras do hub novo (`hub-novo/docs/modulos/obras/`). Esse
  repositório só recebe commit com pedido do Jose, por isso a anotação fica pendente para ele.

## 4. Abordagens consideradas

**Quem controla a etapa** (decidido pelo Jose em 01/12: "acho que poderia ser a etapa A"):
- **A. A etapa anda sozinha com os fatos (escolhida).** Ela continua sendo um campo; as fontes (Financeiro, relatórios
  do cliente e, na Frente 2, o Field) movem a OS, e a mão só entra onde não há fonte.
- B. Etapa calculada a partir das datas dos fatos: refazer o que o Financeiro e as cargas usam, para pouco ganho além do A.
- Só um painel que aponta divergência: continua dependendo de alguém clicar.

**Como entra o que o cliente informou:**
- "Conferir lista": o Gabriel colava os números de OS que o cliente mandou. **Recusada duas vezes pelo Jose**, porque não
  é o Gabriel que informa.
- **Conferência com o relatório do próprio cliente (escolhida):** a fonte é o arquivo do cliente; o hub aplica as regras e
  mostra as divergências.
- Agente lendo a caixa de e-mail: fica para depois. A conferência já deixa o formato pronto para isso.

**Frequência** (Jose, 02/12): DPSP "pelo menos 1x por semana", D1000 "1x por mês", "ou deixar disponível pra fazer a qualquer
momento". Fica disponível a qualquer momento, com aviso quando vence.

## 5. Quem tem a vez em cada etapa

| Etapa (`obras_obra.etapa`) | Condição | Vez | O que destrava | Fonte que move |
|---|---|---|---|---|
| `relatorio` | | COP | relatório de entrega | Frente 2 (Field) |
| `aprovarOS` | sem `aprovacao` | **Gabriel** (espera o cliente aprovar) | aprovação do cliente | DPSP: relatório do desk. D1000: e-mail da analista, registrado na fila |
| `aprovarOS` | **com** `aprovacao` | COP (etapa atrasada: já aprovada, falta fechar) | fechar OS | faxina (§6.8) |
| `fecharOS` | | COP | fechar a OS no sistema do cliente | o COP move à mão ao fechar, como hoje (DPSP e D1000). Na DPSP, o "Resolvido" do desk também move, o que vier primeiro |
| `pendFat` | | **Gabriel** (espera a liberação) | liberação de faturamento | o Financeiro fatura e a OS vira `faturado` sozinha |

- Este mapa é próprio da Frente 1 (`app/obras/ciclo/_lib/vez.ts`). Não muda o `CICLO` de `app/obras/_lib/tipos.ts`,
  que tem outro uso (§9).
- Em 02/12 há 18 OS da D1000 em `aprovarOS` já com aprovação [mapa §1.1]: elas aparecem como vez do COP, marcadas
  "etapa atrasada".
- **"Não faturado"** de uma OS em `pendFat` é `valor − já faturado` (há faturamento parcial), não o valor inteiro [mapa §1.1].
- **Por que o COP continua movendo `fecharOS` à mão:** o Financeiro fatura assim que chega a liberação, e a conferência
  do desk é semanal. Se só a conferência movesse, a OS fechada e liberada entre duas conferências ainda estaria em
  `fecharOS` quando a nota fosse baixada, e `obras_marcar_faturada` a pularia para sempre [mapa §2.1].
- **OS pulada:** se já há nota ligada à OS (`obras_ciclo_faturado_lote` > 0) e a etapa não é `pendFat` nem `faturado`, a OS
  aparece com o alerta "nota emitida, OS fora de pendente faturamento" no painel, na fila e no resumo do Gabriel. Ela sai do
  extrato ao cliente. Corrigir (voltar a baixar a nota) é escrita de dinheiro e depende do Jose (§10).

## 6. Desenho

### 6.1 Onde fica
- Aba nova **"Ciclo do cliente"** em `app/obras/_ui/abas-obras.tsx`, rota `/obras/ciclo`, com quatro seções como no
  mockup: Produzido e não faturado (`/obras/ciclo`), Fila do Gabriel (`/obras/ciclo/fila`), Conferência com o cliente
  (`/obras/ciclo/conferencia`) e Cobranças (`/obras/ciclo/cobrancas`).
- Acesso: quem tem o slug `obras` vê e age. Na tela de Cobranças, **só administrador** liga o envio ao cliente e edita os
  destinatários internos.
- Tema escuro do hub e primitivos de `app/obras/_ui/primitivos.tsx` [mapa §6.3].

### 6.2 Painel "Produzido e não faturado"
- Lê as OS SPOT nas etapas `relatorio`, `aprovarOS`, `fecharOS` e `pendFat`, paginando como a Base SPOT (o PostgREST corta em 1.000).
- **Mostra:**
  - total;
  - barra por etapa;
  - "de quem é a vez" (Gabriel e COP, com o que destrava cada uma);
  - cartão por etapa com a divisão DPSP × D1000 × outros clientes e a espera média;
  - valor por cliente;
  - faixas de espera em pendente faturamento (até 7 dias, 8 a 30, mais de 30, sem data);
  - situação das conferências.
- **Espera** = dias desde `desde_etapa`. Sem data aparece como "sem data", nunca como zero.
- **Já faturado** vem de uma função nova em lote (§7.2), para não fazer uma chamada por OS.
- **Erro de leitura:** o painel mostra o erro, nunca números zerados (padrão da Base SPOT).

### 6.3 Fila do Gabriel
- Lista as OS em que a vez é do Gabriel, agrupadas por cliente e etapa, com:
  - loja, OS, valor não faturado e dias (cor por faixa);
  - contato do cliente, da tabela de contatos pelo `analista_cliente`;
  - "atualiza por": relatório do desk, consolidado ou e-mail da analista;
  - última cobrança, da tabela de envios.
- Filtros por cliente, vez, etapa e faixa de espera, como no mockup. Com o filtro de vez, mostra também as OS do COP.
- **Ação "Registrar aprovação do e-mail da analista"**, só para OS da D1000 em `aprovarOS` sem aprovação:
  - pede a data da aprovação (padrão hoje, não pode ser futura) e, opcionalmente, o e-mail como prova (`.msg`, `.eml`,
    `.pdf` ou imagem, até 10 MB);
  - grava pela função `obras_ciclo_registrar_aprovacao` (§7.2), com os mesmos efeitos que a ficha já tem hoje:
    `aprovacao`, `os_aprovada` e `marco_os_aprov`, e o avanço para `fecharOS` com `marco_exec_fim` e `marco_relatorio`
    preenchidos só se estavam vazios (`salvarAutorizacaoAction`, `calcularMarcosDaEsteira`);
  - motivo no histórico: "E-mail da analista D1000".

### 6.4 Conferência com o relatório do cliente

**Fluxo (dois passos):**
1. **Ler:** o usuário escolhe o cliente e sobe o arquivo pela rota `POST /api/obras/ciclo/conferencia`, autenticada com o
   slug `obras`. O arquivo fica no bucket privado `obras-ciclo`, gravado pelo servidor com service role depois da
   checagem de acesso. O servidor lê com `exceljs`, aplica as regras do cliente e grava uma linha em
   `obras_ciclo_conferencia` e os itens em `obras_ciclo_conferencia_item`. A tela mostra "Vai atualizar" e "Divergências".
2. **Aplicar:** o botão "Aplicar N atualizações" chama a função `obras_ciclo_aplicar_conferencia(conferencia)`. Ela
   aplica **item a item**: cada OS é travada com `for update` e só é atualizada se ainda está no estado lido no passo 1.
   O resultado de cada item fica gravado (aplicado ou pulado, com o motivo). Uma OS que falha não desfaz as outras.

Divergências nunca são aplicadas sozinhas. Cada uma tem "Abrir OS" ou "Ignorar com motivo" (o motivo fica gravado no item).
**Uma divergência segura a OS inteira:** se a mesma OS cai numa regra que atualiza e numa divergência (por exemplo,
aprovação válida com valor diferente, ou "Resolvido" sem aprovação válida no desk), nada daquela OS é aplicado. A
divergência diz o que seria atualizado, e quem resolve abre a OS. Ignorar a divergência não aplica a atualização retida.
Uma divergência ignorada volta na conferência seguinte só se o relatório trouxer algo diferente para aquela OS.

**DPSP: Relatório de Interações do desk** [mapa §5.1]

Regras de 27/11, já decididas pelo Jose (memória `desk-dpsp-relatorio-interacoes`):
- **Leitura do arquivo:**
  - aba `RELATORIO EFM ANALISE CUSTOS -`, cabeçalho procurado pelo nome das colunas, normalmente na linha 4;
  - linhas de rodapé descartadas, sendo linha de dado só a que tem `Nº Chamado` no formato `MMAA-NNNNNN`;
  - a ordem das ações dentro do chamado vem da coluna `Sequência`, nunca da data nem da ordem das linhas.
- **De quem é a OS:** é nossa se tem pelo menos uma linha de operador da lista de operadores nossos. Essa lista fica numa
  tabela de configuração (`obras_ciclo_operador`), carregada com a de 27/11: EFM, EFM OBRAS, EFM TEC 2, EFM TEC BARRA,
  EFM TEC CENTRO, EFM TEC CORRETIVA, EFM TEC SERRALHERIA e MANFAC - 8. O administrador edita.
  O filtro de operador **não** se aplica às linhas: "Orçamento Aprovado" vem com operador vazio.
- **Só cruza chamados que existem no hub,** casando `Nº Chamado` com `obras_obra.os`.
- **Aprovação:**
  - é a última linha "Orçamento Aprovado" (`Status da Ação - Nome`);
  - só conta se o último "Aguardando Aprovação" antes dela, pela `Sequência`, é de um operador nosso;
  - a data é a `Data de Criação da Ação` dessa linha;
  - o valor é o do último "Aguardando Aprovação" antes dela.
- **Fechada no cliente:** `Status Atual do Chamado - Nome` = "Resolvido", com a data de `Data de Finalização do Chamado`.

| Situação no hub | O que o relatório diz | Resultado |
|---|---|---|
| sem `aprovacao`, etapa ≠ faturado/cancelado | aprovação válida | **atualiza:** aprovação com a data do desk; se a etapa é `aprovarOS`, avança para `fecharOS` com os marcos de `calcularMarcosDaEsteira` |
| em `relatorio`, `aprovarOS` ou `fecharOS` | Resolvido | **atualiza:** vai para `pendFat`, `marco_fechou_os` = data de finalização (se vazio), marcos anteriores só se vazios, `desde_etapa` = data de finalização (como `mudarEtapaAction` com data de fechamento). Se a aprovação também está no relatório, é aplicada antes |
| `definir`, `levantamento`, `andamento` ou `paralisado` | Resolvido | divergência "resolvida no cliente, no hub ainda antes da execução" |
| qualquer | valor da aprovação ≠ `valor` do hub (diferença maior que R$ 0,01) | divergência "valor diferente" (o valor **nunca** muda sozinho) |
| com `aprovacao` ou etapa depois de `aprovarOS` | sem aprovação válida | divergência "aprovada no hub, sem aprovação no desk" |
| `pendFat` ou `faturado` | não Resolvido | divergência "no hub depois do fechamento, no desk ainda em <status>" |
| OS não existe no hub | aprovação válida desde 01/08/2026, chamado nosso | divergência "aprovada no cliente e não está no hub" |
| `faturado` ou `cancelado` | qualquer | nada muda (cancelado com aprovação ou Resolvido vira divergência) |

**D1000: Consolidado financeiro da Profarma** [mapa §5.2]
- **Leitura do arquivo:** aba `DETALHADO`, cabeçalho na linha 1. Só cruzam linhas com `NUM OS` de 7 dígitos que exista em
  `obras_obra.os`. As outras (EXTRA, SPOT, CONTRATO, SEM OS…) entram num contador "linhas sem número de OS", sem casamento automático.
- **Pedido gravado:** `PEDIDO` vai para `fat_pedido` quando a OS não tem pedido e não está cancelada. Se já tem outro
  pedido, é divergência. Grava pela função nova, porque `obras_aplicar_alteracao` não aceita a coluna [mapa §1.3], com
  linha de histórico nova (§7.1).
- **NF e pagamento** (a versão de 05/11 traz NF e data de pagamento em todas as linhas): se a OS não está `faturado`, é
  divergência "consta faturada no consolidado (NF …, pedido …) e no hub em <etapa>". **Não marca faturada:** isso é
  dinheiro, passa pelo Financeiro (§6.6).
- **Aprovação:** `DATA APROVAÇÂO ORÇAMENTO` preenchida com a OS sem `aprovacao` é divergência com sugestão. Não é
  aplicada sozinha, porque não se sabe se é a mesma aprovação que a fila registra (§10).
- **Valor:** `VALOR TOTAL` diferente do `valor` do hub é divergência.

**Histórico das conferências:** data, quem subiu, cliente, nome do arquivo (com link assinado curto para baixar), linhas
lidas, OS cruzadas, quantas atualizadas, puladas e divergências.

### 6.5 Cobranças por e-mail

| Envio | Para quem | Quando | Conteúdo |
|---|---|---|---|
| Extrato ao cliente | contatos do cliente com papel "aprova" ou "libera" (cópia: "cópia") | segunda, por volta das 08:13 BRT | OS que esperam aprovação (`aprovarOS` sem aprovação) e, se o cliente estiver configurado para isso, liberação (`pendFat`), com loja, OS, dias e valor; pede para responder com as OS aprovadas ou liberadas. Fica de fora OS com alerta de nota emitida (§5) |
| Resumo do Gabriel | e-mail configurado do Gabriel | dias úteis, por volta das 07:33 BRT | o que mudou nas últimas 24 h no ciclo, o que passou de 30 dias, OS puladas, conferências vencidas, contatos faltando, resultado do último extrato |
| Resumo executivo | e-mails configurados da Diretoria | sexta, por volta das 16:03 BRT | da semana: cobranças enviadas e a quem, OS aprovadas (qtd e R$), OS faturadas (qtd e R$), produzido e não faturado agora × semana anterior, tempo médio entre executar e faturar (últimos 30 dias), as 5 OS paradas há mais tempo com dono e próximo passo |

Os horários seguem o mockup aprovado (7h30, segunda 8h e sexta 16h), deslocados alguns minutos para não colidir com
outros jobs do banco [mapa §3.4].

**Configuração por cliente** (`obras_ciclo_cliente`, uma linha por cliente, só administrador grava):
- estado do extrato: `desligado` (padrão), `ensaio` ou `ativo`;
- `ensaio_ate`: data em que o ensaio vira envio ao cliente;
- `inclui_liberacao`: se o extrato cobra também a liberação. Começa **ligado na DPSP e desligado na D1000**, porque na
  D1000 há notas já emitidas sem OS ligada [mapa §2.3]. Até a §6.6 existir, o extrato pediria a liberação de OS que o
  cliente já liberou;
- `responder_para`: o e-mail que recebe as respostas do cliente;
- `dias_aviso_conferencia`: 7 na DPSP, 30 na D1000.

**Modo ensaio** (recomendação C, que o Jose recebeu em 01/12 sem objeção):
- Nada sai para o cliente enquanto um administrador não clicar em "Iniciar ensaio". O clique põe o cliente em `ensaio` com
  `ensaio_ate` = hoje + 14 dias.
- Durante o ensaio, o extrato vai só ao Gabriel, com "[ENSAIO] " no assunto e um aviso no corpo dizendo a quem iria.
- Na data, o envio ao cliente liga sozinho, sem clique, como no mockup ("o envio ao cliente fica automático, sem clique").
  O administrador pode adiar ou desligar a qualquer momento.
- Cliente sem contato com papel "aprova" ou "libera": o extrato não sai para ele, e o resumo do Gabriel avisa.

**Respostas do cliente:** o e-mail sai do remetente SMTP de sempre, com o nome "Gabriel · Manfac" e `Reply-To` =
`responder_para` do cliente. `enviarEmail` ganha um parâmetro opcional `responderPara`; quem não passa o parâmetro
continua igual. Sem `responder_para` configurado, o extrato não sai do ensaio.

**Envio e registro:**
- Rota `POST /api/obras/ciclo/cobrancas` com `{"tipo":"extrato"|"gabriel"|"diretoria"}`, protegida pelo
  `OBRAS_CRON_SECRET` (mesma checagem de `autorizacaoDoCronValida`).
- Lê com o admin client e manda com `enviarEmail`. Cada envio vira uma linha em `obras_ciclo_envio` (tipo, cliente,
  referência, ensaio, destinatários previstos e efetivos, OS cobradas com valor e dias, totais, resultado, detalhe).
  O resumo executivo da semana seguinte compara com os totais gravados no envio anterior.
- Erro de leitura: nada é enviado e o erro fica gravado. Falha de SMTP: uma nova tentativa (padrão do relatório diário).
- Os jobs do pg_cron ficam num SQL separado, aplicado **depois** do deploy e do ok do Jose.

**Contatos do cliente** (`obras_ciclo_contato`):
- campos: cliente, `analista_cliente` (opcional, liga ao campo da OS), nome, e-mail, papéis (`aprova`, `libera`, `copia`) e ativo;
- qualquer usuário com o slug `obras` cadastra, porque o Gabriel não é administrador;
- o extrato do cliente vai para todos os contatos ativos dele com papel "aprova" ou "libera";
- o `analista_cliente` serve para mostrar na fila com quem falar sobre cada OS.

### 6.6 Ligar a nota da D1000 à OS pelo pedido (etapa separada, no Financeiro, depende do Jose)
Fica descrita, mas não é construída nesta noite:
- No `montarNotas` do Financeiro (`lib/faturamento/montar-notas.ts`), um caminho novo quando a nota não traz chamado: as OS
  cujo `fat_pedido` (separado por vírgula) contém o pedido da nota.
- Liga só OS em `pendFat` (evita a OS "pulada para sempre", [mapa §2.1]) e só quando a soma das OS do pedido bate com o
  valor da nota, ou há uma OS só. Senão, a nota fica para ligação manual com o aviso "pedido com N OS, soma diferente".
- Forma nova `pedido` no check `fin_fat_nota_obras_forma_check`, que é uma migration do Financeiro.
- As 27 notas "Spot D1000" já emitidas sem OS [mapa §2.3]: a conferência D1000 gera a lista "nota (pedido) ↔ OS
  candidata" para a equipe ligar à mão na tela da nota. Não há escrita automática.

### 6.7 Ficha da OS
- No bloco da esteira (`_ficha.tsx`, `Esteira`), cada marco do ciclo mostra a data, a fonte e a prova: aprovada, fechada
  no cliente e faturada.
  - A fonte é o `motivo` da linha de histórico, por exemplo "Relatório do desk DPSP de 02/12", "Consolidado Profarma de
    05/11", "E-mail da analista D1000" ou "Financeiro: NFS-e …".
  - A prova vem de `obras_ciclo_prova`.
  - Sem fonte registrada, aparece "manual" com o e-mail de quem gravou.
- Marcação sem prova aparece com a etiqueta "sem prova".

### 6.8 Faxina (SQL separado, só com o ok do Jose)
- As 18 OS da D1000 em `aprovarOS` já aprovadas vão para `fecharOS`, com guarda de estado e `row_count` [mapa §1.1].
- As 7 OS com o trio de aprovação divergente (`os_aprovada = true` com `aprovacao` nula) vão para uma lista de
  conferência; não são corrigidas sozinhas.
- Os 384 textos padrão de pendência e próxima ação ("Finalizar levantamento, confirmar material e programar a equipe")
  ficam **para a Frente 2**, porque são sobre execução. Nesta Frente, o "por quê" vem da tabela da §5.

## 7. Banco (uma migration, `sdd-sql-obras-ciclo-cliente.sql`, não aplicada)

### 7.1 Tabelas e mudanças
- `obras_ciclo_conferencia`: id, cliente (`DPSP` | `D1000`), arquivo (caminho no bucket), nome do arquivo, enviado_por
  (e-mail do JWT, gatilho), criado_em, lidas, cruzadas, situação (`lida` | `aplicada`), aplicada_em, aplicada_por, resumo jsonb.
- `obras_ciclo_conferencia_item`: id, conferencia_id, obra_id (nulo na divergência sem OS), os, tipo (`atualiza` |
  `divergencia`), regra (código curto), estado_esperado jsonb, mudanca jsonb, texto, resultado (`pendente` | `aplicado` |
  `pulado` | `ignorado`), motivo_resultado, resolvido_por, resolvido_em.
- `obras_ciclo_operador`: cliente, nome (único por cliente), ativo. Carga inicial com a lista de 27/11.
- `obras_ciclo_contato` (§6.5) e `obras_ciclo_envio` (§6.5).
- `obras_ciclo_config` (uma linha): email_gabriel, emails_diretoria text[], dias_parada_alerta (30).
- `obras_ciclo_cliente` (§6.5): cliente (PK), extrato (`desligado` | `ensaio` | `ativo`, padrão `desligado`), ensaio_ate,
  inclui_liberacao, responder_para, dias_aviso_conferencia. Carga inicial: DPSP (liberação ligada, 7 dias) e D1000
  (liberação desligada, 30 dias), as duas com o extrato desligado.
- `obras_ciclo_prova`: obra_id, marco (`aprovacao` | `fechou_os` | `faturou`), caminho, nome, criado_por, criado_em.
- Bucket privado `obras-ciclo` (25 MB). Sem policy para `authenticated`: só o servidor grava e lê, com service role,
  depois de checar o acesso.
- Ampliar `obras_historico_campo_check` com `fat_pedido`, com guarda de estado como em `sdd-sql-obras-spot-financeiro.sql`.

### 7.2 Funções (todas com `is not true` na guarda de acesso, `quem` = e-mail do JWT, histórico em `obras_historico`)
- `obras_ciclo_registrar_aprovacao(p_obra uuid, p_data date, p_prova_caminho text, p_prova_nome text)`: só D1000, só
  `aprovarOS` sem aprovação, data não futura; efeito da §6.3.
- `obras_ciclo_aplicar_conferencia(p_conferencia uuid)`: §6.4; recusa conferência já aplicada.
- `obras_ciclo_ignorar_item(p_item uuid, p_motivo text)`.
- `obras_ciclo_faturado_lote(p_obras uuid[]) returns table(obra_id, faturado_centavos)`: security definer, usa
  `obras_spot_faturado_centavos`, guarda `obras_has_access() is not true` → erro.
- RLS das tabelas novas:
  - leitura com `obras_has_access()`;
  - escrita só pelas funções acima, com três exceções: contato (insert e update com `obras_has_access()`), config e
    configuração por cliente (update só `obras_is_admin()`);
  - a conferência e os itens são gravados por uma função `obras_ciclo_gravar_conferencia` (definer, chamada com o JWT
    de quem subiu, guarda `is not true`), porque a RLS não aceita outra escrita;
  - `obras_ciclo_envio` só recebe insert do service role.
- Verificação final `N/N OK` no próprio arquivo, mais um roteiro de rollback forçado
  (`docs/obras/2026-12-02-verificacao-ciclo-cliente.sql`) no modelo de `docs/obras/2026-11-01-verificacao-obras-spot-financeiro.sql`.

## 8. Testes
- Funções puras com Jest e fixtures pequenas, sem dados pessoais:
  - leitura do desk (cabeçalho, rodapé, `Sequência`, valor em texto);
  - regras da conferência DPSP (cada linha da tabela da §6.4);
  - leitura e regras do consolidado;
  - vez por etapa, painel, faixas;
  - montagem dos três e-mails, incluindo o ensaio.
- Actions e rota com mock (padrão de `app/obras/obra/[id]/__tests__/_actions.test.ts` e
  `app/api/obras/relatorio-diario/__tests__/route.test.ts`): sem acesso → recusa; cron sem segredo → 401; ensaio → só o Gabriel.
- Texto do SQL (`__tests__/sql-obras-ciclo-cliente.test.ts`): guardas `is not true`, grants, `for update`, check do histórico.
- Regressão: `__tests__/use-server-exports-async.test.ts` e a suíte do Obras (`npx jest app/obras app/api/obras __tests__/sql-obras`).

## 9. Escolhas que fiz sem o Jose (conferir)
1. **A conferência tem dois passos (ler e aplicar).** O mockup mostrava "Atualizado sozinho" direto. Um clique de
   confirmação evita aplicar um arquivo errado (de outro cliente ou antigo) em dezenas de OS.
2. **Mapa de vez próprio da Frente 1,** sem mudar o `dono` do `CICLO`, que é usado em outros lugares.
3. **A aba se chama "Ciclo do cliente"** (rota `/obras/ciclo`).
4. **A prova é opcional** e aceita `.msg`, `.eml`, `.pdf` e imagem, até 10 MB.
5. **Qualquer usuário do Obras sobe conferência e cadastra contato,** porque não existe papel para o Gabriel. Liberar o
   envio ao cliente e editar os e-mails internos é só para administrador.
6. **Horários do mockup** (7h30, segunda 8h, sexta 16h), com alguns minutos de folga para o cron.
7. **O consolidado da D1000 não marca faturada, nem aprova sozinho;** só grava pedido e mostra divergências.
8. **As 18 OS D1000 aprovadas em `aprovarOS`** contam como vez do COP ("etapa atrasada") até a faxina.
9. **"Outros clientes" SPOT** entram no painel, mas não têm conferência nem extrato.
10. **Uma divergência segura a OS inteira** na conferência (§6.4).
11. **O COP continua movendo `fecharOS` → `pendFat` à mão** ao fechar a OS no cliente; a conferência do desk confirma e
    pega o que faltou (§5).
12. **Configuração e ensaio por cliente,** e a D1000 começa sem cobrar liberação no extrato (§6.5).
13. **Respostas do cliente** vão para um e-mail configurável por cliente (`Reply-To`), e `enviarEmail` ganha esse parâmetro opcional.

## 10. Perguntas que só o Jose responde
1. **Qual é o e-mail do Gabriel** para o resumo diário e o modo ensaio? (A conta dele no hub não entra desde 14/10.)
   Quais e-mails recebem o resumo executivo? E **para onde vão as respostas do cliente ao extrato**: para o Gabriel, ou
   para a caixa onde o Financeiro recebe as liberações?
2. **Ligar as notas da D1000 pelo pedido no Financeiro (§6.6):** pode seguir? É mudança no Financeiro, com migration própria.
3. **D1000:** a "DATA APROVAÇÃO ORÇAMENTO" do consolidado é a mesma aprovação que a analista manda por e-mail? Se for, a
   conferência pode aprovar sozinha em vez de mostrar como divergência.
4. **Faxina (§6.8):** pode mover as 18 OS da D1000 já aprovadas para "Fechar OS"?
5. **Quem recebe o extrato de cada cliente:** os contatos começam vazios. Quem cadastra (Gabriel?) e quais analistas?
6. **OS pulada no faturamento** (nota emitida com a OS fora de "Pendente faturamento"): a Frente 1 só avisa. Corrigir
   exige voltar a baixar a nota no Financeiro. Quer que isso vire uma etapa?

## 11. O que fica para o construtor
- Layout fino das telas, seguindo o mockup v3 e os primitivos do Obras.
- Nomes de arquivos, componentes e funções internas fora os da §7.
- Como paginar e agregar as leituras, desde que os números batam com a Base SPOT.
- Texto exato dos e-mails, seguindo o tom do mockup (curto, números primeiro, sem margem para o cliente).
