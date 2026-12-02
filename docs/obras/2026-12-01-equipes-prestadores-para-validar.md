# Equipes e Prestadores dos SPOTs: listas para o Jose validar

Levantamento de 01/12/2026, só leitura no banco de produção. Nada foi criado nem alterado.
Base: as 437 OS abertas do Gestão de Obras (todas que não estão em faturado nem cancelado).
Nessas OS, o campo "equipe" tem **59 grafias diferentes** e **31 OS estão com ele em branco**.

Legenda: "?" = não tenho certeza, preciso que o Jose confirme.

---

## 1. Resumo para decidir

| Grupo | Quantas grafias hoje | Quantas OS | Resultado depois de limpar |
|---|---|---|---|
| Equipes Manfac | 39 grafias ("MANFAC - 7", "MANFAC-7", "MANFAC 7"...) | 321 | **22 equipes** (números 1, 2, 3, 5, 6, 7, 9, 11, 12, 13, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 26, 28) |
| Pessoas que são a própria equipe (YURI ALAN, JEAN; tabela 4) | 2 grafias | 18 | entram em equipes Manfac já existentes |
| Prestadores | 15 grafias | 39 | **cerca de 10 a 13 prestadores** (vários com dúvida) |
| Não é equipe (marcador, caminhão pipa) | 3 grafias, mais as OS em branco | 28 + 31 em branco | não vão para nenhuma das duas listas |

---

## 2. Lista de EQUIPES (Manfac)

Aqui "Equipes" = a tabela `equipes` que já existe. "Field" = o nome do funcionário no Field Control (o Cockpit copia isso para o banco).
Contagem = OS abertas juntando todas as grafias. Em "grafias" estão as variações encontradas.

| Equipe (nome certo) | OS abertas | Grafias encontradas | Na tabela Equipes hoje | No Field |
|---|---|---|---|---|
| MANFAC - 1 | 16 | MANFAC - 1, MANFAC 1, MANFAC-1 | sim ("MANFAC - 01", manutenção DPSP) | sim ("MANFAC-1") |
| MANFAC - 2 | 21 | MANFAC - 2, MANFAC 2 | sim ("MANFAC - 02") | sim ("MANFAC-2", há outro cadastro "MANFAC-2" inativo) |
| MANFAC - 3 | 17 | MANFAC - 3, Manfac - 3, MANFAC 3 | sim ("MANFAC - 03") | sim |
| MANFAC - 5 | 19 | MANFAC - 5 | sim ("MANFAC - 05") | sim |
| MANFAC - 6 | 14 | MANFAC - 6, MANFAC- 6, MANFAC-6 | sim ("MANFAC - 06", SPOT DPSP) | sim |
| MANFAC - 7 | 17 | MANFAC - 7, MANFAC-7 | sim ("MANFAC - 07", SPOT DPSP) | sim |
| MANFAC - 9 | 7 | MANFAC - 9 | sim ("MANFAC - 09") | sim |
| MANFAC - 11 | 17 | MANFAC - 11, MANFAC- 11 | sim | sim |
| MANFAC - 12 | 3 | MANFAC - 12 | sim | sim |
| MANFAC - 13 | 36 | MANFAC - 13, MANFAC 13 | sim | sim |
| MANFAC - 15 | 2 | MANFAC - 15 | sim | sim |
| **MANFAC - 16** | 2 | MANFAC - 16 | **não tem** | sim (escrito "MANFAC - 16", com 38 atividades de manutenção na janela) |
| MANFAC - 17 | 9 | MANFAC - 17, MANFAC 17 | sim | sim |
| MANFAC - 18 | 3 | MANFAC - 18 | sim | sim |
| MANFAC - 19 | 15 | MANFAC - 19, MANFAC- 19, MANFAC-19 | sim (SPOT DPSP) | sim |
| MANFAC - 20 | 53 (mais 17 de "YURI ALAN", ver tabela 4) | MANFAC - 20 | sim (centro de custo SPOT) | **não tem** |
| **MANFAC - 21** | 19 | MANFAC - 21 | existe, mas **inativa** | existe, mas **inativo** |
| MANFAC - 22 | 3 | MANFAC - 22 | sim | sim |
| **MANFAC - 23** | 28 | MANFAC - 23, MANFAC-23 | **não tem** | sim (o ativo; há outro cadastro "MANFAC-23" inativo) |
| MANFAC - 24 | 8 | MANFAC - 24, MANFAC-24 | sim | sim |
| **MANFAC - 26** | 6 | MANFAC - 26 | **não tem** | **não tem** |
| MANFAC - 28 | 5 | MANFAC - 28, MANFAC- 28 | sim (sem centro de custo) | **não tem** |
| "MANFAC" sem número | 1 | MANFAC | ? (qual equipe?) | ? |

