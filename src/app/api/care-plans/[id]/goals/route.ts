import type { NextRequest } from 'next/server';
import { getRepositories } from '@/infrastructure/container';
import { handleRequest } from '@/lib/api-response';
import { assertClinicalResourceAccessible } from '@/lib/auth/clinical-resource-scope';
import { requireStaffSession } from '@/lib/auth/require-session';
import { sessionScope } from '@/lib/auth/tenant-scope';
import { getCarePlanGoalsFor } from '@/lib/server/data/care-plan';

type RouteContext = { params: Promise<{ id: string }> };

/** Metas do plano com a situação de hoje (#966, PRO-RN-56), para a ficha. */
export async function GET(request: NextRequest, context: RouteContext) {
  const guard = requireStaffSession(request);
  if (!guard.ok) return guard.response;

  return handleRequest(async () => {
    const { id } = await context.params;
    // R4 no handler (#186): Profissional sem vínculo com o paciente do plano = 404.
    await assertClinicalResourceAccessible(
      guard.session,
      'carePlan',
      id,
      await getRepositories(sessionScope(guard.session)),
    );
    return getCarePlanGoalsFor(guard.session, id);
  });
}
