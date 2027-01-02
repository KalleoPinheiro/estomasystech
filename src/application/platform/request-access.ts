import type { ConfirmationEmailChannel } from '@/application/ports/confirmation-email';
import {
  type AccessRequest,
  MAX_WAITING_REQUESTS,
} from '@/domain/access-request/access-request';
import type { AccessRequestRepository } from '@/domain/access-request/access-request-repository';
import {
  CONFIRMATION_TTL_HOURS,
  hashConfirmationSecret,
  issueConfirmationLink,
} from '@/domain/access-request/confirmation-link';
import { ValidationError } from '@/domain/shared/errors';

export const INVALID_LINK_MESSAGE =
  'Este link não vale mais: ele já foi usado ou passou do prazo. Faça o pedido de novo.';

export const QUEUE_FULL_MESSAGE =
  'A lista de pedidos está cheia no momento. O seu link continua valendo até o prazo dele: tente de novo mais tarde.';

export const CONFIRMATION_SUBJECT =
  'EstomaSysTech: confirme o seu pedido de acesso';

/** Texto fixo: nada do que foi digitado entra no e-mail. */
export function confirmationText(appUrl: string, secret: string): string {
  return (
    'Recebemos um pedido de acesso ao EstomaSysTech com este e-mail.\n\n' +
    'Para confirmar, abra o link e complete os seus dados:\n' +
    `${appUrl}/confirmar-pedido?token=${secret}\n\n` +
    `O link vale por ${CONFIRMATION_TTL_HOURS} horas e só pode ser usado uma vez.\n` +
    'Se não foi você, ignore esta mensagem: sem a confirmação, o pedido é apagado em até 7 dias.\n\n' +
    `Como usamos estes dados: ${appUrl}/pedir-acesso#privacidade`
  );
}

/** Fila do operador cheia? A página avisa, e nenhum pedido novo entra. */
export const isQueueFull = async (
  requests: AccessRequestRepository,
): Promise<boolean> =>
  (await requests.countConfirmed()) >= MAX_WAITING_REQUESTS;

/**
 * Grava o pedido e envia o link de confirmação. Roda depois da resposta: quem
 * pediu nunca sabe, pelo texto ou pelo tempo, se o e-mail já tinha pedido. A
 * vaga no teto vem antes da gravação, para um segundo envio no mesmo dia não
 * matar o link que já saiu.
 */
export class SubmitAccessRequest {
  constructor(
    private readonly requests: AccessRequestRepository,
    private readonly channel: ConfirmationEmailChannel,
    private readonly appUrl: string,
  ) {}

  async execute(draft: AccessRequest, now: Date): Promise<void> {
    if (await isQueueFull(this.requests)) return;
    const slot = await this.channel.reserve(draft.email);
    if (!slot) return;
    try {
      const { request, secret } = issueConfirmationLink(draft, now);
      if (!(await this.requests.replacePending(request))) {
        await slot.release();
        return;
      }
      await slot.send({
        subject: CONFIRMATION_SUBJECT,
        text: confirmationText(this.appUrl, secret),
      });
    } catch (error) {
      await slot.release();
      throw error;
    }
  }
}

/** O pedido dono do link, sem gastar o link: abrir a página não confirma nada. */
export const findRequestByLink = (
  requests: AccessRequestRepository,
  secret: string,
  now: Date,
): Promise<AccessRequest | null> =>
  requests.findPendingByConfirmation(hashConfirmationSecret(secret), now);

/** Confirma o e-mail e guarda CPF e telefone. Dado inválido não gasta o link. */
export class ConfirmAccessRequest {
  constructor(private readonly requests: AccessRequestRepository) {}

  async execute(
    secret: string,
    contact: { cpf: string; phone: string },
    now: Date,
  ): Promise<AccessRequest> {
    const request = await findRequestByLink(this.requests, secret, now);
    if (!request) throw new ValidationError(INVALID_LINK_MESSAGE);
    const confirmed = request.confirm(contact, now);
    const saved = await this.requests.saveTransition(confirmed, 'pending');
    if (!saved) throw new ValidationError(INVALID_LINK_MESSAGE);
    return confirmed;
  }
}

/**
 * Confirma com os limites da fila conferidos na mesma trava: fila cheia recusa
 * sem gastar o link, e fica um pedido aberto por CPF. O repetido sai da fila e
 * a pessoa recebe a mesma resposta: o CPF dos outros pedidos não se descobre
 * por aqui. Devolve `false` no repetido, só para o log.
 */
export const confirmWithinLimits = (
  requests: AccessRequestRepository,
  secret: string,
  contact: { cpf: string; phone: string },
  now: Date,
): Promise<boolean> =>
  requests.exclusively(async (queue) => {
    if (await isQueueFull(queue)) throw new ValidationError(QUEUE_FULL_MESSAGE);
    const confirmed = await new ConfirmAccessRequest(queue).execute(
      secret,
      contact,
      now,
    );
    if (!(await queue.hasOtherConfirmedWithSameCpf(confirmed))) return true;
    await queue.delete(confirmed.id);
    return false;
  });
