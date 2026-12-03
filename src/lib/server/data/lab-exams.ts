import 'server-only';
import { getRepositories } from '@/infrastructure/container';
import { recordAudit } from '@/lib/audit';
import { assertPatientAccessibleToProfessional } from '@/lib/auth/professional-patient-scope';
import type { Session } from '@/lib/auth/session';
import { sessionScope } from '@/lib/auth/tenant-scope';
import { type LabExamDto, toLabExamDto } from '@/lib/dto';

/**
 * Exames laboratoriais seriados da ficha (#967), no molde das outras
 * leituras do prontuário: escopo de empresa pela sessão, R4 do Profissional
 * (sem vínculo = 404) e leitura auditada.
 */
export async function listPatientLabExams(
  session: Session,
  id: string,
): Promise<LabExamDto[]> {
  const { labExams, auditEvents, professionalPatientLinks } =
    await getRepositories(sessionScope(session));
  await assertPatientAccessibleToProfessional(
    session,
    id,
    professionalPatientLinks,
  );
  const rows = await labExams.findByPatientId(id);
  recordAudit(auditEvents, session, {
    action: 'read',
    resourceType: 'lab_exam',
    resourceId: id,
    patientId: id,
  });
  return rows.map(toLabExamDto);
}
