import { describe, expect, it } from 'vitest';
import { AccessRequest } from '@/domain/access-request/access-request';
import {
  hashConfirmationSecret,
  issueConfirmationLink,
} from '@/domain/access-request/confirmation-link';

const NOW = new Date('2027-01-31T12:00:00Z');
const draft = () =>
  AccessRequest.create(
    {
      fullName: 'Maria Fictícia',
      email: 'maria@exemplo.test',
      corenState: 'SP',
      corenNumber: '123456',
    },
    NOW,
  );
const CONTACT = { cpf: '52998224725', phone: '11988887777' };

describe('Feature: link que confirma o pedido de acesso (DEV-274)', () => {
  it('Dado um pedido novo, Quando emitir o link, Então guarda só o hash e a validade de 48 horas', () => {
    const { request, secret } = issueConfirmationLink(draft(), NOW);

    expect(secret).toMatch(/^[\w-]{43}$/);
    expect(request.toState()).toMatchObject({
      status: 'pending',
      confirmation: {
        hash: hashConfirmationSecret(secret),
        expiresAt: new Date('2027-02-02T12:00:00Z'),
      },
    });
    expect(JSON.stringify(request.toState())).not.toContain(secret);
  });

  it('Dado dois links, Quando emitir, Então os segredos são diferentes', () => {
    expect(issueConfirmationLink(draft(), NOW).secret).not.toBe(
      issueConfirmationLink(draft(), NOW).secret,
    );
  });

  it('Dado o link usado, Quando confirmar, Então o hash e a validade somem', () => {
    const { request } = issueConfirmationLink(draft(), NOW);
    const confirmed = request.confirm(CONTACT, NOW).toState();
    expect(confirmed.status).toBe('confirmed');
    expect(confirmed.confirmation).toBeUndefined();
  });

  it('Dado um pedido já confirmado, Quando emitir outro link, Então recusa', () => {
    expect(() =>
      issueConfirmationLink(draft().confirm(CONTACT, NOW), NOW),
    ).toThrow('Este pedido já foi confirmado');
  });
});
