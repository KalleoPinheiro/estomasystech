import type { NextRequest } from 'next/server';
import { fail, handleRequest } from '@/lib/api-response';
import { requireStaffSession } from '@/lib/auth/require-session';
import { listPatientAppointmentsFor } from '@/lib/server/data/agenda-lookup';

/** Consultas de um paciente, para a busca da Agenda (AGE-RN-34). */
export async function GET(request: NextRequest) {
  const guard = requireStaffSession(request);
  if (!guard.ok) return guard.response;

  // Só o id entra na URL: nome de paciente não vai para log de acesso.
  const patientId = request.nextUrl.searchParams.get('patientId');
  if (!patientId) {
    return fail('Parâmetro obrigatório: patientId', 400);
  }
  return handleRequest(() =>
    listPatientAppointmentsFor(guard.session, patientId),
  );
}