**Equipes na tabela Equipes que não aparecem nas OS abertas de SPOT:** MANFAC - 25 (ativa), MANFAC - 04, 08 e 10 (inativas).
**No Field mas sem OS de SPOT aberta:** MANFAC-4, MANFAC-10, MANFAC-25, e o funcionário "OPERACIONAL" (não é uma equipe, ver seção 6).

**Linhas da tabela Equipes que não são equipe Manfac** (hoje misturadas, 9 linhas ativas): EDUARDO MAIA, GABRIEL VIDAL, JOSE GUILHERME, YURI MOREIRA, PAULO CESAR - TST, FROTAS, e os prestadores ALEXANDRE MONTEIRO - PRESTADOR, ANDERSON CRUZ - PRESTADOR, FELIPE NOVAES - PRESTADOR. Mais "INATIVO" e "ALEX PRESTADOR" (inativos). Se as listas forem separadas, essas linhas precisam sair da lista de Equipes. Proposta: pessoas e FROTAS ficam fora; prestadores migram para a lista de Prestadores.

---

## 3. Lista de PRESTADORES

### 3.1 Prestadores que aparecem nas OS abertas

"Contrato" vem do módulo Gestão de Fornecedores (contratos já aprovados lá). Código do Omie no formato "código - nome".

| Prestador (como está no SPOT) | OS | Quem é no cadastro (Omie) | Contrato no Gestão de Fornecedores | Confiança |
|---|---|---|---|---|
| ANDERSON CRUZ | 12 | 10188186362 - ANDERSON CRUZ DO AMARAL (pessoa física) | **nenhum** | alta |
| PARCEIRO ANDERSON | 2 | provavelmente o mesmo: 10188186362 - ANDERSON CRUZ DO AMARAL | nenhum | ? (também existem 10188194556 - ANDERSON MARQUES DE OLIVEIRA e 10181044955 - ANDERSON SANTANA DA SILVA PESSANHA) |
| PARCEIRO ERLI | 2 | 10185721766 - ERLI RIBEIRO | CT-0017 global DPSP SPOT, 12/11/2026 a 12/11/2027; CT-0018 global PROFARMA SPOT, só 12/11/2026 (já venceu); 4 contratos específicos (CT-0028, 0029, 0030, 0031) | alta |
| FELIPE NOVAES | 2 | 10190896904 - FELIPE NOVAES DA SILVA | 3 contratos específicos (CT-0008, 0026, 0027), **todos vencidos** (último fim 26/11/2026) | alta |
| PRESTADOR PEDRO | 3 | 10198039392 - PEDRO FRANCISCO MARINS JUNIOR | CT-0003 global DPSP SPOT, 01/09/2026 a 30/08/2027 | ? (há outro Pedro: 10185185876 - PEDRO HENRIQUE LIRA FERREIRA FARRANHA DA SILVA, que está marcado como funcionário) |
| PRESTADOR THIAGO | 1 | ? 10264360695 - THIAGO RIBEIRO ANDRADE (sem contrato) ou 10204421473 - 65.273.227 TIAGO ALEX DA SILVA SOUZA (contrato de manutenção Profarma, vencido em 04/11/2026) | ? | ? |
| SUNSET | 4 | 10164893323 - SUNSET SERVICES LTDA (Sunset Controle de Pragas) | CT-0012 global DPSP manutenção predial (vencido em 29/11/2026); CT-0013 global DPSP SPOT até 29/10/2027 | alta |
| PEM DISTRIBUIDORA | 1 | 10164893114 - PEM DISTRIBUIDORA DE AGUA LTDA | CT-0007 global DPSP SPOT, **vencido em 03/11/2026** | alta no cadastro; ? se deve ser prestador ou fornecedor de material (é distribuidora de água) |
| GABRIEL CARDOSO | 1 | 10273324662 - GABRIEL DA SILVA CARDOSO | nenhum | ? (pode ser pessoa da equipe) |
| ALEX | 6 | ? 10164890026 - 22.323.119 ALEX ARAUJO DE OLIVEIRA ou 10295059163 - ALEXANDRE MONTEIRO DA SILVA (já tem linha "ALEXANDRE MONTEIRO - PRESTADOR" e outra "ALEX PRESTADOR" inativa na tabela Equipes) | nenhum nessas pessoas | ? |
| Alexandre | 1 | ? 10295059163 - ALEXANDRE MONTEIRO DA SILVA (ou 10186083558 - ALEXANDRE FARIA CERQUEIRA JUNIOR, que tem contrato global DPSP SPOT de 23/11/2026 a 23/11/2027) | ? | ? |
| EDUMAQ | 1 | **não achei no cadastro** (OS "REPARO DE GERADOR -01", D1000) | nenhum | ? |
| JUAREZ | 1 | **não achei no cadastro** | nenhum | ? |
| PRESTADOR (sem nome) | 1 | ? | ? | ? |
| PARCEIRO (sem nome) | 1 | ? | ? | ? |

