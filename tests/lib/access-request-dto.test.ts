import { describe, expect, it } from 'vitest';
import { AccessRequest } from '@/domain/access-request/access-request';
import { toAccessRequestDto } from '@/lib/dto/access-request';

const NOW = new Date('2027-01-10T12:00:00Z');

describe('Feature: pedido de acesso enviado à tela (DEV-274)', () => {
  it('Dado um pedido sem confirmação, Quando converter, Então CPF, telefone e datas vão nulos', () => {
    const request = AccessRequest.create(
      {
        fullName: 'Maria Fictícia',
        email: 'maria@exemplo.test',
        corenState: 'SP',
        corenNumber: '123456',
      },
      NOW,
    );

    expect(toAccessRequestDto(request)).toEqual({
      id: request.id,
      fullName: 'Maria Fictícia',
      email: 'maria@exemplo.test',
      registry: 'COREN-SP 123456',
      status: 'pending',
      cpfMasked: null,
      phone: null,
      confirmedAt: null,
      decidedAt: null,
      createdClinicId: null,
      refusalNote: null,
    });
  });
});
