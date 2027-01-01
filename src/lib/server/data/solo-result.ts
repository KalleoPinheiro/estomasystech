import 'server-only';
import { getRepositories } from '@/infrastructure/container';
import type { Session } from '@/lib/auth/session';
import { resolveSessionProfessionalId } from '@/lib/auth/session-professional';
import { sessionScope } from '@/lib/auth/tenant-scope';
import type { PayoutsResponseDto, SoloResultDto } from '@/lib/dto';
import { buildMonthSummary } from './month-summary';

/**
 * Resultado do mês de quem atende sozinha (DEV-268): há exatamente uma
 * profissional ativa na empresa e a conta Admin da sessão está ligada a ela.
 * `null` nos demais casos, e a tela segue com a visão da clínica. O tipo da
 * empresa (CPF ou CNPJ) não entra na conta: ele não diz o tamanho da equipe.
 *
 * Os números são os do resumo do mês que o Admin já vê em Hoje e em
 * `GET /api/summary` (faturas emitidas no mês): nada é calculado de novo aqui.
 */
export async function getSoloResultFor(
  session: Session,
  payouts: PayoutsResponseDto,
): Promise<SoloResultDto | null> {
  if (session.role !== 'company_admin') return null;
  const active = payouts.rows.filter((row) => row.active);
  if (active.length !== 1) return null;

  const { userAccounts } = await getRepositories(sessionScope(session));
  const own = await resolveSessionProfessionalId(session, userAccounts);
  if (own !== active[0].professionalId) return null;

  const { billing } = await buildMonthSummary(session, payouts.period);
  return {
    receivedCents: billing.paidCents,
    receivableCents: billing.pendingCents,
  };
}
