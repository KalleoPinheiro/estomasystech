import { describe, expect, it, vi } from 'vitest';
import {
  confirmWithinLimits,
  INVALID_LINK_MESSAGE,
  QUEUE_FULL_MESSAGE,
} from '@/application/platform/request-access';
import {
  AccessRequest,
  isPlainEmail,
} from '@/domain/access-request/access-request';
import type { AccessRequestRepository } from '@/domain/access-request/access-request-repository';
import {
  hashConfirmationSecret,
  issueConfirmationLink,
} from '@/domain/access-request/confirmation-link';

const NOW = new Date('2027-01-31T12:00:00Z');
const CONTACT = { cpf: '52998224725', phone: '11988887777' };
const props = (email: string) => ({
  fullName: 'Maria Fictícia',
  email,
  corenState: 'SP',
  corenNumber: '123456',
});

function setup({ waiting = 0, sameCpf = false } = {}) {
  const { request, secret } = issueConfirmationLink(
    AccessRequest.create(props('maria@exemplo.test'), NOW),
    NOW,
  );
  const saveTransition = vi.fn(async () => true);
  const remove = vi.fn(async (_id: string) => {});
  const hasOther = vi.fn(async (_request: AccessRequest) => sameCpf);
  const queue = {
    countConfirmed: async () => waiting,
    findPendingByConfirmation: async (hash: string) =>
      hash === hashConfirmationSecret(secret) ? request : null,
    saveTransition,
    hasOtherConfirmedWithSameCpf: hasOther,
    delete: remove,
  } as unknown as AccessRequestRepository;
  // Só `exclusively` fora da trava: ler ou gravar sem ela quebra o teste.
  const requests = {
    exclusively: (work: (r: AccessRequestRepository) => Promise<unknown>) =>
      work(queue),
  } as unknown as AccessRequestRepository;
  const confirm = (link = secret) =>
    confirmWithinLimits(requests, link, CONTACT, NOW);
  return { request, confirm, saveTransition, remove, hasOther };
}

describe('Feature: limites na confirmação do pedido (DEV-274)', () => {
  it('Dada vaga na fila, Quando confirmar, Então grava e o pedido fica', async () => {
    const t = setup({ waiting: 29 });
    expect(await t.confirm()).toBe(true);
    expect(t.saveTransition).toHaveBeenCalledOnce();
    expect(t.hasOther.mock.calls[0][0].confirmedContact().cpf).toBe(
      CONTACT.cpf,
    );
    expect(t.remove).not.toHaveBeenCalled();
  });

  it('Dada a fila cheia, Quando confirmar um link já enviado, Então recusa sem gastar o link', async () => {
    const t = setup({ waiting: 30 });
    await expect(t.confirm()).rejects.toThrow(QUEUE_FULL_MESSAGE);
    expect(t.saveTransition).not.toHaveBeenCalled();
  });

  it('Dado outro pedido à espera com o mesmo CPF, Quando confirmar, Então não dá erro e o repetido sai', async () => {
    const t = setup({ sameCpf: true });
    expect(await t.confirm()).toBe(false);
    expect(t.remove).toHaveBeenCalledExactlyOnceWith(t.request.id);
  });

  it('Dado um link desconhecido, Quando confirmar, Então diz que não vale mais', async () => {
    const t = setup();
    await expect(t.confirm('outro')).rejects.toThrow(INVALID_LINK_MESSAGE);
  });
});

describe('Feature: e-mail do pedido de acesso é só o endereço (DEV-274)', () => {
  it.each([
    'a<maria@exemplo.test>',
    '<maria@exemplo.test',
    'maria@exemplo.test>',
    'ma ria@exemplo.test',
    'maria\u200b@exemplo.test',
    'maria@exemplo.test\u0000',
    'maria\n@exemplo.test',
    '"maria"@exemplo.test',
    'maria@exemplo',
    'maria@exemplo..test',
  ])('Dado %j, Quando pedir, Então recusa', (email) => {
    expect(isPlainEmail(email)).toBe(false);
    expect(() => AccessRequest.create(props(email), NOW)).toThrow(
      /e-?mail inválido/i,
    );
  });

  it.each([
    'maria@exemplo.test',
    'maria.silva+teste@sub-dominio.exemplo.com.br',
    "m_1-x'y@e.co",
    'MARIA@EXEMPLO.TEST',
  ])('Dado %j, Quando pedir, Então aceita', (email) => {
    expect(AccessRequest.create(props(email), NOW).email).toBe(
      email.toLowerCase(),
    );
  });
});
