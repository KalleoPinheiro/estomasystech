import 'server-only';
import { cache } from 'react';
import { practiceOf } from '@/domain/professional/solo-practice';
import { getRepositories } from '@/infrastructure/container';
import type { Session } from '@/lib/auth/session';
import { resolveSessionProfessionalId } from '@/lib/auth/session-professional';
import { sessionScope } from '@/lib/auth/tenant-scope';
import type { SoloModeDto } from '@/lib/dto';
import { logError } from '@/lib/log-error';
import { countLinkedTriageQueue } from './triage';

export type Practice =
  | { kind: 'solo'; professionalId: string; solo: SoloModeDto }
  | { kind: 'team'; professionalId: string };

async function readPractice(session: Session): Promise<Practice | null> {
  const { userAccounts, professionals, dataSubjectRequests } =
    await getRepositories(sessionScope(session));
  const professionalId = await resolveSessionProfessionalId(
    session,
    userAccounts,
  );
  if (!professionalId) return null;
  const kind = practiceOf(professionalId, await professionals.findAll());
  if (kind !== 'solo') return kind && { kind, professionalId };

  const [pendingTriage, requests] = await Promise.all([
    countLinkedTriageQueue(session),
    dataSubjectRequests.listByStatus('pending'),
  ]);
  return {
    kind,
    professionalId,
    solo: { pendingTriage, pendingDataRequests: requests.length },
  };
}

/**
 * Como a conta Admin da sessão trabalha (DEV-273): sozinha, em equipe ou
 * `null` (outro papel, ou Admin que não atende). Falha de leitura não derruba
 * a tela: vai ao log e vale a visão completa, a mesma de quem tem equipe.
 */
export const getPractice = cache(
  async (session: Session): Promise<Practice | null> => {
    if (session.role !== 'company_admin') return null;
    try {
      return await readPractice(session);
    } catch (error) {
      logError('Modo de quem atende sozinha: falha de leitura', error);
      return null;
    }
  },
);

/** Só quem atende sozinha: pendências que o menu curto precisa mostrar. */
export async function getSoloMode(
  session: Session,
): Promise<SoloModeDto | null> {
  const practice = await getPractice(session);
  return practice?.kind === 'solo' ? practice.solo : null;
}
