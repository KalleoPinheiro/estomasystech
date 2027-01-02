import { describe, expect, it } from 'vitest';
import { isValidCpf } from '@/domain/shared/cpf';
import { cpfSintetico } from '../../e2e/support/cpf';

describe('cpfSintetico', () => {
  const gerados = Array.from({ length: 500 }, cpfSintetico);

  it('gera CPF com máscara e dígitos que o domínio aceita', () => {
    for (const cpf of gerados) {
      expect(cpf).toMatch(/^\d{3}\.\d{3}\.\d{3}-\d{2}$/);
      expect(isValidCpf(cpf.replace(/\D/g, ''))).toBe(true);
    }
  });

  it('não devolve sempre o mesmo CPF', () => {
    expect(new Set(gerados).size).toBeGreaterThan(490);
  });
});
