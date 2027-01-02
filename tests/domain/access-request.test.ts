import { describe, expect, it } from 'vitest';
import {
  ACCESS_REQUEST_STATUSES,
  AccessRequest,
  ALREADY_DECIDED_MESSAGE,
  accessRequestCutoffs,
  BRAZILIAN_STATES,
} from '@/domain/access-request/access-request';

const NOW = new Date('2027-01-10T12:00:00Z');
const LATER = new Date('2027-01-11T12:00:00Z');

const props = (over: Partial<Record<string, string>> = {}) => ({
  fullName: '  Maria   Fictícia ',
  email: ' Maria@Exemplo.test ',
  corenState: 'sp',
  corenNumber: '123.456',
  ...over,
});
const contact = { cpf: '529.982.247-25', phone: '(11) 98888-7777' };
const confirmed = () =>
  AccessRequest.create(props(), NOW).confirm(contact, LATER);

describe('Feature: pedido de acesso (DEV-274)', () => {
  it('Dado um pedido novo, Quando criar, Então normaliza os dados e nasce sem confirmação, CPF nem telefone', () => {
    const state = AccessRequest.create(props(), NOW).toState();

    expect(state).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      fullName: 'Maria Fictícia',
      email: 'maria@exemplo.test',
      registry: 'COREN-SP 123456',
      status: 'pending',
      cpf: null,
      phone: null,
      createdAt: NOW,
      confirmedAt: null,
      decidedAt: null,
      decidedBy: null,
      createdClinicId: null,
      refusalNote: null,
    });
  });

  it.each([
    [{ fullName: ' Jo ' }, 'Informe o nome completo'],
    [{ fullName: 'a'.repeat(201) }, 'Informe o nome completo'],
    [{ email: '  ' }, 'Informe o e-mail'],
    [{ email: 'sem-arroba' }, 'Email inválido: sem-arroba'],
    [{ corenState: 'XX' }, 'Escolha o estado do COREN'],
    [{ corenNumber: '12' }, 'Número do COREN inválido: informe só os números'],
    [
      { corenNumber: '1234567890' },
      'Número do COREN inválido: informe só os números',
    ],
    [
      { corenNumber: 'x123456' },
      'Número do COREN inválido: informe só os números',
    ],
    [
      { corenNumber: '123456x' },
      'Número do COREN inválido: informe só os números',
    ],
  ])(
    'Dado o pedido com %j, Quando criar, Então recusa com mensagem clara',
    (over, message) => {
      expect(() => AccessRequest.create(props(over), NOW)).toThrow(message);
    },
  );

  it.each([
    { fullName: 'Ana' },
    { fullName: 'a'.repeat(200) },
    { corenNumber: '123' },
    { corenNumber: '123 456 789' },
    { corenState: ' rj ' },
  ])('Dado o limite aceito %j, Quando criar, Então aceita', (over) => {
    expect(AccessRequest.create(props(over), NOW).status).toBe('pending');
  });

  it('Dada a lista de estados, Então tem as 27 unidades da federação', () => {
    expect(new Set(BRAZILIAN_STATES).size).toBe(27);
    expect(ACCESS_REQUEST_STATUSES).toHaveLength(4);
  });

  it('Dado o pedido pendente, Quando confirmar, Então guarda CPF e telefone na forma canônica', () => {
    const request = confirmed();

    expect(request.toState()).toMatchObject({
      status: 'confirmed',
      cpf: '52998224725',
      phone: '+5511988887777',
      confirmedAt: LATER,
      createdAt: NOW,
    });
    expect(request.confirmedContact()).toEqual({
      cpf: '52998224725',
      phone: '+5511988887777',
    });
  });

  it('Dado CPF inválido, Quando confirmar, Então recusa', () => {
    const request = AccessRequest.create(props(), NOW);
    expect(() =>
      request.confirm({ ...contact, cpf: '111.111.111-11' }, NOW),
    ).toThrow('CPF inválido');
  });

  it('Dado o pedido já confirmado, Quando confirmar de novo, Então recusa', () => {
    expect(() => confirmed().confirm(contact, LATER)).toThrow(
      'Este pedido já foi confirmado',
    );
  });

  it('Dado o pedido confirmado, Quando aprovar, Então liga a empresa criada e apaga CPF e telefone', () => {
    const approved = confirmed().approve({
      clinicId: 'c-1',
      by: 'dono@teste.invalid',
      at: LATER,
    });

    expect(approved.toState()).toMatchObject({
      status: 'approved',
      createdClinicId: 'c-1',
      cpf: null,
      phone: null,
      decidedAt: LATER,
      decidedBy: 'dono@teste.invalid',
      refusalNote: null,
    });
  });

  it.each([
    ['  registro inativo ', 'registro inativo'],
    ['   ', null],
    [null, null],
    [undefined, null],
    ['n'.repeat(500), 'n'.repeat(500)],
  ])(
    'Dado o pedido confirmado, Quando recusar com a observação %j, Então guarda a observação e apaga CPF e telefone',
    (note, saved) => {
      const refused = confirmed().refuse({ by: 'dono', at: LATER, note });

      expect(refused.toState()).toMatchObject({
        status: 'refused',
        refusalNote: saved,
        createdClinicId: null,
        cpf: null,
        phone: null,
        decidedBy: 'dono',
      });
    },
  );

  it('Dada observação acima do limite, Quando recusar, Então recusa a gravação', () => {
    expect(() =>
      confirmed().refuse({ by: 'dono', at: LATER, note: 'n'.repeat(501) }),
    ).toThrow('até 500 caracteres');
  });

  it('Dado pedido não confirmado ou já decidido, Quando decidir, Então recusa', () => {
    const decision = { clinicId: 'c-1', by: 'dono', at: LATER };
    const pending = AccessRequest.create(props(), NOW);
    const refused = confirmed().refuse(decision);

    for (const request of [pending, refused, confirmed().approve(decision)]) {
      expect(() => request.approve(decision)).toThrow(ALREADY_DECIDED_MESSAGE);
      expect(() => request.refuse(decision)).toThrow(ALREADY_DECIDED_MESSAGE);
    }
  });

  it.each(['cpf', 'phone'] as const)(
    'Dado pedido confirmado sem %s, Quando ler o contato, Então falha fechado',
    (field) => {
      const broken = AccessRequest.restore({
        ...confirmed().toState(),
        [field]: null,
      });
      expect(() => broken.confirmedContact()).toThrow(ALREADY_DECIDED_MESSAGE);
    },
  );

  it('Dada a data, Quando calcular os cortes, Então usa 7 dias para o não confirmado e 30 para os demais', () => {
    expect(accessRequestCutoffs(new Date('2027-01-31T12:00:00Z'))).toEqual({
      pending: new Date('2027-01-24T12:00:00Z'),
      settled: new Date('2027-01-01T12:00:00Z'),
    });
  });
});