Prestadores a decidir pelo Jose: se ALEX, Alexandre, EDUMAQ e JUAREZ são prestadores, quem são.

### 3.2 Prestadores com contrato que ainda não aparecem nas OS abertas

Contratos do Gestão de Fornecedores de quem não está nas OS abertas de SPOT (todos já aprovados). Se a lista de Prestadores vier do cadastro de contratos, estes entram:

| Prestador (código Omie - nome) | Contratos | Vigência | Centro de custo |
|---|---|---|---|
| 10295703505 - 63.518.075 DENIS SOUZA DA SILVA | 1 global | 12/11/2026 a 12/11/2027 | PROFARMA - SPOT MANUTENÇÃO |
| 10204421473 - 65.273.227 TIAGO ALEX DA SILVA SOUZA | 1 global | só 04/11/2026 (vencido) | PROFARMA - MANUTENÇÃO PREDIAL |
| 10296943298 - 66.600.192 SABRINA SANTANNA LARANJEIRAS | 1 global | só 03/11/2026 (vencido) | PROFARMA - SPOT MANUTENÇÃO |
| 10301355703 - ADEMILSON BARBOSA DO NASCIMENTO | 2 globais | 10/11/2026 a 23/11/2027 | PROFARMA - MANUTENÇÃO PREDIAL |
| 10186083558 - ALEXANDRE FARIA CERQUEIRA JUNIOR | 1 global | 23/11/2026 a 23/11/2027 | DPSP - SPOT MANUTENÇÃO |
| 10303386494 - BRUNA TRANSPORTES E SERVICOS DE BELFORD ROXO LTDA | 1 global | 13/11/2026 a 13/11/2027 | PROFARMA - SPOT MANUTENÇÃO |
| 10232711772 - BRUNO MONTEIRO DA SILVA FIGUEIREDO | 1 global | 27/10/2026 a 27/10/2027 | DPSP - MANUTENÇÃO PREDIAL |
| 10164891128 - DAVI CRISTIANO SILVA DE SOUZA | 1 global | 01/09/2026 a 31/08/2028 | DPSP - MANUTENÇÃO PREDIAL |
| 10164891148 - DESINSETIZADORA E DESENTUPIDORA KL LTDA | 2 globais | 24/11/2026 a 24/11/2027 | DPSP - OBRAS; DPSP - SPOT MANUTENÇÃO |
| 10164892261 - INSET COMBAT RIO DE JANEIRO SERVICOS ESPECIALIZADOS LTDA | 1 global | só 09/11/2026 (vencido) | PROFARMA - MANUTENÇÃO PREDIAL |
| 10164892272 - INSETNEW CONTROL SERVICE LTDA | 1 global | só 09/11/2026 (vencido) | DPSP - SPOT MANUTENÇÃO |
| 10164892443 - JOAO DE DEUS MARTINS FILHO | 2 específicos | 26 a 28/11/2026 (vencidos) | DPSP - SPOT MANUTENÇÃO |
| 10164892964 - META-X CONTROLE DE PRAGAS LTDA | 1 global | 06/11/2026 a 06/11/2027 | DPSP - SPOT MANUTENÇÃO |
| 10293199826 - ROTO MARINHO DESENTUPIDORA LTDA | 2 globais | 27/10/2026 a 27/10/2027 | DPSP - MANUTENÇÃO PREDIAL; PROFARMA - SPOT MANUTENÇÃO |

