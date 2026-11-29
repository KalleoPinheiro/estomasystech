import { beforeAll, describe, expect, it } from 'vitest';
import {
  type DressingContent,
  DressingRecord,
} from '@/domain/clinical/dressing-record';
import { FollowUp } from '@/domain/followup/follow-up';
import { TimeSlot } from '@/domain/shared/time-slot';
import { zonedInstant } from '@/domain/shared/time-zone';
import { getRepositories } from '@/infrastructure/container';
import type { Session } from '@/lib/auth/session';
import { clinicScope } from '@/lib/auth/tenant-scope';
import { listPatientDressings } from '@/lib/server/data/dressings';
import { buildAppointment, buildPatient } from '../../support/builders';
import { CLINIC_A_ID, ensureTestClinics } from '../../support/clinics';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

const session = {
  role: 'company_admin',
  subject: 'company_admin@clinica.com',
  clinicId: CLINIC_A_ID,
  professionalId: null,
} as unknown as Session;

const content = (nextChangeOn: string): DressingContent => ({
  painBefore: null,
  removal: null,
  cleansingMethod: null,
  cleansingSolution: null,
  debridementType: null,
  debridementResult: null,
  adjuvantTherapy: null,
  periwoundProtection: null,
  primaryCover: 'Alginato',
  secondaryCover: null,
  fixation: null,
  guidance: null,
  painAfter: null,
  nextChangeOn,
  laser: null,
});

beforeAll(async () => {
  await ensureTestClinics();
});

describe('Feature: situação do retorno de cada curativo na ficha (#1030)', () => {
  it('Dado um curativo com retorno pendente, um atrasado, um de hoje e um anonimizado, Quando lê a aba, Então marca programado e atrasado e deixa os outros livres', async () => {
    const repos = await getRepositories(clinicScope(CLINIC_A_ID));
    const patient = buildPatient();
    await repos.patients.save(patient);
    const appointment = buildAppointment({
      patientId: patient.id,
      slot: TimeSlot.create(
        new Date('2038-02-01T12:00:00Z'),
        new Date('2038-02-01T13:00:00Z'),
      ),
    });
    await repos.appointments.save(appointment);
    const record = (nextChangeOn: string) =>
      DressingRecord.create({
        patientId: patient.id,
        appointmentId: appointment.id,
        content: content(nextChangeOn),
      });
    const scheduled = record('2026-11-20');
    const overdue = record('2026-11-27');
    const today = record('2026-11-28');
    const future = record('2026-12-05');
    const anonymized = DressingRecord.restore({
      id: crypto.randomUUID(),
      patientId: patient.id,
      appointmentId: appointment.id,
      createdAt: new Date('2026-11-01T12:00:00Z'),
      content: null,
    });
    for (const r of [scheduled, overdue, today, future, anonymized]) {
      await repos.dressingRecords.save(r);
    }
    await repos.followUps.save(
      FollowUp.create({
        patientId: patient.id,
        appointmentId: appointment.id,
        dueDate: zonedInstant(2026, 11, 20, 12, 0),
        reason: 'Troca do curativo',
      }),
    );

    const dto = await listPatientDressings(
      session,
      patient.id,
      new Date('2026-11-28T15:00:00Z'),
    );

    expect(dto.returnStates).toEqual({
      [scheduled.id]: 'scheduled',
      [overdue.id]: 'overdue',
    });
  });
});
