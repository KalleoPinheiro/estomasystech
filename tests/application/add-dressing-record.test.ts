import { describe, expect, it, vi } from 'vitest';
import {
  AddDressingRecord,
  type AddDressingRecordRepos,
} from '@/application/clinical/add-dressing-record';
import { NotFoundError } from '@/domain/shared/errors';

describe('Feature: Registrar curativo em etapas (#963, T4)', () => {
  it('Dado paciente inexistente, Quando registra, Então responde não encontrado e nada grava', async () => {
    const save = vi.fn();
    const repos = {
      dressingRecords: { save },
      patients: { findById: vi.fn(async () => null) },
    } as unknown as AddDressingRecordRepos;

    const attempt = new AddDressingRecord(repos).execute({
      patientId: 'pac-x',
      appointmentId: 'apt-1',
      content: { primaryCover: 'Hidrocoloide', nextChangeOn: '2031-01-05' },
      items: [],
    } as never);

    await expect(attempt).rejects.toBeInstanceOf(NotFoundError);
    expect(save).not.toHaveBeenCalled();
  });
});
