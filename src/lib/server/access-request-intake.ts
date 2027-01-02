import 'server-only';
import {
  confirmWithinLimits,
  findRequestByLink,
  isQueueFull,
  SubmitAccessRequest,
} from '@/application/platform/request-access';
import { appUrlFromEnv } from '@/application/reminders/portal-url';
import type { AccessRequest } from '@/domain/access-request/access-request';
import { getRepositories } from '@/infrastructure/container';
import {
  confirmationEmailChannel,
  confirmationsExhausted,
} from '@/infrastructure/email/confirmation-email-channel';
import {
  type SharedEmailConfig,
  sharedEmailConfigFromEnv,
} from '@/infrastructure/email/shared-email-channel';
import { systemScope } from '@/lib/auth/tenant-scope';
import { logError } from '@/lib/log-error';
import { logger } from '@/lib/observability/logger';

/**
 * Entrada pública do pedido de acesso (DEV-274). Único ponto sem sessão que
 * toca `access_requests`: as páginas e as rotas passam por aqui.
 */

export interface AccessRequestIntake {
  email: SharedEmailConfig;
  appUrl: string;
  /** Para onde a pessoa escreve sobre os próprios dados; aparece no aviso. */
  contact: string;
}

/**
 * Fechada por padrão: só abre com o canal compartilhado ligado, `APP_URL`
 * absoluta e `ACCESS_REQUEST_CONTACT_EMAIL`, a chave própria da página.
 */
export function openIntake(): AccessRequestIntake | null {
  const contact = process.env.ACCESS_REQUEST_CONTACT_EMAIL?.trim();
  const email = sharedEmailConfigFromEnv();
  const appUrl = appUrlFromEnv();
  return contact && email && appUrl ? { contact, email, appUrl } : null;
}

const accessRequests = async () =>
  (await getRepositories(systemScope())).accessRequests;

export const isIntakeQueueFull = async (): Promise<boolean> =>
  isQueueFull(await accessRequests());

/**
 * Por que nenhum pedido entra agora; `null` = pode pedir. Não olha o e-mail: a
 * resposta é a mesma para todos.
 */
export async function intakeNotice(): Promise<string | null> {
  if (await isIntakeQueueFull()) {
    return 'A lista de pedidos está cheia no momento. Tente de novo em alguns dias.';
  }
  return (await confirmationsExhausted())
    ? 'Já enviamos todas as confirmações de hoje. Tente de novo amanhã.'
    : null;
}

/** Depois da resposta; a falha só vai para o log, sem dado da pessoa. */
export async function submitAccessRequest(
  intake: AccessRequestIntake,
  draft: AccessRequest,
): Promise<void> {
  try {
    await new SubmitAccessRequest(
      await accessRequests(),
      confirmationEmailChannel(intake.email),
      intake.appUrl,
    ).execute(draft, new Date());
  } catch (error) {
    logError('Pedido de acesso: falha ao enviar a confirmação', error);
  }
}

/** O que a tela de confirmação mostra para a pessoa conferir; `null` = link sem valor. */
export async function previewAccessRequest(
  secret: string,
): Promise<{ fullName: string; registry: string } | null> {
  const request = await findRequestByLink(
    await accessRequests(),
    secret,
    new Date(),
  );
  return request && { fullName: request.fullName, registry: request.registry };
}

export async function confirmAccessRequest(
  secret: string,
  contact: { cpf: string; phone: string },
): Promise<void> {
  const kept = await confirmWithinLimits(
    await accessRequests(),
    secret,
    contact,
    new Date(),
  );
  if (!kept) logger.info('Pedido de acesso: repetido, fica o que já esperava');
}
