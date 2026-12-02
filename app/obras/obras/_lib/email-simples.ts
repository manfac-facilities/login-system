/**
 * E-mail simples `local@dominio.tld`: sem espaço, vírgula, `<>` nem segundo `@`.
 * É a regra do Reply-To em `enviarEmail` e a do `responder_para` do extrato ao
 * cliente: a mesma constante, para as duas nunca divergirem. Fica fora de
 * `enviar.ts` para quem só valida não carregar o nodemailer.
 */
export const EMAIL_SIMPLES = /^[^\s,<>@]+@[^\s,<>@]+\.[^\s,<>@]+$/
