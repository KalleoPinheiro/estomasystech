import { beforeAll, describe, expect, it, vi } from 'vitest';
import { TimeSlot } from '@/domain/shared/time-slot';
import { getRepositories } from '@/infrastructure/container';
import { SESSION_COOKIE } from '@/lib/auth/session';
import { clinicScope } from '@/lib/auth/tenant-scope';
import type { DressingRecordBody } from '@/lib/patient-record-schemas';
import { buildAppointment, buildPatient } from '../support/builders';
import { CLINIC_A_ID, ensureTestClinics } from '../support/clinics';
import { sessionToken } from '../support/session';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

const cookieStore = { value: undefined as string | undefined };
const refreshed = vi.fn();

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === SESSION_COOKIE && cookieStore.value !== undefined
        ? { name, value: cookieStore.value }
        : undefined,
  }),
  headers: async () => ({ get: () => '203.0.113.9' }),
}));
vi.mock('next/navigation', () => ({ redirect: vi.fn(), forbidden: vi.fn() }));
vi.mock('next/cache', () => ({ refresh: () => refreshed() }));

const signIn = (
  role: Parameters<typeof sessionToken>[0],
  professionalId: string | null = null,
) => {
  cookieStore.value = sessionToken(
    role,
    `${role}@clinica.com`,
    undefined,
    CLINIC_A_ID,
    professionalId,
  );
};

const actions = () => import('@/app/(staff)/pacientes/[id]/actions/curativo');
const repos = () => getRepositories(clinicScope(CLINIC_A_ID));

const body = (
  appointmentId: string,
  extra: Partial<DressingRecordBody> = {},
): DressingRecordBody => ({
  appointmentId,
  primaryCover: 'Alginato de cálcio',
  nextChangeOn: '2026-12-02',
  items: [],
  ...extra,
});

beforeAll(async () => {
  await ensureTestClinics();
});

describe('Feature: servidor recusa curativo em consulta futura (#1026)', () => {
  it('Dado consulta futura, Quando a equipe força o registro, Então recusa com mensagem clara e nada grava', async () => {
    const r = await repos();
    const patient = buildPatient();
    await r.patients.save(patient);
    const start = new Date(Date.UTC(2099, 5, 1, 9));
    const appointment = buildAppointment({
      patientId: patient.id,
      slot: TimeSlot.create(start, new Date(start.getTime() + 3_600_000)),
    });
    await r.appointments.save(appointment);
    signIn('company_admin');
    const { addDressingRecord } = await actions();

    const result = await addDressingRecord({
      patientId: patient.id,
      body: body(appointment.id),
    });

    expect(result.success).toBe(false);
    expect(result.error).toBe(
      'O curativo é registrado numa consulta de hoje ou já realizada',
    );
    expect(
      await (await repos()).dressingRecords.findByPatientId(patient.id),
    ).toEqual([]);
  });
});
