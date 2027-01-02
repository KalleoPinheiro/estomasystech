import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { handleRequest } from '@/lib/api-response';
import { requireStaffSession } from '@/lib/auth/require-session';
import { listPatientsPage } from '@/lib/server/data/patients';

const searchSchema = z.object({
  search: z.string().trim().min(2).max(200),
  limit: z.number().int().min(1).max(100).default(20),
  cursor: z.string().optional(),
});

/**
 * Busca de paciente com o termo no corpo (PRO-RN-32): nome, e-mail e telefone
 * não vão na URL, que entra no log de acesso. Mesmo escopo de `GET /api/patients`.
 */
export async function POST(request: NextRequest) {
  const guard = requireStaffSession(request);
  if (!guard.ok) return guard.response;

  let nextCursor: string | null = null;

  return handleRequest(
    async () => {
      const input = searchSchema.parse(await request.json());
      const result = await listPatientsPage(guard.session, input);
      nextCursor = result.nextCursor;
      return result.items;
    },
    () => ({ nextCursor }),
  );
}
