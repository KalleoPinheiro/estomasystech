import type { NextRequest } from 'next/server';
import { CreateCondition } from '@/application/clinical/create-condition';
import { getRepositories } from '@/infrastructure/container';
import { handleRequest } from '@/lib/api-response';
import { recordAudit } from '@/lib/audit';
import { assertPatientAccessibleToProfessional } from '@/lib/auth/professional-patient-scope';
import { requireStaffSession } from '@/lib/auth/require-session';
import { writeScope } from '@/lib/auth/tenant-scope';
import { toConditionDto } from '@/lib/dto';
import { conditionSchema } from '@/lib/patient-record-schemas';
import { listPatientConditions } from '@/lib/server/data/patient-record';

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  const guard = requireStaffSession(request);
  if (!guard.ok) return guard.response;

  return handleRequest(async () =>
    listPatientConditions(guard.session, (await context.params).id),
  );
}

export async function POST(request: NextRequest, context: RouteContext) {
  const guard = requireStaffSession(request);
  if (!guard.ok) return guard.response;

  return handleRequest(async () => {
    const { id } = await context.params;
    const body = conditionSchema.parse(await request.json());
    const { conditions, patients, auditEvents, professionalPatientLinks } =
      await getRepositories(writeScope(guard.session));
    await assertPatientAccessibleToProfessional(
      guard.session,
      id,
      professionalPatientLinks,
    );
    const condition = await new CreateCondition(conditions, patients).execute({
      patientId: id,
      kind: body.kind,
      title: body.title,
      stomaType: body.stomaType ?? null,
      startedAt: body.startedAt ? new Date(body.startedAt) : null,
      notes: body.notes ?? null,
      etiology: body.etiology ?? null,
      chronicity: body.chronicity ?? null,
      recurrent: body.recurrent ?? null,
      surgeryUrgency: body.surgeryUrgency,
      preopMarking: body.preopMarking,
      permanence: body.permanence,
      construction: body.construction,
      quadrant: body.quadrant,
    });
    recordAudit(auditEvents, guard.session, {
      action: 'create',
      resourceType: 'condition',
      resourceId: condition.id,
      patientId: id,
    });
    return toConditionDto(condition);
  });
}
