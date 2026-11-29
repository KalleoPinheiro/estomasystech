import { beforeAll, describe, expect, it } from 'vitest';
import {
  type DressingContent,
  DressingRecord,
} from '@/domain/clinical/dressing-record';
import { Supply } from '@/domain/inventory/supply';
import { NotFoundError } from '@/domain/shared/errors';
import { TimeSlot } from '@/domain/shared/time-slot';
import { getRepositories } from '@/infrastructure/container';
import type { Session } from '@/lib/auth/session';
import { clinicScope } from '@/lib/auth/tenant-scope';
import {
  DRESSING_APPOINTMENT_OPTIONS_MAX,
  listPatientDressings,
} from '@/lib/server/data/dressings';
import {
  buildAppointment,
  buildPatient,
  buildProfessional,
} from '../../support/builders';
import {
  CLINIC_A_ID,
  CLINIC_B_ID,
  ensureTestClinics,
} from '../../support/clinics';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

const session = (
  role: Session['role'],
  clinicId: string,
  professionalId: string | null = null,
) =>
  ({
    role,
    subject: `${role}@clinica.com`,
    clinicId,
    professionalId,
  }) as unknown as Session;

const content: DressingContent = {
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
  nextChangeOn: '2026-12-02',
  laser: null,
};

let day = 0;
/** Um dia por consulta: a agenda recusa horário sobreposto. */
const nextSlot = (year = 2032) => {
  day += 1;
  const start = new Date(Date.UTC(year, 0, day, 9));
  return TimeSlot.create(start, new Date(start.getTime() + 3_600_000));
};

/** Depois de todas as consultas semeadas: todas já aconteceram. */
const LATER = new Date('2040-01-01T12:00:00Z');

beforeAll(async () => {
  await ensureTestClinics();
});

