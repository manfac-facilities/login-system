# Carga "faturada antes da etapa" — saída em produção (21/12/2026)

Parte A rodada em 21/12/2026 ~17h (só leitura, `supabase db query --read-only`), depois do SQL do hub (13/13 OK) e do Financeiro 060 aplicados e do deploy do Financeiro.

## A1 — OS SPOT com nota viva fora de Faturado (22)

| OS | etapa | valor | soma notas | resultado previsto | entram na lista | lista hoje |
|---|---|---|---|---|---|---|
| 0826-005453 | cancelado | 619 | 619.00 | Cancelada com nota | 0000000001710 |  |
| 3199171 | cancelado | 368.26 | 368.26 | Cancelada com nota | 0000000001522 |  |
| 0926-016193 | andamento | 47423.5 | 47423.50 | Faturada | 0000000001874 |  |
| 0926-016196 | andamento | 30148.15 | 30148.15 | Faturada | 0000000001831 |  |
| 1226-009039 | andamento | 732.12 | 732.12 | Faturada | 0000000001905 |  |
| 1226-006604 | aprovarOS | 397.12 | 397.12 | Faturada | 0000000001897 |  |
| 1226-006635 | aprovarOS | 307.12 | 307.12 | Faturada | 0000000001911 |  |
| 1226-007748 | aprovarOS | 397.12 | 397.12 | Faturada | 0000000001930 |  |
| 1226-009041 | fecharOS | 397.12 | 397.12 | Faturada | 0000000001898 |  |
| 1226-009043 | fecharOS | 262.12 | 262.12 | Faturada | 0000000001894 |  |
| 1226-009046 | fecharOS | 524.62 | 524.62 | Faturada | 0000000001906 |  |
| 1226-009069 | fecharOS | 397.12 | 397.12 | Faturada | 0000000001921 |  |
| 1226-005080 | relatorio | 352.12 | 352.12 | Faturada | 0000000001944 |  |
| 1226-008863 | relatorio | 1052.12 | 1052.12 | Faturada | 0000000001919 |  |
| 1226-005600 | aprovarOS | 397.12 | 624.15 | Faturada (nota maior) | 0000000001925 |  |
| 0726-018280 | pendFat | 574.96 | 461.96 | Faturada em parte |  | 0000000001798 |
| 0826-008756 | pendFat | 918.52 | 918.51 | Faturada em parte |  | 0000000001890 |
| 1126-018559 | pendFat | 648.37 | 648.37 | vira Faturado |  | 0000000001914 |
| 1126-018563 | pendFat | 1029.62 | 1029.62 | vira Faturado |  | 0000000001912 |
| 1126-018576 | pendFat | 1029.62 | 1029.62 | vira Faturado |  | 0000000001896 |
| 1126-018684 | pendFat | 745.87 | 745.87 | vira Faturado |  | 0000000001918 |
| 1226-007495 | pendFat | 194.62 | 194.62 | vira Faturado |  | 0000000001899 |

## A2 — SPOT Faturado de dezembro com nota maior (12, lista fixa)

| OS | fat_nfse | marco_faturou | valor hoje | soma notas | conferência |
|---|---|---|---|---|---|
| 0726-018452 | 0000000001891 | 2026-12-14 | 692.12 | 800.96 | bate |
| 0826-004044 | 0000000001815 | 2026-12-11 | 1293.54 | 1362.52 | bate |
| 1226-005400 | 0000000001956 | 2026-12-15 | 352.12 | 615.04 | bate |
| 1226-007966 | 0000000001957 | 2026-12-15 | 727.12 | 835.96 | bate |
| 1226-007967 | 0000000001949 | 2026-12-15 | 682.12 | 790.96 | bate |
| 1226-007968 | 0000000001943 | 2026-12-15 | 772.12 | 880.96 | bate |
| 1226-007969 | 0000000001936 | 2026-12-15 | 682.12 | 790.96 | bate |
| 1226-007970 | 0000000001953 | 2026-12-15 | 717.12 | 825.96 | bate |
| 1226-007971 | 0000000001940 | 2026-12-15 | 607.12 | 715.96 | bate |
| 2735992 | 0000000001863 | 2026-12-11 | 1001.56 | 1101.56 | bate |
| 3246329 | 0000000001868 | 2026-12-11 | 913.6 | 913.90 | bate |
| 3344434 | 0000000001848 | 2026-12-11 | 1600 | 1602.27 | bate |

## Parte B — rodada em 21/12/2026 17:17 com o ok do Jose (`supabase db query --remote`, lock_timeout 5s, transaction_timeout 60s)

Commit feito. Invariantes `RESUMO: 4/4 OK`. As diferenças de 16/12 (17 com selo, 13 cheias, 15 linhas) são a OS a menos da Parte A de hoje.

