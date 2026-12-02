# Responsáveis internos da Gestão de Obras — lista nova (02/12/2026)

Contexto: o Jose disse no chat "tem que mudar também a lista de responsáveis internos da manfac, oq vc sugere?".
Sugeri um cadastro de responsáveis; ele perguntou se seria agora ou só no hub novo; recomendei a versão mínima agora
(cadastro atualizado, sem tela nova) e a tela no hub novo. Resposta dele (literal):

```
Amanda, Luana, Alexandre, Matheus, Gabriel, Yuri, Anderson. a redistribuição de OS nao vamos fazer agora porque demandaria rever tudo e para o passado acho que nao faz sentido
```

## O que foi feito em 02/12/2026

- A lista "Responsável da obra" da ficha = nomes fixos no código (`RESPONSAVEIS_PISO` = YURI, AMANDA, LUANA, em
  `app/obras/obra/[id]/page.tsx`) unidos a `obras_pessoa` com `area = 'Obras'`. Como os três fixos estão na lista nova,
  bastou gravar em `obras_pessoa` (produção), sem código e sem deploy.
- `obras_pessoa` (área Obras), com nome e e-mail das contas do hub (`auth.users`), o que também liga cada pessoa à
  conta dela no Diário (`resolverChave` lê o e-mail do cadastro antes da convenção):
  AMANDA = Amanda Gomes; LUANA = Luana Souza da Silva; YURI = Yuri Moreira (os três tinham nomes da carga inicial:
  Amanda Ribeiro, Luana Prado, Yuri Nascimento); novos: ALEXANDRE = Alexandre Monteiro da Silva; MATHEUS = Matheus
  Oliveira; GABRIEL = Gabriel Vidal Alvarez de Moraes (gerente); ANDERSON = Anderson Santana da Silva.
- ROBERTA (área Compras) continua no cadastro e fora da lista de responsáveis, como antes.
- Conferido numa ficha SPOT: a lista mostra ALEXANDRE, AMANDA, ANDERSON, GABRIEL, LUANA, MATHEUS, YURI.
- Nenhuma OS foi redistribuída (decisão do Jose acima).
- A tela de cadastro de responsáveis fica para o hub novo.
