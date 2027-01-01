'use server';

import { z } from 'zod';
import { AddDressingRecord } from '@/application/clinical/add-dressing-record';
import { ScheduleDressingReturn } from '@/application/clinical/schedule-dressing-return';
import { DispenseDressingItems } from '@/application/inventory/dispense-dressing-items';
import { RegisterStockMovement } from '@/application/inventory/register-stock-movement';
import type { DressingContent } from '@/domain/clinical/dressing-record';
import { resolveSessionProfessionalId } from '@/lib/auth/session-professional';
import { toDressingRecordDto, toFollowUpDto } from '@/lib/dto';
import {
  type DressingRecordBody,
  dressingRecordSchema,
} from '@/lib/patient-record-schemas';
import { defineAction } from '@/lib/server/define-action';
import { authorizePatientAccess } from '@/lib/server/ficha-authorization';
import { rolesWithAccessTo } from '@/lib/staff-pages';

/**
 * Curativo em etapas na ficha (#963, T4), no molde da evolução (#552): a
 * gravação e a trilha vão na mesma transação, o Profissional só age sobre
 * paciente com vínculo (R4) e a autoria vem da sessão (#64).
 */

/**
 * O curativo não tem rota `/api` própria: vale a família das sub-rotas do
 * prontuário, a mesma da evolução (ACE-RN-79).
 */
const DRESSING_ROLES = rolesWithAccessTo('/api/patients/_/dressings');

const idSchema = z.string().min(1).max(100);

type LaserRegionBody = {
  wavelengthNm?: number | null;
  joulesPerPoint?: number | null;
  points?: number | null;
};

const region = (value: LaserRegionBody | null | undefined) =>
  value
    ? {
        wavelengthNm: value.wavelengthNm ?? null,
        joulesPerPoint: value.joulesPerPoint ?? null,
        points: value.points ?? null,
      }
    : null;

// Dividido em etapas para manter a complexidade cognitiva ≤ 10 (regra 4).
const preparationOf = (body: DressingRecordBody) => ({
  painBefore: body.painBefore ?? null,
  removal: body.removal ?? null,
  cleansingMethod: body.cleansingMethod ?? null,
  cleansingSolution: body.cleansingSolution ?? null,
  debridementType: body.debridementType ?? null,
  debridementResult: body.debridementResult ?? null,
  adjuvantTherapy: body.adjuvantTherapy ?? null,
});

const coveringOf = (body: DressingRecordBody) => ({
  periwoundProtection: body.periwoundProtection ?? null,
  primaryCover: body.primaryCover,
  secondaryCover: body.secondaryCover ?? null,
  fixation: body.fixation ?? null,
  guidance: body.guidance ?? null,
  painAfter: body.painAfter ?? null,
  nextChangeOn: body.nextChangeOn,
});

const laserOf = (laser: DressingRecordBody['laser']) =>
  laser
    ? {
        bed: region(laser.bed),
        edge: region(laser.edge),
        periwound: region(laser.periwound),
        pdt: laser.pdt,
        ilib: laser.ilib,
      }
    : null;

const toContent = (body: DressingRecordBody): DressingContent => ({
  ...preparationOf(body),
  ...coveringOf(body),
  laser: laserOf(body.laser),
});

export const addDressingRecord = defineAction({
  access: { kind: 'staff', roles: DRESSING_ROLES },
  input: z.object({ patientId: idSchema, body: dressingRecordSchema }),
  authorize: (context) =>
    authorizePatientAccess(context, context.input.patientId),
  handler: async ({ input, session, tx }) => {
    const professionalId = await resolveSessionProfessionalId(
      session,
      tx.userAccounts,
    );
    const record = await new AddDressingRecord(tx).execute({
      patientId: input.patientId,
      appointmentId: input.body.appointmentId,
      conditionId: input.body.conditionId ?? null,
      professionalId,
      content: toContent(input.body),
      items: input.body.items,
    });
    // Baixa dos insumos na mesma transação (T5, D1): sem saldo vira aviso, não bloqueia.
    const stockWarnings = await new DispenseDressingItems(
      tx.supplies,
      new RegisterStockMovement(
        tx.supplies,
        tx.stockMovements,
        tx.appointments,
        tx.supplyBatches,
      ),
    ).execute(record);
    // Curativo com profissional concede/renova o vínculo, como a evolução (RBAC-19/20).
    if (professionalId) {
      await tx.professionalPatientLinks.ensureLink(
        professionalId,
        input.patientId,
      );
    }
    return { ...toDressingRecordDto(record), stockWarnings };
  },
  audit: ({ input, result }) => ({
    action: 'create',
    resourceType: 'curativo',
    resourceId: result.id,
    patientId: input.patientId,
  }),
});

/**
 * Retorno pela próxima troca (#963, T6; D6): a data do curativo só sugere, e
 * a equipe confirma na ficha. Nasce pendente, ligado à consulta do curativo.
 */
export const scheduleDressingReturn = defineAction({
  access: { kind: 'staff', roles: DRESSING_ROLES },
  input: z.object({ patientId: idSchema, dressingRecordId: idSchema }),
  authorize: (context) =>
    authorizePatientAccess(context, context.input.patientId),
  handler: async ({ input, tx }) => {
    const { followUp, created } = await new ScheduleDressingReturn(
      tx.dressingRecords,
      tx.followUps,
    ).executeWithOutcome(input);
    return { ...toFollowUpDto(followUp), created };
  },
  // Confirmar de novo devolve o retorno que já existe: não é outra criação.
  audit: ({ input, result }) =>
    result.created
      ? {
          action: 'create',
          resourceType: 'follow_up',
          resourceId: result.id,
          patientId: input.patientId,
        }
      : null,
});