| n | item | quantidade | esperado em 16/12 | resultado / detalhe |
|---|---|---|---|---|
| 1 | OS SPOT com selo (nota viva, fora de Faturado) | 17 | 18 | diferente de 16/12: conferir com a parte A do dia |
| 2 |   cheias (Faturada) | 13 | 14 | diferente de 16/12: conferir com a parte A do dia |
| 3 |   em parte (Faturada em parte) | 2 | 2 | igual a 16/12 |
| 4 |   canceladas com nota | 2 | 2 | igual a 16/12 |
| 5 | viraram Faturado na carga (passo 3) | 5 | 5 | igual a 16/12 |
| 6 | linhas "nota antes da etapa" gravadas (passo 2; as pendFat não ganham linha) | 15 | 16 | diferente de 16/12: conferir com a parte A do dia |
| 7 | ajustes de valor pela nota gravados (passo 4), esperando conferência | 12 | 12 | OK |
| 8 | SPOT em Pendente faturamento com nota que cobre o valor | 0 | 0 | OK |
| 9 | SPOT com selo com número de nota fora da lista | 0 | 0 | OK |
| 10 | SPOT Faturado de dezembro com nota maior que o valor | 0 | 0 | OK |
| 99 | RESUMO: 4/4 OK |  |  |  |
| 101 | 0826-005453 (cancelado) |  |  | passo 2: fat_nfse: (vazia) -> 0000000001710 · com linha "nota antes da etapa" |
| 102 | 0926-016193 (andamento) |  |  | passo 2: fat_nfse: (vazia) -> 0000000001874 · com linha "nota antes da etapa" |
| 103 | 0926-016196 (andamento) |  |  | passo 2: fat_nfse: (vazia) -> 0000000001831 · com linha "nota antes da etapa" |
| 104 | 1226-005080 (relatorio) |  |  | passo 2: fat_nfse: (vazia) -> 0000000001944 · com linha "nota antes da etapa" |
| 105 | 1226-005600 (aprovarOS) |  |  | passo 2: fat_nfse: (vazia) -> 0000000001925 · com linha "nota antes da etapa" |
| 106 | 1226-006604 (aprovarOS) |  |  | passo 2: fat_nfse: (vazia) -> 0000000001897 · com linha "nota antes da etapa" |
| 107 | 1226-006635 (aprovarOS) |  |  | passo 2: fat_nfse: (vazia) -> 0000000001911 · com linha "nota antes da etapa" |
| 108 | 1226-007748 (aprovarOS) |  |  | passo 2: fat_nfse: (vazia) -> 0000000001930 · com linha "nota antes da etapa" |
| 109 | 1226-008863 (relatorio) |  |  | passo 2: fat_nfse: (vazia) -> 0000000001919 · com linha "nota antes da etapa" |
| 110 | 1226-009039 (andamento) |  |  | passo 2: fat_nfse: (vazia) -> 0000000001905 · com linha "nota antes da etapa" |
| 111 | 1226-009041 (fecharOS) |  |  | passo 2: fat_nfse: (vazia) -> 0000000001898 · com linha "nota antes da etapa" |
| 112 | 1226-009043 (fecharOS) |  |  | passo 2: fat_nfse: (vazia) -> 0000000001894 · com linha "nota antes da etapa" |
| 113 | 1226-009046 (fecharOS) |  |  | passo 2: fat_nfse: (vazia) -> 0000000001906 · com linha "nota antes da etapa" |
| 114 | 1226-009069 (fecharOS) |  |  | passo 2: fat_nfse: (vazia) -> 0000000001921 · com linha "nota antes da etapa" |
| 115 | 3199171 (cancelado) |  |  | passo 2: fat_nfse: (vazia) -> 0000000001522 · com linha "nota antes da etapa" |
| 116 | 1126-018559 (pendFat) |  |  | passo 3: etapa: Pendente faturamento -> Faturado |
| 117 | 1126-018563 (pendFat) |  |  | passo 3: etapa: Pendente faturamento -> Faturado |
| 118 | 1126-018576 (pendFat) |  |  | passo 3: etapa: Pendente faturamento -> Faturado |
| 119 | 1126-018684 (pendFat) |  |  | passo 3: etapa: Pendente faturamento -> Faturado |
| 120 | 1226-007495 (pendFat) |  |  | passo 3: etapa: Pendente faturamento -> Faturado |
| 121 | 0726-018452 (faturado) |  |  | passo 4: valor: 692.12 -> 800.96 (NFS-e 0000000001891) |
| 122 | 0826-004044 (faturado) |  |  | passo 4: valor: 1293.54 -> 1362.52 (NFS-e 0000000001815) |
| 123 | 1226-005400 (faturado) |  |  | passo 4: valor: 352.12 -> 615.04 (NFS-e 0000000001956) |
| 124 | 1226-007966 (faturado) |  |  | passo 4: valor: 727.12 -> 835.96 (NFS-e 0000000001957) |
| 125 | 1226-007967 (faturado) |  |  | passo 4: valor: 682.12 -> 790.96 (NFS-e 0000000001949) |
| 126 | 1226-007968 (faturado) |  |  | passo 4: valor: 772.12 -> 880.96 (NFS-e 0000000001943) |
| 127 | 1226-007969 (faturado) |  |  | passo 4: valor: 682.12 -> 790.96 (NFS-e 0000000001936) |
| 128 | 1226-007970 (faturado) |  |  | passo 4: valor: 717.12 -> 825.96 (NFS-e 0000000001953) |
| 129 | 1226-007971 (faturado) |  |  | passo 4: valor: 607.12 -> 715.96 (NFS-e 0000000001940) |
| 130 | 2735992 (faturado) |  |  | passo 4: valor: 1001.56 -> 1101.56 (NFS-e 0000000001863) |
| 131 | 3246329 (faturado) |  |  | passo 4: valor: 913.6 -> 913.90 (NFS-e 0000000001868) |
| 132 | 3344434 (faturado) |  |  | passo 4: valor: 1600 -> 1602.27 (NFS-e 0000000001848) |

Conferido depois, por fora da carga: 15 linhas "nota antes da etapa" de carga-faturada-antes-da-etapa@hub; as 5 em Faturado por financeiro@hub (marco_faturou 14/12) com 5 linhas de etapa; 12 ajustes a conferir somando R$ 1.196,35; 0726-018280 e 0826-008756 seguem em Pendente faturamento; nenhuma SPOT com selo sem número. No Financeiro, lote Spot DPSP dez/2026: 28 ok, 10 com selo, 0 vermelhas.
