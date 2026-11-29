import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClinicalCondition } from '@/domain/clinical/clinical-condition';
import { Supply } from '@/domain/inventory/supply';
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
  const start = new Date(Date.UTC(2019, 0, day, 9));
  return TimeSlot.create(start, new Date(start.getTime() + 3_600_000));
};

/** Paciente com uma consulta e um insumo da clínica A. */
async function seed() {
  const r = await repos();
  const patient = buildPatient();
  await r.patients.save(patient);
  const appointment = buildAppointment({
    patientId: patient.id,
    slot: nextSlot(),
  });
  await r.appointments.save(appointment);
  const supply = Supply.create({
    name: 'Alginato',
    unit: 'un',
    minQty: 0,
    priceCents: 2000,
  });
  await r.supplies.save(supply);
  return { patient, appointment, supply };
}

beforeAll(async () => {
  await ensureTestClinics();
});

beforeEach(() => {
  cookieStore.value = undefined;
  refreshed.mockClear();
});

describe('Feature: registrar o curativo em etapas na ficha (#963, T4)', () => {
  it('Dado o Admin, Quando registra com laser e insumo, Então grava, audita sem conteúdo e entra na exportação do titular', async () => {
    const { patient, appointment, supply } = await seed();
    signIn('company_admin');
    const { addDressingRecord } = await actions();

    const result = await addDressingRecord({
      patientId: patient.id,
      body: body(appointment.id, {
        painBefore: 5,
        laser: {
          bed: { wavelengthNm: 660, joulesPerPoint: 1, points: 6 },
          edge: null,
          periwound: null,
          pdt: false,
          ilib: true,
        },
        items: [
          { role: 'cobertura_primaria', supplyId: supply.id, quantity: 2 },
        ],
      }),
    });

    expect(result.success).toBe(true);
    const saved = result.data as NonNullable<typeof result.data>;
    expect(saved).toMatchObject({
      patientId: patient.id,
      appointmentId: appointment.id,
      conditionId: null,
      items: [{ role: 'cobertura_primaria', supplyId: supply.id, quantity: 2 }],
    });
    expect(saved.content).toMatchObject({
      painBefore: 5,
      primaryCover: 'Alginato de cálcio',
      laser: { ilib: true, bed: { wavelengthNm: 660 } },
    });
    const r = await repos();
    expect(
      await r.dressingRecords.findByAppointmentId(appointment.id),
    ).toHaveLength(1);
    const trail = (await r.auditEvents.findAll()).filter(
      (event) => event.resourceId === saved.id,
    );
    expect(trail).toHaveLength(1);
    expect(trail[0]).toMatchObject({
      action: 'create',
      resourceType: 'curativo',
    });
    expect(JSON.stringify(trail[0])).not.toContain('Alginato de cálcio');
    expect(refreshed).toHaveBeenCalledTimes(1);

    const { loadPatientDataExport } = await import(
      '@/application/patients/load-patient-data-export'
    );
    const { toPatientExportDto } = await import('@/lib/dto/patient-export');
    const exported = toPatientExportDto(
      await loadPatientDataExport(r, patient),
    );
    expect(exported.dressingRecords.map((d) => d.id)).toEqual([saved.id]);
  });

  it('Dado insumo com saldo e outro sem, Quando registra, Então baixa o que tem, liga à consulta e avisa o resto', async () => {
    const { patient, appointment, supply: empty } = await seed();
    const r = await repos();
    const gaze = Supply.create({
      name: 'Gaze',
      unit: 'un',
      minQty: 0,
      priceCents: 50,
    }).registerEntry(10);
    await r.supplies.save(gaze);
    signIn('company_admin');
    const { addDressingRecord } = await actions();

    const result = await addDressingRecord({
      patientId: patient.id,
      body: body(appointment.id, {
        items: [
          { role: 'cobertura_secundaria', supplyId: gaze.id, quantity: 2 },
          { role: 'fixacao', supplyId: gaze.id, quantity: 1 },
          { role: 'cobertura_primaria', supplyId: empty.id, quantity: 1 },
        ],
      }),
    });

    expect(result.success).toBe(true);
    expect(result.data?.stockWarnings).toEqual([
      'Estoque insuficiente de Alginato: precisa 1, há 0',
    ]);
    const after = await repos();
    expect((await after.supplies.findById(gaze.id))?.stockQty).toBe(7);
    const movements = await after.stockMovements.findByAppointmentId(
      appointment.id,
    );
    expect(
      movements.map((m) => [m.supplyId, m.type, m.quantity, m.reason]),
    ).toEqual([[gaze.id, 'out', 3, 'Curativo']]);
  });

  it('Dado ferida do paciente, Quando registra ligado a ela, Então guarda a ferida', async () => {
    const { patient, appointment } = await seed();
    const condition = ClinicalCondition.create({
      patientId: patient.id,
      kind: 'wound',
      title: 'Lesão por pressão sacral',
    });
    await (await repos()).conditions.save(condition);
    signIn('company_admin');
    const { addDressingRecord } = await actions();

    const result = await addDressingRecord({
      patientId: patient.id,
      body: body(appointment.id, { conditionId: condition.id }),
    });

    expect(result.data).toMatchObject({ conditionId: condition.id });
  });

  const conditionFor = (wrong: string, otherPatientCondition: string) => {
    if (wrong === 'condition') return otherPatientCondition;
    return wrong === 'missing-condition' ? 'nao-existe' : null;
  };

  it.each([
    ['consulta de outro paciente', 'appointment'],
    ['ferida de outro paciente', 'condition'],
    ['ferida inexistente', 'missing-condition'],
    ['insumo inexistente', 'supply'],
  ] as const)(
    'Dado %s, Quando registra, Então recusa como não encontrado e nada grava nem audita',
    async (_, wrong) => {
      const { patient, appointment } = await seed();
      const other = await seed();
      const condition = ClinicalCondition.create({
        patientId: other.patient.id,
        kind: 'wound',
        title: 'Outra ferida',
      });
      await (await repos()).conditions.save(condition);
      signIn('company_admin');
      const { addDressingRecord } = await actions();
      const auditBefore = (await (await repos()).auditEvents.findAll()).length;

      const result = await addDressingRecord({
        patientId: patient.id,
        body: body(
          wrong === 'appointment' ? other.appointment.id : appointment.id,
          {
            conditionId: conditionFor(wrong, condition.id),
            items:
              wrong === 'supply'
                ? [{ role: 'solucao', supplyId: 'nao-existe', quantity: 1 }]
                : [],
          },
        ),
      });

      expect(result.success).toBe(false);
      expect(result.error).toMatch(/não encontrad/i);
      const r = await repos();
      expect(await r.dressingRecords.findByPatientId(patient.id)).toEqual([]);
      expect((await r.auditEvents.findAll()).length).toBe(auditBefore);
    },
  );

  it('Dado cobertura primária em branco, Quando registra, Então devolve a mensagem do domínio', async () => {
    const { patient, appointment } = await seed();
    signIn('company_admin');
    const { addDressingRecord } = await actions();

    const result = await addDressingRecord({
      patientId: patient.id,
      body: body(appointment.id, { primaryCover: '  ' }),
    });

    expect(result.success).toBe(false);
    expect(result.error).toBe('Informe a cobertura primária do curativo.');
  });

  it('Dado o Profissional vinculado, Quando registra, Então a autoria vem da sessão', async () => {
    const { patient, appointment } = await seed();
    const r = await repos();
    const professional = buildProfessional();
    await r.professionals.save(professional);
    await r.professionalPatientLinks.ensureLink(professional.id, patient.id);
    signIn('profissional', professional.id);
    const { addDressingRecord } = await actions();

    const result = await addDressingRecord({
      patientId: patient.id,
      body: body(appointment.id),
    });

    expect(result.data).toMatchObject({ professionalId: professional.id });
  });

  it('Dada a sessão do paciente, Quando tenta registrar, Então a ação recusa e nada grava', async () => {
    const { patient, appointment } = await seed();
    signIn('patient');
    const { addDressingRecord } = await actions();

    const result = await addDressingRecord({
      patientId: patient.id,
      body: body(appointment.id),
    });

    expect(result.success).toBe(false);
    expect(
      await (await repos()).dressingRecords.findByPatientId(patient.id),
    ).toEqual([]);
  });
});
