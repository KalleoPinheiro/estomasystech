import type { NextRequest } from 'next/server';
import { handleRequest } from '@/lib/api-response';
import { requireStaffSession } from '@/lib/auth/require-session';
import { listAccessRequests } from '@/lib/server/data/platform';

/** Pedidos de acesso (DEV-274): só o super_admin chega à família `platform`. */
export async function GET(request: NextRequest) {
  const guard = requireStaffSession(request);
  if (!guard.ok) return guard.response;

  return handleRequest(() => listAccessRequests(guard.session));
}
