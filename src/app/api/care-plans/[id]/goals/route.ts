import type { NextRequest } from 'next/server';
import { handleRequest } from '@/lib/api-response';
import { requireStaffSession } from '@/lib/auth/require-session';
import { getCarePlanGoalsFor } from '@/lib/server/data/care-plan';

type RouteContext = { params: Promise<{ id: string }> };

/** Metas do plano com a situação de hoje (#966, PRO-RN-56), para a ficha. */
export async function GET(request: NextRequest, context: RouteContext) {
  const guard = requireStaffSession(request);
  if (!guard.ok) return guard.response;

  return handleRequest(async () => {
    const { id } = await context.params;
    return getCarePlanGoalsFor(guard.session, id);
  });
}