Os centros de custo acima aparecem nos contratos como "10158110143 - DPSP - SPOT MANUTENÇÃO", "10159908536 - PROFARMA - SPOT MANUTENÇÃO" e "10158109996 - DPSP - MANUTENÇÃO PREDIAL".

---

## 4. "Pessoas" que na verdade são uma equipe Manfac (ou ?)

Cruzei com o cadastro de colaboradores do RH (campo "equipe").

| Grafia no SPOT | OS | Quem é | Equipe provável | Confiança |
|---|---|---|---|---|
| YURI ALAN | 17 | YURI ALAN DUARTE ALMEIDA (10186082816 - YURI ALAN DUARTE ALMEIDA), no RH com a equipe "MANFAC 20" | MANFAC - 20 | alta (o RH diz isso); somar às 53 da MANFAC - 20 = 70 |
| JEAN | 1 | JEAN RODRIGO LOPES HERRINGER, no RH com a equipe "MANFAC 17" | MANFAC - 17 | média (só o primeiro nome no SPOT) |
| ? ALEX / Alexandre | 7 | ver tabela 3.1 | ? | ? |

Nenhuma dessas pessoas deve virar uma equipe nova: o que muda é qual equipe Manfac a OS recebe. Peço confirmação do Jose.

---

## 5. NÃO é equipe nem prestador

| Grafia | OS | O que é | Sugestão |
|---|---|---|---|
| Prestador a contratar | 26 | marcador: ainda não há prestador | virar "sem equipe definida" (OS a ser atribuída), não entra em nenhuma lista |
| OUTRO | 1 | marcador genérico | idem |
| CAMINHÃO PIPA | 1 | é um serviço/fornecimento (OS 0826-009258, DP RECREIO 7, já pendente de faturamento) | ? sugiro tratar como prestador/fornecedor ou "sem equipe"; no cadastro existe 10307584467 - AGUAS NEGRAO LOCACAO DE CAMINHOES, MAQUINAS E EQUIPAMENTOS, mas **sem contrato**; não afirmo que seja o mesmo |
| (em branco) | 31 | sem equipe preenchida | continuam "sem equipe" |
| "MANFAC" sem número | 1 | falta o número | ver tabela 2 |

---

## 6. O que o Field mostra e o que dá para cruzar

**Como a equipe aparece no Field.** Cada atividade do Field traz apenas o código do funcionário (um código em letras e números). O nome fica em outra tabela do banco, `technicians` (26 funcionários, 22 ativos), que o Cockpit copia do Field. No Field os funcionários são cadastrados com o **nome da equipe** ("MANFAC-1", "MANFAC-23"...), não com nome de pessoa. Também existe um funcionário "OPERACIONAL", que não é equipe Manfac.

**Sua afirmação de que toda OS de manutenção tem equipe atrelada: confirmada, com ressalva pequena.**
Atividades de serviços que não são "Atividade Spot", agendadas entre 30 dias atrás e 14 dias à frente: **2.153 atividades, 2.131 com equipe (99,0%) e 22 sem (1,0%)**. Das 22 sem equipe, 3 têm equipe na OS mas não na atividade. Ou seja, quase não falha.
Nos SPOT, ao contrário: 259 atividades, 186 com equipe (72%) e 73 sem; e muitas ficam em "OPERACIONAL" (43 na janela).

