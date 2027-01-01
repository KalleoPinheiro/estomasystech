import { describe, expect, it, vi } from 'vitest';
import { AddEvolutionNote } from '@/application/clinical/add-evolution-note';
import type { EvolutionNoteRepository } from '@/domain/clinical/clinical-repositories';
import type { PatientRepository } from '@/domain/patient/patient-repository';
import { buildAppointment, buildPatient } from '../support/builders';

const soap = { subjective: 'Relato', objective: '', assessment: '', plan: '' };

function setup() {
  const patient = buildPatient();
  const own = buildAppointment({ patientId: patient.id });
  const other = buildAppointment({ patientId: 'outro-paciente' });
  const save = vi.fn(async () => undefined);
  const findById = vi.fn(
    async (id: string) => [own, other].find((a) => a.id === id) ?? null,
  );
  const evolutions = { save } as unknown as EvolutionNoteRepository;
  const patients = {
    findById: async () => patient,
  } as unknown as PatientRepository;
  return { patient, own, other, save, findById, evolutions, patients };
}

describe('Feature: evolução ligada à consulta (DEV-271, PRO-RN-02)', () => {
  it('Dada a consulta do paciente, Quando registra, Então a nota guarda a consulta', async () => {
    const s = setup();

    const note = await new AddEvolutionNote(s.evolutions, s.patients, {
      findById: s.findById,
    }).execute({ patientId: s.patient.id, appointmentId: s.own.id, ...soap });

    expect(note.appointmentId).toBe(s.own.id);
    expect(s.save).toHaveBeenCalledTimes(1);
  });

  it.each([null, undefined])(
    'Dada a evolução avulsa (%s), Quando registra, Então grava sem procurar consulta',
    async (appointmentId) => {
      const s = setup();

      const note = await new AddEvolutionNote(s.evolutions, s.patients, {
        findById: s.findById,
      }).execute({ patientId: s.patient.id, appointmentId, ...soap });

      expect(note.appointmentId).toBeNull();
      expect(s.findById).not.toHaveBeenCalled();
      expect(s.save).toHaveBeenCalledTimes(1);
    },
  );

  it('Dada consulta de outro paciente, inexistente ou vazia, Quando registra, Então a resposta é a mesma e nada é gravado', async () => {
    const s = setup();
    const useCase = new AddEvolutionNote(s.evolutions, s.patients, {
      findById: s.findById,
    });

    for (const appointmentId of [s.other.id, 'nao-existe', '']) {
      await expect(
        useCase.execute({ patientId: s.patient.id, appointmentId, ...soap }),
      ).rejects.toThrow(/Consulta.*não encontrad/);
    }
    expect(s.save).not.toHaveBeenCalled();
  });

  it('Dado que não há como conferir a consulta, Quando registra com consulta, Então recusa', async () => {
    const s = setup();

    await expect(
      new AddEvolutionNote(s.evolutions, s.patients).execute({
        patientId: s.patient.id,
        appointmentId: s.own.id,
        ...soap,
      }),
    ).rejects.toThrow(/Consulta.*não encontrad/);
    expect(s.save).not.toHaveBeenCalled();
  });
});
