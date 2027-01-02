import 'server-only';
import { getRepositories } from '@/infrastructure/container';
import { isSharedEmailOn } from '@/infrastructure/email/shared-email-channel';
import type { Session } from '@/lib/auth/session';
import { sessionScope } from '@/lib/auth/tenant-scope';

export interface FirstSteps {
  schedule: boolean;
  procedures: boolean;
  email: boolean;
}

/**
 * O que quem atende sozinha já configurou (DEV-273): a grade foi salva alguma
 * vez, há procedimento ativo no catálogo e há canal de e-mail, próprio ou o
 * compartilhado (ADR-125). Só presença, sem decifrar a chave do canal.
 */
export async function readFirstSteps(session: Session): Promise<FirstSteps> {
  const { scheduleConfig, procedures, clinicChannels } = await getRepositories(
    sessionScope(session),
  );
  const [schedule, catalog, email] = await Promise.all([
    scheduleConfig.get(),
    procedures.findAll(),
    clinicChannels.findStatus('email'),
  ]);
  return {
    schedule: schedule !== null,
    procedures: catalog.some((procedure) => procedure.isActive),
    email: email !== null || isSharedEmailOn(),
  };
}
