import { describe, expect, it } from 'vitest';
import { formatAuditDetail } from '@/lib/audit-labels';

describe('Feature: Trilha da ligação da conta em português (DEV-254)', () => {
  it('Dado o detalhe com o id do profissional, Quando formata, Então vira frase e mantém o id', () => {
    expect(formatAuditDetail('account', 'professional-link: p-123')).toBe(
      'Conta ligada ao cadastro profissional p-123',
    );
  });
});
