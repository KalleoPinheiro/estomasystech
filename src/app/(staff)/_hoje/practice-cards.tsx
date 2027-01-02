import { cookies } from 'next/headers';
import type { Session } from '@/lib/auth/session';
import {
  FIRST_STEPS_HIDDEN_COOKIE,
  WAS_SOLO_COOKIE,
} from '@/lib/practice-cookies';
import { type FirstSteps, readFirstSteps } from '@/lib/server/data/first-steps';
import { loadBlock } from '@/lib/server/data/load-block';
import { getPractice } from '@/lib/server/data/practice';
import { FirstStepsCard, RememberSolo, TeamGrewNotice } from './practice-notes';

const isDone = (steps: FirstSteps) =>
  steps.schedule && steps.procedures && steps.email;

/**
 * Topo da tela Hoje de quem administra e atende (DEV-273). Sozinha: o que
 * falta configurar, até acabar ou ela ocultar neste aparelho. Com a equipe
 * recém-crescida: o aviso de que o menu completo voltou. Falha de leitura não
 * ocupa a tela: o cartão é só ajuda.
 */
export async function PracticeCards({ session }: { session: Session }) {
  const practice = await getPractice(session);
  if (!practice) return null;
  const store = await cookies();
  const { professionalId } = practice;

  if (practice.kind === 'team') {
    return store.get(WAS_SOLO_COOKIE)?.value === professionalId ? (
      <TeamGrewNotice />
    ) : null;
  }

  const hidden = store.get(FIRST_STEPS_HIDDEN_COOKIE)?.value === professionalId;
  const { data } = await loadBlock(() => readFirstSteps(session));
  return (
    <>
      <RememberSolo professionalId={professionalId} />
      {data && !hidden && !isDone(data) && (
        <FirstStepsCard steps={data} professionalId={professionalId} />
      )}
    </>
  );
}