describe('Feature: aba de curativos lida no servidor (#963, T4b)', () => {
  it('Dado consultas em vários estados e insumos ativos e inativos, Quando a equipe lê a aba, Então só vêm as consultas que recebem curativo, da mais nova, e os insumos ativos', async () => {
    const repos = await getRepositories(clinicScope(CLINIC_A_ID));
    const patient = buildPatient();
    await repos.patients.save(patient);
    const older = buildAppointment({
      patientId: patient.id,
      slot: nextSlot(),
    }).complete();
    const newer = buildAppointment({
      patientId: patient.id,
      slot: nextSlot(),
    });
    const cancelled = buildAppointment({
      patientId: patient.id,
      slot: nextSlot(),
    }).cancel();
    for (const appointment of [older, newer, cancelled]) {
      await repos.appointments.save(appointment);
    }
    const active = Supply.create({
      name: 'Hidrofibra',
      unit: 'un',
      minQty: 0,
      priceCents: 100,
      category: 'cobertura',
    });
    const inactive = Supply.create({
      name: 'Fora de linha',
      unit: 'un',
      minQty: 0,
      priceCents: 100,
    }).deactivate();
    await repos.supplies.save(active);
    await repos.supplies.save(inactive);
    const record = DressingRecord.create({
      patientId: patient.id,
      appointmentId: newer.id,
      content,
    });
    await repos.dressingRecords.save(record);

    const dto = await listPatientDressings(
      session('company_admin', CLINIC_A_ID),
      patient.id,
      LATER,
    );

    expect(dto.records.map((r) => r.id)).toEqual([record.id]);
    expect(dto.appointments).toEqual([
      {
        id: newer.id,
        startsAt: newer.slot.start.toISOString(),
        procedure: 'Troca de bolsa',
      },
      {
        id: older.id,
        startsAt: older.slot.start.toISOString(),
        procedure: 'Troca de bolsa',
      },
    ]);
    expect(dto.supplies).toContainEqual({
      id: active.id,
      name: 'Hidrofibra',
      unit: 'un',
      category: 'cobertura',
    });
    expect(dto.supplies.map((s) => s.id)).not.toContain(inactive.id);
    const trail = await repos.auditEvents.findAll({ patientId: patient.id });
    expect(trail).toContainEqual(
      expect.objectContaining({ action: 'read', resourceType: 'curativo' }),
    );
  });

  it(`Dado mais de ${DRESSING_APPOINTMENT_OPTIONS_MAX} consultas, Quando lê a aba, Então oferece só as ${DRESSING_APPOINTMENT_OPTIONS_MAX} mais novas`, async () => {
    const repos = await getRepositories(clinicScope(CLINIC_A_ID));
    const patient = buildPatient();
    await repos.patients.save(patient);
    const saved = [];
    for (let i = 0; i <= DRESSING_APPOINTMENT_OPTIONS_MAX; i += 1) {
      const appointment = buildAppointment({
        patientId: patient.id,
        slot: nextSlot(2033),
      });
      await repos.appointments.save(appointment);
      saved.push(appointment);
    }

    const dto = await listPatientDressings(
      session('company_admin', CLINIC_A_ID),
      patient.id,
      LATER,
    );

    expect(dto.appointments).toHaveLength(DRESSING_APPOINTMENT_OPTIONS_MAX);
    expect(dto.appointments.map((a) => a.id)).not.toContain(saved[0]?.id);
  });

  it('Dado curativo e consulta de um paciente da clínica B, Quando a clínica A lê a aba, Então não vê nada da outra empresa', async () => {
    const repos = await getRepositories(clinicScope(CLINIC_B_ID));
    const patient = buildPatient();
    await repos.patients.save(patient);
    const appointment = buildAppointment({
      patientId: patient.id,
      slot: nextSlot(2034),
    });
    await repos.appointments.save(appointment);
    await repos.dressingRecords.save(
      DressingRecord.create({
        patientId: patient.id,
        appointmentId: appointment.id,
        content,
      }),
    );

    const dto = await listPatientDressings(
      session('company_admin', CLINIC_A_ID),
      patient.id,
      LATER,
    );

    expect(dto.records).toEqual([]);
    expect(dto.appointments).toEqual([]);
  });

  it('Dado paciente sem vínculo, Quando o Profissional lê a aba, Então 404 (R4)', async () => {
    const repos = await getRepositories(clinicScope(CLINIC_A_ID));
    const patient = buildPatient();
    await repos.patients.save(patient);
    const professional = buildProfessional();
    await repos.professionals.save(professional);

    await expect(
      listPatientDressings(
        session('profissional', CLINIC_A_ID, professional.id),
        patient.id,
      ),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('Dado consulta passada, consulta mais tarde hoje e consulta futura, Quando lê a aba, Então oferece só a de hoje e a passada, a de hoje primeiro (#1025)', async () => {
    const repos = await getRepositories(clinicScope(CLINIC_A_ID));
    const patient = buildPatient();
    await repos.patients.save(patient);
    const at = (iso: string) =>
      TimeSlot.create(
        new Date(iso),
        new Date(new Date(iso).getTime() + 3_600_000),
      );
    const past = buildAppointment({
      patientId: patient.id,
      slot: at('2036-03-09T13:00:00Z'),
    });
    const laterToday = buildAppointment({
      patientId: patient.id,
      slot: at('2036-03-10T20:00:00Z'),
    });
    const tomorrow = buildAppointment({
      patientId: patient.id,
      slot: at('2036-03-11T13:00:00Z'),
    });
    for (const appointment of [past, laterToday, tomorrow]) {
      await repos.appointments.save(appointment);
    }

    const dto = await listPatientDressings(
      session('company_admin', CLINIC_A_ID),
      patient.id,
      new Date('2036-03-10T12:00:00Z'),
    );

    expect(dto.appointments.map((a) => a.id)).toEqual([laterToday.id, past.id]);
  });

  it('Dado só consulta futura, Quando lê a aba, Então não oferece consulta', async () => {
    const repos = await getRepositories(clinicScope(CLINIC_A_ID));
    const patient = buildPatient();
    await repos.patients.save(patient);
    await repos.appointments.save(
      buildAppointment({ patientId: patient.id, slot: nextSlot(2037) }),
    );

    const dto = await listPatientDressings(
      session('company_admin', CLINIC_A_ID),
      patient.id,
      new Date('2036-12-31T12:00:00Z'),
    );

    expect(dto.appointments).toEqual([]);
  });
});
