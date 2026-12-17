# OS faturada antes da etapa: o selo ao lado da etapa — design

**Data:** 16/12/2026 · **Pedido:** Jose Guilherme · **Mockup aprovado:** `docs/obras/mockups/2026-12-16-mockup-faturada-antes-da-etapa.html`
(publicado em https://claude.ai/artifact/LaofgiYbySiK6eshMwhG6Y, versão 4) · **Material do cliente (literal):**
`docs/cliente/2026-12-16-faturada-antes-da-etapa.md`

Território: **dinheiro** (faturamento, Financeiro) e **escrita em dado de cliente** (`obras_obra`). Toda dúvida falha
fechada: na dúvida, a OS não vira Faturado e nada é escrito.

---

## 1. Intenção

O Financeiro emite nota de OS que, no hub, ainda não chegou em "Pendente faturamento" (`pendFat`). Hoje a função do
hub que baixa a nota (`obras_marcar_faturada`) só aceita OS em `pendFat`; as outras ficam "puladas", registradas só num
texto do evento da nota no Financeiro. Resultado: OS com nota continuam em Fechar OS, Pend. aprovação ou Em andamento sem
nenhum sinal na tela, e a equipe cobra do cliente liberação de faturamento de OS que já foi faturada (mensagem 1 do Jose).

O Jose não quer que a nota transforme a OS em Faturado direto, porque o cliente às vezes pede nota de OS que ainda
não foi executada, e aí se perde o rastreio do que falta fazer (mensagem 2). Já aconteceu: Petrópolis 5 e 2
(`0826-004428`, `0826-013179`) viraram Faturado em 11/11 vindas de "Aguardando definição", com a atividade pendente no
Field; a `3337153` foi marcada Faturado na carga de 15/12 com a atividade agendada; a `VISA995` precisou ser reaberta à
mão pela Luana.

**O que se quer:** a etapa continua dizendo o que falta fazer na obra; a nota aparece como um **selo** ao lado da
etapa; quando a OS chega em `pendFat` e a nota cobre o valor, ela vira Faturado sozinha, na hora.

## 2. Como está hoje (medido em 16/12/2026, produção)

- 26 OS SPOT com nota viva (autorizada/enviada, produção, não devolvida) fora de Faturado:
  - 5 em Em andamento (R$ 78.963,01; duas DPSP grandes, `0926-016196` e `0926-016193`, com execução agendada);
  - 4 em Pend. aprovação (R$ 1.498,48);
  - 8 em Fechar OS (R$ 5.949,37);
  - 7 em `pendFat`: **5 com a nota já cobrindo o valor**, presas porque o valor foi corrigido depois da baixa parcial e
    nada reavalia (`1226-007495`, `1126-018576`, `1126-018559`, `1126-018563`, `1126-018684`), e 2 com diferença real
    (`0726-018280` nota R$ 461,96 × OS R$ 574,96; `0826-008756` R$ 918,51 × R$ 918,52);
  - 2 canceladas com nota (`3199171` D1000, `0826-005453` DPSP).
- Uma OS com nota maior que o valor do hub: `1226-005600` (nota R$ 624,15 × OS R$ 397,12). E 12 OS SPOT viraram Faturado
  em dezembro com nota maior que o valor, sem ninguém decidir a diferença (total R$ 1.196,35).
- A repescagem do Financeiro (`lib/faturamento/repositorio-entrega.ts`, 120 dias) tenta de novo a cada ~5 min as OS que
  chegaram em `pendFat`, mas pula as que já têm a NFS-e em `fat_nfse`, que é exatamente o caso das parciais.
- O Ciclo do cliente já tira da cobrança as OS com nota fora de `pendFat` (`estaPulada` em `app/obras/ciclo/_lib/vez.ts`)
  e as lista em "Para olhar" (`_painel.tsx`). Mas só lê as etapas de Relatório a `pendFat`, e o "parado" de Pend.
  aprovação e Fechar OS ainda soma o dinheiro que já tem nota (`naoFaturadoCentavos` só desconta em `pendFat`).
- Aprovação com nota: das 21 OS que estavam em Pend. aprovação quando a nota saiu, 17 ganharam a data real pelo
  relatório do desk de 15/12 (aprovação 14/12, nota 15/12), 2 pelo Petter à mão e 4 seguem sem data.

## 3. Objetivos, não objetivos, anti-objetivos

**Objetivos**
1. Toda OS SPOT com nota viva mostra isso em todas as telas onde a etapa aparece (Base, ficha, Programação, Ciclo).
2. A etapa nunca muda por causa da nota, com uma única consequência combinada: em Pend. aprovação a nota vale como
   aprovação (§5.3), sem mexer na etapa.
3. OS em `pendFat` com nota que cobre o valor vira Faturado na hora, por qualquer caminho que a leve a `pendFat` ou que
   corrija o valor.
4. O Ciclo não cobra nem soma como "parado" o dinheiro que já tem nota.
5. Cancelada com nota e nota menor que a OS viram aviso para uma pessoa decidir.
6. Nota maior que a OS: a OS vira Faturado com o valor da nota, e alguém confere com um "check" na Fila do Gabriel
   (mensagem 6).

**Não objetivos**
- Modalidade OBRA (`modalidade = 'obra'`): continua exatamente como hoje (sem selo, sem regra automática).
- Corrigir as 3 OS marcadas Faturado sem execução (Petrópolis 5, Petrópolis 2, `3337153`): é uma correção de dados
  separada, OS por OS, com o ok do Jose depois de conferir a execução no Field (§7).
- Decidir sozinho a nota menor que a OS (faturada em parte): quem decide é o Jose.
- Painel gerencial e e-mail das 08:01: ficam como estão nesta entrega.
- Desligar a repescagem do Financeiro: fica como está (§5.5).

**Anti-objetivos** (se acontecer, falhou mesmo funcionando)
- Uma OS virar Faturado sem ter chegado em `pendFat`.
- O hub reabrir, faturar ou mudar a etapa de uma OS cancelada sozinho.
- Gravar a data da nota como data de aprovação.
- Uma leitura que falha virar zero, "sem nota" ou "coberta".
- A equipe de campo deixar de ver uma OS faturada que ainda não foi executada (Programação, Agenda, Quadro).
- O valor de uma OS mudar sem o valor anterior no histórico e sem aparecer para conferência.

## 4. Caminhos considerados

| Caminho | Como seria | Por que sim / não |
|---|---|---|
| **1. Etapa nova "Faturado – confirmar execução"** (ideia do Jose) | Uma etapa a mais no campo `etapa` | Um campo só, todo mundo vê. Mas a OS sai de Em andamento/Paralisado e some da Programação, Agenda, Quadro e Batimento, que escolhem pelo nome da etapa (≈10 arquivos e o CHECK do banco). E não diz o que falta (executar, aprovar ou fechar), o que logo pediria três etapas novas. |
| **2. Selo ao lado da etapa** (escolhido, mensagem 3) | A etapa continua contando a execução; a nota vira selo; chegando em `pendFat`, vira Faturado sozinha | Mantém os dois rastros. As telas que dependem da etapa não mudam de comportamento. Custo: quem olha só a coluna de etapa precisa ver o selo. |
| **3. Nota = Faturado direto** | `obras_marcar_faturada` aceita qualquer etapa | Descartado: repetiria Petrópolis e `3337153`; hoje perderia o rastreio de 5 OS ainda não executadas. |

Para a data da aprovação (mensagem 4), também foram três caminhos: **A. data em aberto até a real chegar**
(escolhido), B. data da nota como provisória (a conferência teria de sobrescrever data preenchida; a provisória pode
ficar para sempre; o SLA de aprovação conta dias a mais) e C. data da nota como definitiva (grava a data errada; o SLA
mente para sempre).

## 5. O desenho

### 5.1 Conceito

- **OS com nota:** OS SPOT com `obras_spot_faturado_centavos(id) > 0`. `fat_nfse` é a lista de números para a tela
  ("1831, 1874") e passa a ser preenchida também fora de `pendFat` (§5.2). A soma é a prova; a lista é o rótulo.
- **Selos** (textos do mockup, aprovados):
  - `Faturada · NF 1831`: a soma cobre o valor (ou a OS não tem valor), etapa ≠ Faturado e ≠ cancelada.
  - `Faturada em parte · falta R$ 113,00`: soma < `round(valor × 100)`.
  - `Cancelada com nota · NF 1710`: etapa `cancelado`. Vermelho.
  - aviso `nota maior: R$ 624,15`: soma > `round(valor × 100)`. Ao lado do selo, não no lugar dele. Some quando a OS
    vira Faturado, porque aí o valor passa a ser o da nota (§5.2 f).
- **"Faturadas com pendência"** = selo cheio ou em parte, fora de Faturado e de cancelada. Hoje seriam 19 (17 cheias +
  2 em parte), depois que as 5 cobertas em `pendFat` virarem Faturado.

### 5.2 Banco (hub)

Tudo num SQL novo `sdd-sql-obras-faturada-antes-da-etapa.sql`, idempotente, com cabeçalho de estado e rollback, seguindo
`.claude/rules/sql.md`. Guardas com `is not true`; funções `security definer` com `search_path` fixo; sem execute para
`anon`/`authenticated` nas funções internas.

**a. `obras_marcar_faturada`** (mesma assinatura, chamada só pelo Financeiro com a chave de serviço):
- `pendFat`: igual a hoje.
- SPOT em etapa ativa antes de `pendFat` (`definir`, `levantamento`, `andamento`, `paralisado`, `relatorio`,
  `aprovarOS`, `fecharOS`): acrescenta a NFS-e a `fat_nfse` (sem repetir, como na parcial), guarda o último
  `fat_pedido`/`fat_folhas` não vazio e grava uma linha de histórico (bloco `Esteira`, campo novo
  `nota antes da etapa`, para = "NFS-e 1831 · etapa mantida (Em andamento)"; a mesma NFS-e chamada de novo não repete a
  linha). **Não muda etapa, `desde_etapa` nem marco nenhum.** Volta numa chave nova do retorno, `com_selo:
  [{id, etapa}]`.
- SPOT `cancelado`: grava `fat_nfse` e a linha de histórico do mesmo jeito (para o selo vermelho aparecer), não muda
  mais nada e continua em `puladas` (é a pessoa que decide).
- OBRA fora de `pendFat` e OS inexistente: `puladas`, igual a hoje.
- Retorno: `{marcadas, puladas, parciais, com_selo}`.

**b. Regra "chegou em pendFat, vira Faturado"** (`obras_faturar_se_coberta(p_obra uuid)`, interna):
- Trava a linha (`for update`). Só age se a OS é SPOT, está em `pendFat` e `obras_spot_faturado_centavos > 0` e
  (`valor` nulo ou soma ≥ `round(valor × 100)`). Valor nulo vira Faturado como `obras_marcar_faturada` já faz hoje com
  SPOT sem valor em `pendFat`.
- Faz a mesma escrita do caminho cheio de `obras_marcar_faturada`: etapa `faturado`; `marco_relatorio`,
  `marco_fechou_os`, `marco_liberou_fat` e `marco_exec_fim` = `coalesce(…, hoje)`; `marco_faturou` e `desde_etapa` =
  data da nota mais recente que entra na soma (dia de `autorizada_em` em São Paulo; para nota externa, `emitida_em`);
  `etapa_por` = `financeiro@hub` (o mesmo nome que o Financeiro usa). A data da nota em `marco_faturou` é o que a
  repescagem do Financeiro já faz hoje com OS que chegam em `pendFat` depois da nota (`lib/faturamento/entregar.ts:145`
  passa `autorizadaEm`). Os efeitos nos relatórios, que já existem hoje para as repescadas, continuam: o SLA "Pendente
  faturamento → NF" do painel pode dar dias negativos e o e-mail da diretoria de sexta não conta na semana uma OS cuja
  nota é de semana anterior. Registrar em `docs/DIVIDAS.md`; não muda nesta entrega. Histórico no mesmo formato de
  `obras_marcar_faturada` (linha `etapa` "Pendente faturamento → Faturado" e uma por marco que mudou), com motivo
  "NFS-e 1831 já emitida (faturada antes da etapa)".
- Disparada por:
  - gatilho em `obras_obra` depois de `update of etapa, valor`, quando a linha fica em `pendFat` e a etapa ou o valor
    mudou. **Gatilho de restrição adiado até o fim da transação** (`deferrable initially deferred`), para a linha do
    Faturado entrar no histórico **depois** da linha da ida para `pendFat` que a RPC de troca de etapa grava, e para
    olhar o estado final da OS;
  - gatilho em `obras_nota_externa` depois de `insert` (a nota de fora passa a reavaliar; hoje não reavalia).
- Pega todos os caminhos que levam a `pendFat`: ficha, quadro, conferência do ciclo (desk "Resolvido"),
  `obras_enviar_para_faturamento`, correção de valor. "Não cobre" não é erro: a regra simplesmente não age.
- **A regra nunca derruba a transação de quem chamou.** Como roda no fim da transação, fora dos blocos por OS de
  `obras_ciclo_aplicar_conferencia`, um erro ali desfaria a conferência inteira (contra a regra "uma OS que falha não
  desfaz as outras"). Então: erro inesperado dentro da regra é capturado, a OS fica como estava (em `pendFat`, falha
  fechada), e o erro fica visível: linha de histórico "Faturado automático não aplicado: <erro>" e aviso no Ciclo (§5.4,
  "nota cobre o valor, mas a OS não virou Faturado").

**c. `obras_desmarcar_faturada`** (nota cancelada ou devolvida): no SPOT, tira a NFS-e de `fat_nfse` também nas etapas
antes de `pendFat` e na cancelada (hoje só em Faturado/`pendFat`), grava a linha de histórico e não muda etapa. Faturado
que deixa de ser coberto volta para `pendFat`, como hoje.

**d.** `obras_historico_campo_check` passa a aceitar `nota antes da etapa`.

**e. Carga inicial** (`docs/obras/2026-12-16-faturada-antes-da-etapa-carga.sql`, roda **uma vez, com o ok do Jose**,
depois do SQL e da verificação): para cada OS SPOT com nota viva fora de Faturado, preenche `fat_nfse` com os números das
notas que faltam e grava a linha de histórico; depois chama `obras_faturar_se_coberta` nas que estão em `pendFat`.
Esperado em 16/12: 21 OS ganham o selo (17 cheias, 2 em parte, 2 canceladas) e 5 viram Faturado. O script lista antes e
depois e para se os números não baterem. Com o mesmo ok, as 12 OS SPOT que viraram Faturado em dezembro com nota maior
que o valor recebem o ajuste de §5.2 f e entram na lista de conferência (a maior diferença é a `1226-005400`, R$ 352,12 →
R$ 615,04; duas D1000 são de centavos: `3246329` R$ 913,60 → R$ 913,90 e `3344434` R$ 1.600,00 → R$ 1.602,27). A lista
completa fica no script.

**f. Nota maior que a OS** (mensagem 6: "vira faturado e altera o valor da OS para o valor faturado"). Nos dois caminhos
que levam uma OS SPOT com valor a Faturado (o caminho cheio de `obras_marcar_faturada` em `pendFat` e a regra de §5.2 b),
quando a soma das notas passa de `round(valor × 100)`:
- no mesmo update, `valor` passa a ser a soma (em reais), com linha de histórico (campo `valor`, de → para, motivo
  "NFS-e 1925 maior que o valor da OS: valor passa a ser o faturado");
- uma linha na tabela nova `obras_valor_pela_nota`: OS, NFS-e(s), valor antes, valor depois, quando, conferido por,
  conferido em. Leitura: quem tem acesso ao Obras. Sem policy de escrita para `authenticated`: só as funções gravam;
- o "check": RPC `obras_conferir_valor_pela_nota(id)`. Qualquer pessoa com acesso ao Obras (`obras_has_access() is not
  true` recusa; sem e-mail no JWT recusa), grava quem e quando, uma vez só (conferir de novo é recusado com mensagem).
  Ninguém apaga nem edita a linha;
- nota cancelada depois do ajuste (`obras_desmarcar_faturada`) **não** volta o valor sozinha: a linha continua na lista
  e mostra a situação atual da OS; quem confere decide se corrige o valor na ficha;
- nota menor continua "Faturada em parte" (§5.1), mesmo por 1 centavo; não há tolerância. OBRA e SPOT sem valor: nada
  muda.

### 5.3 Aprovação pela nota (mensagem 4)

Vale para a OS em `aprovarOS`, com nota e sem `aprovacao`:
- **Nada muda no banco:** etapa continua `aprovarOS`; o trio `aprovacao` / `os_aprovada` / `marco_os_aprov` continua
  vazio (a regra R7 de nunca divergirem fica intacta).
- Na tela: "aprovada pela nota · data a confirmar" (Base, ficha, Ciclo).
- No Ciclo: a vez passa a ser do **COP**, com "fechar a OS (aprovada pela nota)" (`vezDaOS`). Não entra no extrato de
  cobrança de aprovação (já não entra hoje, por `estaPulada`).
- A data real chega pelos caminhos de hoje, sem mudança: DPSP pela conferência do desk, que já preenche a aprovação
  quando a OS não tem e a anda para Fechar OS (`regras-dpsp.ts`, `ACEITA_APROVACAO`); D1000 pela fila, que já pede
  `aprovarOS` sem aprovação (`obras_ciclo_registrar_aprovacao`).
- O SLA "liberação → OS aprovada" do painel só conta quando a data real chega, como hoje.
- **"Data a confirmar" acompanha a OS** depois de Pend. aprovação, **até Pendente faturamento**: OS com nota, sem
  `aprovacao`, em `aprovarOS`, `fecharOS` ou `pendFat`. **Em Faturado não aparece** (decisão do Jose em 17/12/2026,
  `docs/cliente/2026-12-17-faturada-antes-da-etapa-decisoes.md`; a versão de 16/12 dizia "inclusive em Faturado", e
  em 16/12 eram 68 OS SPOT em Faturado nessa situação). Motivo de acompanhar depois de `aprovarOS`: a fila da D1000 só
  aceita `aprovarOS`, e a conferência DPSP não grava em OS Faturado (`obras_ciclo_aplicar_conferencia` recusa;
  `ACEITA_APROVACAO` não tem `faturado`). Caminhos da data:
  - DPSP: a conferência do desk preenche enquanto a OS não é Faturado (já é assim, também em Fechar OS e `pendFat`). Na
    conferência, o desk "Resolvido" com aprovação anda a OS e grava a data juntos; sem aprovação no desk, a divergência
    segura a OS (já é assim);
  - em qualquer etapa menos cancelada, o bloco Autorização da ficha já aceita a data (fora de `aprovarOS` ele não move a
    OS, regra R17). A ficha mostra "aprovação: data a confirmar" ao lado do campo;
  - a Base ganha a opção "Aprovação a confirmar" no filtro "Nota", para achar as que ninguém preencheu.
  Sem SQL novo para isso: as funções do ciclo e a fila da D1000 não mudam.

### 5.4 Telas do hub

Todas leem o selo da mesma função pura (uma por módulo é aceitável se o tipo de dado for diferente), a partir de
`etapa`, `valor`, `fat_nfse` e da soma do faturado (`obras_ciclo_faturado_lote`, que já existe e já exige acesso ao
Obras). Sem a soma (leitura falhou), o selo mostra só "Faturada · NF …" quando há `fat_nfse`, sem "em parte" nem
"cobre", e nada é escondido.

- **Base** (`app/obras/base/`): selo ao lado da pílula da etapa (`_etiquetas.tsx`); filtro novo "Nota" com
  "Faturadas com pendência" e "Canceladas com nota" (`_regras.ts`, `_filtros.tsx`); nos indicadores, sublinha
  "N já faturadas" em "em andamento" e em "executadas, ainda no fechamento", e um indicador "faturadas com pendência"
  com "N canceladas com nota". A Base lê a soma só das OS com `fat_nfse` fora de Faturado.
- **Ficha** (`app/obras/obra/[id]/`): o selo no topo; bloco "Nota já emitida" (NFS-e, data, valor, % da OS e o que
  falta) quando a OS tem nota e não está Faturado; o passo Faturado do caminho mostra "NF 1831 já emitida"; a
  Autorização mostra "aprovada pela nota · data a confirmar" no caso de §5.3.
- **Programação** (`app/obras/programacao/`): selo no painel da OS e nas linhas onde a etapa aparece; atalho novo
  "Faturadas sem execução" (etapa `definir`, `levantamento`, `andamento` ou `paralisado` com nota). Nada sai da
  Programação, da Agenda nem do Quadro.
- **Ciclo do cliente** (`app/obras/ciclo/`):
  - `naoFaturadoCentavos` desconta a soma do faturado em qualquer etapa (mínimo zero), não só em `pendFat`;
  - "Para olhar" vira três quadros: **"Já faturadas, esperando a etapa"** (agrupado por quem age: COP executar; COP
    fechar a OS, aprovadas pela nota; COP fechar a OS), **"Faturadas em parte"** ("você decide a diferença") e
    **"Canceladas com nota"** (vermelho, "alguém precisa decidir"), mais a linha "nota cobre o valor, mas a OS não virou
    Faturado" quando houver (OS em `pendFat` com a soma ≥ valor: só acontece se a regra falhou);
  - para isso o Ciclo lê também as OS SPOT com nota em `definir`, `levantamento`, `andamento`, `paralisado` e
    `cancelado` (hoje só lê de Relatório a `pendFat`);
  - o extrato de cobrança continua sem OS com nota (já é assim).
- **Fila do Gabriel** (`/obras/ciclo/fila`; mensagem 6: "o alerta fica para o Gabriel naquela tela dele"): seção
  "Valor ajustado pela nota — conferir", com cada ajuste ainda sem check (OS, loja, "R$ 397,12 → R$ 624,15 pela NF 1925",
  data) e o botão "Conferido". Depois do check a linha sai da seção. Qualquer pessoa com acesso ao Obras pode dar o
  check. Leitura que falha mostra "não foi possível ler os ajustes", nunca a seção vazia. Na ficha, a OS ajustada mostra
  "valor ajustado pela nota em dd/mm · a conferir" ou "· conferido por X em dd/mm".

### 5.5 Financeiro (repo `manfac-facilities/financeiro`)

- `lib/faturamento/conferir.ts` (antes de emitir): o aviso "fora de pendente faturamento" passa a dizer o que vai
  acontecer ("A nota sai normalmente. A OS fica na etapa em que está com o selo Faturada e vira Faturado quando chegar em
  Pendente faturamento."). OS **cancelada** ganha texto próprio, em vermelho ("A nota não reabre a OS…"), **dentro da
  confirmação que já existe** ("Conferi as OS", `obras_divergentes`), sem marca nova no banco. Continua sendo
  confirmação, não bloqueio (decisão de 13/10/2026). O texto do mockup "Conferi com o Obras e quero emitir assim mesmo"
  fica como o rótulo dessa mesma confirmação quando há cancelada.
- `lib/faturamento/repositorio-entrega.ts`: o schema do retorno aceita `com_selo` (opcional, padrão `[]`, como foi feito
  com `parciais`).
- **SQL pequeno no Financeiro** (migration numerada em `supabase/hub-install/`): recria só `fin_fat_texto_obras` (de
  `026_fin_faturamento_entrega.sql`) para o evento da nota registrar "com selo (faturada antes da etapa): 0926-016196 em
  Em andamento". Sem tabela nem coluna nova. Sem ela, essas OS somem do texto do evento (o histórico do hub continua
  registrando).
- `lib/faturamento/tela-envio.ts`: OS com selo não conta como "puladas"/problema; ganha o rótulo "faturada antes da
  etapa — o Gestão de Obras segue".
- Repescagem: fica como está. Com a regra do hub, as OS cobertas viram Faturado antes de a repescagem passar; ela vira
  redundante. Registrar em `docs/DIVIDAS.md` do Financeiro.

### 5.6 Ordem de deploy e convivência

1. SQL do hub (§5.2 a–d e f) → teste de comportamento com rollback (`docs/obras/2026-12-16-verificacao-faturada-antes-da-etapa.sql`).
2. SQL pequeno do Financeiro (§5.5) e app do Financeiro.
3. Carga inicial (§5.2 e), com o ok do Jose.
4. App do hub; merge no master só com o SQL aplicado e verificado.

Convivência: SQL novo com Financeiro velho funciona (o zod descarta a chave `com_selo`; só o texto do evento fica sem a
linha e a tela de envio mostra "puladas" até o deploy). Hub velho com SQL novo funciona (o `fat_nfse` preenchido aparece
só no export e na busca da Base).

## 6. Verificação

- Teste de comportamento do SQL (rollback), no mínimo: marcar em cada etapa ativa (etapa e marcos intactos, `fat_nfse`
  com a NF, linha de histórico, chave `com_selo`); marcar a mesma NF duas vezes (sem repetir); cancelada (selo, sem
  mudar etapa, em `puladas`); ir para `pendFat` coberta → Faturado com a data da nota e histórico na ordem certa; ir
  para `pendFat` em parte → fica; corrigir o valor para bater → Faturado; nota externa inserida → reavalia; OBRA →
  igual a hoje; desmarcar em etapa ativa → tira da lista sem mexer na etapa; Faturado que deixa de ser coberto → volta
  para `pendFat`; nota maior em `pendFat` (pelos dois caminhos) → Faturado, valor = soma, histórico com o valor antigo,
  linha em `obras_valor_pela_nota`; check por quem tem acesso (grava quem/quando), recusado sem acesso, sem e-mail e na
  segunda vez; nota maior cancelada depois → valor não volta.
- Testes do app nas funções puras do selo, `vezDaOS`, `naoFaturadoCentavos`, filtros e atalhos.
- Depois da carga: consulta de §2 repetida, esperando 0 OS com nota cobrindo o valor parada em `pendFat` e as 21 com selo.

## 7. Correção separada (fora desta entrega, cada uma com ok do Jose)

- `0826-004428` (PETRÓPOLIS 5) e `0826-013179` (PETRÓPOLIS 2): Faturado desde 11/11, atividade pendente no Field.
  Conferir execução; se não executadas, voltar à etapa real (o selo aparece sozinho).
- `3337153` (D1000): Faturado na carga de 15/12, atividade agendada para 15/12. Mesmo tratamento.
- O caminho que levou as Petrópolis de "Aguardando definição" a Faturado em 11/11 não foi identificado (a função atual
  não faria isso). Fica registrado em `docs/DIVIDAS.md`.

## 8. Decisões tomadas sem o Jose (para ele conferir)

1. Selo e regra só no SPOT; OBRA igual a hoje.
2. A cancelada também ganha `fat_nfse` gravado, para o selo vermelho aparecer.
3. Nota externa inserida passa a reavaliar a OS.
4. `etapa_por` do Faturado automático = `financeiro@hub`, e a data é a da nota mais recente.
5. A repescagem do Financeiro não é desligada.
6. Painel gerencial e e-mail das 08:01 ficam como estão.
7. `marco_faturou` = data da nota, como a repescagem já faz; os efeitos em SLA e e-mail de sexta vão para DIVIDAS.
8. A regra automática nunca derruba a transação de quem chamou; falha fica visível no histórico e no Ciclo.
9. "Data a confirmar" acompanha a OS em qualquer etapa depois de Pend. aprovação; preenche-se na ficha ou pela
   conferência DPSP, sem SQL novo.
10. Cancelada com nota no Financeiro usa a confirmação "Conferi as OS" que já existe, sem marca nova no banco.
11. O check do valor ajustado é de qualquer pessoa com acesso ao Obras, uma vez só, sem texto livre.
12. Nota cancelada depois do ajuste não volta o valor sozinha.
13. Sem tolerância de centavos: 1 centavo a menos fica "em parte"; 1 centavo a mais ajusta o valor.
14. SPOT sem valor que vira Faturado continua sem valor (o ajuste é só para nota maior).

## 9. O que fica para quem constrói

Nomes de funções e componentes, onde ficam as funções puras do selo em cada módulo, o texto exato das linhas de
histórico (dentro do formato de `app/obras/_lib/historico.ts`), estilo fino (seguir o mockup, versão 4) e a forma de ler a soma
na Base, na ficha e na Programação (sempre por `obras_ciclo_faturado_lote` ou equivalente com a mesma porta de acesso).
