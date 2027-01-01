import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { TimeSlot } from '@/domain/shared/time-slot';
import { getRepositories } from '@/infrastructure/container';
import { SESSION_COOKIE } from '@/lib/auth/session';
import { clinicScope } from '@/lib/auth/tenant-scope';
import { buildAppointment, buildPatient } from '../support/builders';
import { CLINIC_A_ID, ensureTestClinics } from '../support/clinics';
import { jsonRequest } from '../support/request';
import { adminCookieHeader, sessionToken } from '../support/session';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

const cookieStore = { value: undefined as string | undefined };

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
vi.mock('next/cache', () => ({ refresh: vi.fn() }));

const repos = () => getRepositories(clinicScope(CLINIC_A_ID));

let day = 0;
/** Paciente com uma consulta própria, um dia por consulta. */
async function patientWithAppointment() {
  const r = await repos();
  const patient = buildPatient();
  await r.patients.save(patient);
  day += 1;
  const start = new Date(Date.UTC(2018, 0, day, 12));
  const appointment = buildAppointment({
    patientId: patient.id,
    slot: TimeSlot.create(start, new Date(start.getTime() + 3_600_000)),
  });
  await r.appointments.save(appointment);
  return { patient, appointment };
}

/** As duas entradas que registram evolução: a ação da ficha e a rota. */
const entries = {
  ação: async (patientId: string, appointmentId: string) => {
    const { addEvolutionNote } = await import(
      '@/app/(staff)/pacientes/[id]/actions/prontuario'
    );
    const { success, error } = await addEvolutionNote({
      patientId,
      body: { subjective: 'Relato', appointmentId },
    });
    return { success, error };
  },
  rota: async (patientId: string, appointmentId: string) => {
    const { POST } = await import('@/app/api/patients/[id]/evolutions/route');
    const response = await POST(
      jsonRequest(
        `/api/patients/${patientId}/evolutions`,
        'POST',
        { subjective: 'Relato', appointmentId },
        adminCookieHeader(CLINIC_A_ID),
      ),
      { params: Promise.resolve({ id: patientId }) },
    );
    const { success, error } = (await response.json()) as {
      success: boolean;
      error: string | null;
    };
    return { success, error };
  },
};

beforeAll(async () => {
  await ensureTestClinics();
});

beforeEach(() => {
  cookieStore.value = sessionToken(
    'company_admin',
    'admin@clinica.com',
    undefined,
    CLINIC_A_ID,
  );
});

describe.each(Object.keys(entries) as Array<keyof typeof entries>)(
  'Feature: consulta da evolução é do paciente, pela %s (DEV-271, PRO-RN-02)',
  (entry) => {
    it('Dada a consulta do paciente, Quando registra, Então grava com o vínculo', async () => {
      const { patient, appointment } = await patientWithAppointment();

      const result = await entries[entry](patient.id, appointment.id);

      expect(result.success).toBe(true);
      const notes = await (await repos()).evolutions.findByPatientId(
        patient.id,
      );
      expect(notes.map((note) => note.appointmentId)).toEqual([appointment.id]);
    });

    it('Dada a consulta de outro paciente, Quando registra, Então responde não encontrada e nada é gravado', async () => {
      const { patient } = await patientWithAppointment();
      const { appointment } = await patientWithAppointment();

      const result = await entries[entry](patient.id, appointment.id);

      expect(result.success).toBe(false);
      expect(result.error).toMatch(/consulta.*não encontrad/i);
      expect(
        await (await repos()).evolutions.findByPatientId(patient.id),
      ).toHaveLength(0);
    });
  },
);
