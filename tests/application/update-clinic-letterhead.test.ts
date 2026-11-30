import { describe, expect, it, vi } from 'vitest';
import { UpdateClinicLetterhead } from '@/application/clinic/update-clinic-letterhead';
import { Clinic } from '@/domain/clinic/clinic';
import type { ClinicRepository } from '@/domain/clinic/clinic-repository';
import { NotFoundError, ValidationError } from '@/domain/shared/errors';

const clinic = Clinic.restore({
  id: 'c1',
  name: 'Clínica',
  createdBy: 'a',
  createdAt: new Date(),
});

const build = (found: Clinic | null) => {
  const saveLetterhead = vi.fn(async (_clinic: Clinic) => undefined);
  const findById = vi.fn(async (_id: string) => found);
  const repo = { findById, saveLetterhead } as unknown as ClinicRepository;
  return {
    useCase: new UpdateClinicLetterhead(repo),
    saveLetterhead,
    findById,
  };
};

describe('Feature: Admin define o timbre dos documentos (#965)', () => {
  it('Dados cor e rodapé válidos, Quando salvar, Então grava só o timbre da clínica pedida e devolve a escolha', async () => {
    const { useCase, saveLetterhead, findById } = build(clinic);

    const letterhead = await useCase.execute('c1', {
      color: '#1F6F8B',
      footer: 'Tel. (11) 0000-0000',
    });

    expect(letterhead).toEqual({
      color: '#1f6f8b',
      footer: 'Tel. (11) 0000-0000',
    });
    expect(findById).toHaveBeenCalledWith('c1');
    expect(saveLetterhead).toHaveBeenCalledTimes(1);
    const saved = saveLetterhead.mock.calls[0][0];
    expect(saved.id).toBe('c1');
    expect(saved.letterhead).toEqual(letterhead);
  });

  it('Dada cor inválida, Quando salvar, Então recusa antes de ler a clínica', async () => {
    const { useCase, saveLetterhead, findById } = build(clinic);

    await expect(useCase.execute('c1', { color: 'azul' })).rejects.toThrow(
      ValidationError,
    );
    expect(findById).not.toHaveBeenCalled();
    expect(saveLetterhead).not.toHaveBeenCalled();
  });

  it('Dada clínica inexistente, Quando salvar, Então NotFoundError e nada grava', async () => {
    const { useCase, saveLetterhead } = build(null);

    await expect(useCase.execute('c9', {})).rejects.toThrow(NotFoundError);
    expect(saveLetterhead).not.toHaveBeenCalled();
  });
});
