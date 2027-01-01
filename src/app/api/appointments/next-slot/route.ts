import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { handleRequest } from '@/lib/api-response';
import { requireStaffSession } from '@/lib/auth/require-session';
import { suggestNextSlotFor } from '@/lib/server/data/agenda-lookup';

const querySchema = z.object({
  date: z.iso.date(),
  durationMinutes: z.coerce.number().int().min(1).max(1440),
  professionalId: z.string().min(1).optional(),
  advance: z.literal('1').optional(),
});

/** Primeiro horário de atendimento futuro, para abrir a nova consulta (AGE-RN-33). */
export async function GET(request: NextRequest) {
  const guard = requireStaffSession(request);
  if (!guard.ok) return guard.response;

  return handleRequest(() => {
    const { date, advance, ...query } = querySchema.parse(
      Object.fromEntries(request.nextUrl.searchParams),
    );
    return suggestNextSlotFor(guard.session, {
      ...query,
      day: date,
      advance: advance === '1',
    });
  });
}