**Funcionários do Field com atividade de manutenção na janela (30 dias atrás a 14 dias à frente)**

| Funcionário no Field | Manutenção | SPOT |
|---|---|---|
| MANFAC-1 | 190 | 4 |
| MANFAC-2 (ativo) | 114 | 9 |
| MANFAC-3 | 171 | 12 |
| MANFAC-5 | 142 | 8 |
| MANFAC-6 | 0 | 10 |
| MANFAC-7 | 31 | 10 |
| MANFAC-9 | 73 | 4 |
| MANFAC-11 | 162 | 18 |
| MANFAC-12 | 112 | 7 |
| MANFAC-13 | 140 | 15 |
| MANFAC-15 | 251 | 2 |
| MANFAC - 16 | 38 | 0 |
| MANFAC-17 | 74 | 8 |
| MANFAC-18 | 149 | 3 |
| MANFAC-19 | 1 | 8 |
| MANFAC-22 | 177 | 3 |
| MANFAC-23 | 0 | 16 |
| MANFAC-24 | 175 | 2 |
| MANFAC-25 | 127 | 3 |
| OPERACIONAL | 4 | 43 |
| MANFAC-4, MANFAC-10 | 0 | 0 e 1 |
| Inativos: José, MANFAC-2 (duplicado), MANFAC-21, MANFAC-23 (duplicado) | 0 | 0 |

**Conclusão: o cruzamento por equipe é viável**, ligando pelo número da equipe: "MANFAC - 13" (SPOT) = "MANFAC-13" (Field). Se a equipe tem atividade de manutenção agendada no dia, mostra "Manutenção - OS XXX". As exceções:

1. **MANFAC - 20, 26 e 28 não existem como funcionário no Field.** Nunca vão mostrar manutenção, mesmo que façam (MANFAC - 20 é a maior equipe do SPOT, 70 OS). Isso só serve se de fato fazem só SPOT; precisa o Jose confirmar.
2. **Prestadores e pessoas não existem no Field como funcionário**, então o cruzamento só vale para equipes Manfac.
3. **Os nomes são escritos diferente** ("MANFAC-5" no Field, "MANFAC - 05" na tabela Equipes, "MANFAC - 5" no SPOT). Ligar pelo número resolve.
4. **A equipe do SPOT não é copiada do Field.** Nas OS abertas, a equipe que a obra tem no SPOT bate com o funcionário no Field só em parte (por exemplo, das OS "MANFAC - 13", 19 não têm funcionário no Field e 9 têm "MANFAC-13"). Por isso o cruzamento mostra a **agenda de manutenção da equipe**, não a equipe da OS SPOT.
5. As duplicadas inativas no Field ("MANFAC-2", "MANFAC-23") precisam ser ignoradas.

---

## 7. Perguntas só o Jose pode responder

1. As equipes 20, 26 e 28 fazem só SPOT? (Não existem no Field.)
2. MANFAC - 21 deve ser reativada? (Tem 19 OS abertas e está inativa.) E criar 16, 23 e 26?
3. YURI ALAN = MANFAC - 20 e JEAN = MANFAC - 17?
4. ALEX, Alexandre, EDUMAQ, JUAREZ, PRESTADOR e PARCEIRO: quem são?
5. PRESTADOR THIAGO: qual dos dois cadastros? PRESTADOR PEDRO é o Pedro Francisco Marins Junior?
6. PEM DISTRIBUIDORA e CAMINHÃO PIPA: são prestadores ou fornecedores de material?
7. A lista de Prestadores deve exigir contrato? Anderson Cruz (12 OS) e Gabriel Cardoso não têm contrato, e contratos de Felipe Novaes e PEM já venceram. Se exigir, essas OS ficam travadas.
8. "MANFAC" sem número: qual equipe?
