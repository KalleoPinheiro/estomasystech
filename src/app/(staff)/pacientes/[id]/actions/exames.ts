'use server';

import { z } from 'zod';
import { AddLabExam, DeleteLabExam } from '@/application/clinical/lab-exams';
import { CLINIC_STAFF_ROLES } from '@/lib/auth/staff-roles';
import { toLabExamDto } from '@/lib/dto';
import { labExamSchema } from '@/lib/patient-record-schemas';
import { defineAction } from '@/lib/server/define-action';
import { authorizePatientAccess } from '@/lib/server/ficha-authorization';
import { canRoleAccess } from '@/lib/staff-pages';

/**
 * Exames laboratoriais seriados na ficha (#967): gravação/exclusão e trilha
 * vão na mesma transação (ADR-075), com R4 do Profissional (sem vínculo = 404).
 */

const CLINICAL_ROLES = CLINIC_STAFF_ROLES.filter((role) =>
  canRoleAccess('/api/patients/_/anamnesis', role),
);

const idSchema = z.string().min(1).max(100);

export const addLabExam = defineAction({
  access: { kind: 'staff', roles: CLINICAL_ROLES },
  input: z.object({ patientId: idSchema, body: labExamSchema }),
  authorize: (context) =>
    authorizePatientAccess(context, context.input.patientId),
  handler: async ({ input, tx }) =>
    toLabExamDto(
      await new AddLabExam(tx.labExams, tx.patients).execute({
        patientId: input.patientId,
        ...input.body,
      }),
    ),
  audit: ({ input, result }) => ({
    action: 'create',
    resourceType: 'lab_exam',
    resourceId: result.id,
    patientId: input.patientId,
  }),
});

export const deleteLabExam = defineAction({
  access: { kind: 'staff', roles: CLINICAL_ROLES },
  input: z.object({ patientId: idSchema, examId: idSchema }),
  authorize: (context) =>
    authorizePatientAccess(context, context.input.patientId),
  handler: async ({ input, tx }) => {
    await new DeleteLabExam(tx.labExams, tx.patients).execute(input);
    return { deleted: true };
  },
  audit: ({ input }) => ({
    action: 'delete',
    resourceType: 'lab_exam',
    resourceId: input.examId,
    patientId: input.patientId,
  }),
});
