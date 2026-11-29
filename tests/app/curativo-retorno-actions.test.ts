import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { TimeSlot } from '@/domain/shared/time-slot';
import { getRepositories } from '@/infrastructure/container';
import { SESSION_COOKIE } from '@/lib/auth/session';
import { clinicScope } from '@/lib/auth/tenant-scope';
import type { DressingRecordBody } from '@/lib/patient-record-schemas';
import {
  buildAppointment,
  buildPatient,
  buildProfessional,
} from '../support/builders';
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

let day = 0;
/** Um dia por consulta: a agenda recusa horário sobreposto. */
const nextSlot = () => {
  day += 1;
  const start = new Date(Date.UTC(2035, 0, day, 9));
  return TimeSlot.create(start, new Date(start.getTime() + 3_600_000));
};

/** Paciente com uma consulta da clínica A. */
async function seed() {
  const r = await repos();
  const patient = buildPatient();
  await r.patients.save(patient);
  const appointment = buildAppointment({
    patientId: patient.id,
    slot: nextSlot(),
  });
  await r.appointments.save(appointment);
  return { patient, appointment };
}

beforeAll(async () => {
  await ensureTestClinics();
});

beforeEach(() => {
  cookieStore.value = undefined;
  refreshed.mockClear();
});

describe('Feature: programar o retorno pela próxima troca do curativo (#963, T6)', () => {
  it('Dado um curativo registrado, Quando a equipe confirma o retorno, Então nasce pendente no dia da troca, entra na trilha e não duplica', async () => {
    const { patient, appointment } = await seed();
    signIn('company_admin');
    const { addDressingRecord, scheduleDressingReturn } = await actions();
    const saved = await addDressingRecord({
      patientId: patient.id,
      body: body(appointment.id),
    });
    const dressingRecordId = (saved.data as { id: string }).id;

    const first = await scheduleDressingReturn({
      patientId: patient.id,
      dressingRecordId,
    });
    const second = await scheduleDressingReturn({
      patientId: patient.id,
      dressingRecordId,
    });

    expect(first.success).toBe(true);
    expect(first.data).toMatchObject({
      patientId: patient.id,
      appointmentId: appointment.id,
      dueDate: '2026-12-02T12:00:00.000Z',
      reason: 'Troca do curativo',
      status: 'pending',
    });
    expect(second.data?.id).toBe(first.data?.id);
    const r = await repos();
    expect(await r.followUps.findAll({ patientId: patient.id })).toHaveLength(
      1,
    );
    const trail = (await r.auditEvents.findAll()).filter(
      (event) => event.resourceId === first.data?.id,
    );
    expect(trail[0]).toMatchObject({
      action: 'create',
      resourceType: 'follow_up',
    });
    // O segundo clique reaproveita o retorno: não entra como outra criação.
    expect(trail).toHaveLength(1);
    expect(first.data?.created).toBe(true);
    expect(second.data?.created).toBe(false);
  });

  it('Dado curativo inexistente, Quando confirma o retorno, Então recusa sem criar retorno', async () => {
    const { patient } = await seed();
    signIn('company_admin');
    const { scheduleDressingReturn } = await actions();

    const result = await scheduleDressingReturn({
      patientId: patient.id,
      dressingRecordId: 'nao-existe',
    });

    expect(result.success).toBe(false);
    const r = await repos();
    expect(await r.followUps.findAll({ patientId: patient.id })).toHaveLength(
      0,
    );
  });

  it('Dado o Profissional sem vínculo, Quando confirma o retorno, Então é barrado (R4)', async () => {
    const { patient } = await seed();
    const r = await repos();
    const professional = buildProfessional();
    await r.professionals.save(professional);
    signIn('profissional', professional.id);
    const { scheduleDressingReturn } = await actions();

    const result = await scheduleDressingReturn({
      patientId: patient.id,
      dressingRecordId: 'qualquer',
    });

    expect(result.success).toBe(false);
  });
});
