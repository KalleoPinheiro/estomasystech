import { describe, expect, it, vi } from 'vitest';
import { rereadOnChange } from '@/application/appointments/reread-on-change';
import {
  AppointmentChangedError,
  ConflictError,
  ValidationError,
} from '@/domain/shared/errors';

describe('rereadOnChange (DEV-238)', () => {
  it('Dado que ninguém gravou no meio, Quando a ação roda, Então roda uma vez só', async () => {
    const acao = vi.fn().mockResolvedValue('ok');
    await expect(rereadOnChange(acao)).resolves.toBe('ok');
    expect(acao).toHaveBeenCalledTimes(1);
  });

  it('Dado que outra gravação entrou no meio, Quando a ação roda, Então relê e tenta de novo uma vez', async () => {
    const acao = vi
      .fn()
      .mockRejectedValueOnce(new AppointmentChangedError())
      .mockResolvedValueOnce('ok na segunda');
    await expect(rereadOnChange(acao)).resolves.toBe('ok na segunda');
    expect(acao).toHaveBeenCalledTimes(2);
  });

  it('Dado que cruzou de novo na segunda tentativa, Quando a ação roda, Então a recepção recebe o aviso para recarregar', async () => {
    const acao = vi.fn().mockRejectedValue(new AppointmentChangedError());
    await expect(rereadOnChange(acao)).rejects.toThrow(
      'A consulta foi alterada por outra ação ao mesmo tempo. Recarregue a agenda e tente de novo.',
    );
    expect(acao).toHaveBeenCalledTimes(2);
  });

  it('Dado outro erro, Quando a ação roda, Então não tenta de novo', async () => {
    const acao = vi.fn().mockRejectedValue(new ValidationError('inválido'));
    await expect(rereadOnChange(acao)).rejects.toThrow('inválido');
    expect(acao).toHaveBeenCalledTimes(1);
  });

  it('O aviso é um conflito (código CONFLICT), mapeado como os demais', () => {
    const erro = new AppointmentChangedError();
    expect(erro).toBeInstanceOf(ConflictError);
    expect(erro.code).toBe('CONFLICT');
    expect(erro.name).toBe('AppointmentChangedError');
  });
});
