const sendMail = jest.fn()
jest.mock('nodemailer', () => ({ createTransport: () => ({ sendMail }) }))

import { enviarEmail } from '../enviar'

const base = { para: ['a@x.com'], assunto: 'A', html: '<p>a</p>', texto: 'a', anexos: [] }

describe('enviarEmail', () => {
  beforeEach(() => {
    sendMail.mockReset().mockResolvedValue({})
    process.env.SMTP_HOST = 'smtp.x'
    process.env.SMTP_USUARIO = 'u'
    process.env.SMTP_SENHA = 's'
    process.env.SMTP_REMETENTE = 'envio@manfac.com.br'
  })

  it('passa replyTo só quando responderPara vem', async () => {
    await enviarEmail(base)
    expect(sendMail.mock.calls[0][0]).not.toHaveProperty('replyTo')
    expect(sendMail.mock.calls[0][0].from).toBe('"Manfac" <envio@manfac.com.br>')
    await enviarEmail({ ...base, responderPara: 'gabriel@manfac.com.br' })
    expect(sendMail.mock.calls[1][0].replyTo).toBe('gabriel@manfac.com.br')
  })

  it('usa nomeRemetente só quando o remetente não traz nome', async () => {
    await enviarEmail({ ...base, nomeRemetente: 'Gabriel Manfac' })
    expect(sendMail.mock.calls[0][0].from).toBe('"Gabriel Manfac" <envio@manfac.com.br>')
    process.env.SMTP_REMETENTE = 'Outro <envio@manfac.com.br>'
    await enviarEmail({ ...base, nomeRemetente: 'Gabriel Manfac' })
    expect(sendMail.mock.calls[1][0].from).toBe('Outro <envio@manfac.com.br>')
  })
})
