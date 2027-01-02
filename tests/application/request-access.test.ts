import { describe, expect, it, vi } from 'vitest';
import {
  CONFIRMATION_SUBJECT,
  ConfirmAccessRequest,
  confirmationText,
  findRequestByLink,
  INVALID_LINK_MESSAGE,
  isQueueFull,
  SubmitAccessRequest,
} from '@/application/platform/request-access';
import { AccessRequest } from '@/domain/access-request/access-request';
import type { AccessRequestRepository } from '@/domain/access-request/access-request-repository';
import {
  hashConfirmationSecret,
  issueConfirmationLink,
} from '@/domain/access-request/confirmation-link';

const NOW = new Date('2027-01-31T12:00:00Z');
const APP = 'https://app.teste.invalid';
const CONTACT = { cpf: '529.982.247-25', phone: '(11) 98888-7777' };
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

function setup(
  options: {
    waiting?: number;
    accepted?: boolean;
    slot?: boolean;
    sendFails?: boolean;
  } = {},
) {
  const calls: string[] = [];
  const saved: AccessRequest[] = [];
  const sent: { subject: string; text: string }[] = [];
  const requests = {
    countConfirmed: async () => options.waiting ?? 0,
    replacePending: async (request: AccessRequest) => {
      calls.push('replace');
      saved.push(request);
      return options.accepted ?? true;
    },
  } as unknown as AccessRequestRepository;
  const release = vi.fn(async () => {});
  const reserve = vi.fn(async (_to: string) => {
    calls.push('reserve');
    if (options.slot === false) return null;
    return {
      release,
      send: async (message: { subject: string; text: string }) => {
        calls.push('send');
        if (options.sendFails) throw new Error('fora do ar');
        sent.push(message);
      },
    };
  });
  return {
    calls,
    saved,
    sent,
    release,
    reserve,
    submit: new SubmitAccessRequest(requests, { reserve }, APP),
  };
}

describe('Feature: pedir acesso (DEV-274)', () => {
  it('Dado um pedido novo, Quando enviar, Então reserva a vaga, grava e manda o link que abre aquele pedido', async () => {
    const t = setup();
    await t.submit.execute(draft(), NOW);

    expect(t.calls).toEqual(['reserve', 'replace', 'send']);
    expect(t.reserve).toHaveBeenCalledWith('maria@exemplo.test');
    expect(t.sent[0].subject).toBe(CONFIRMATION_SUBJECT);
    const secret = /token=([\w-]+)/.exec(t.sent[0].text)?.[1] ?? '';
    expect(t.saved[0].toState().confirmation?.hash).toBe(
      hashConfirmationSecret(secret),
    );
    expect(t.release).not.toHaveBeenCalled();
  });

  it('Dado o texto do e-mail, Então leva link, prazo e aviso de privacidade, sem nada do que foi digitado', () => {
    const text = confirmationText(APP, 'segredo');
    expect(text).toBe(
      [
        'Recebemos um pedido de acesso ao EstomaSysTech com este e-mail.',
        '',
        'Para confirmar, abra o link e complete os seus dados:',
        `${APP}/confirmar-pedido?token=segredo`,
        '',
        'O link vale por 48 horas e só pode ser usado uma vez.',
        'Se não foi você, ignore esta mensagem: sem a confirmação, o pedido é apagado em até 7 dias.',
        '',
        `Como usamos estes dados: ${APP}/pedir-acesso#privacidade`,
      ].join('\n'),
    );
  });

  it('Dada a fila cheia, Quando enviar, Então não grava, não envia e não gasta vaga', async () => {
    const t = setup({ waiting: 30 });
    await t.submit.execute(draft(), NOW);
    expect(t.calls).toEqual([]);
  });

  it('Dado o teto do dia atingido, Quando enviar, Então não troca o pedido: o link que já saiu segue valendo', async () => {
    const t = setup({ slot: false });
    await t.submit.execute(draft(), NOW);
    expect(t.calls).toEqual(['reserve']);
  });

  it('Dado um pedido à espera de decisão com o mesmo e-mail, Quando enviar, Então não manda e-mail e devolve a vaga', async () => {
    const t = setup({ accepted: false });
    await t.submit.execute(draft(), NOW);
    expect(t.calls).toEqual(['reserve', 'replace']);
    expect(t.release).toHaveBeenCalledOnce();
  });

  it('Dada a falha do provedor, Quando enviar, Então devolve a vaga e repassa o erro', async () => {
    const t = setup({ sendFails: true });
    await expect(t.submit.execute(draft(), NOW)).rejects.toThrow('fora do ar');
    expect(t.release).toHaveBeenCalledOnce();
  });

  it.each([
    [29, false],
    [30, true],
    [31, true],
  ])(
    'Dado %i pedidos confirmados, Então fila cheia = %s',
    async (waiting, full) => {
      const requests = {
        countConfirmed: async () => waiting,
      } as unknown as AccessRequestRepository;
      expect(await isQueueFull(requests)).toBe(full);
    },
  );
});

describe('Feature: confirmar o pedido (DEV-274)', () => {
  function confirmSetup(saves = true) {
    const { request, secret } = issueConfirmationLink(draft(), NOW);
    const find = vi.fn(async (hash: string, _now: Date) =>
      hash === hashConfirmationSecret(secret) ? request : null,
    );
    const save = vi.fn(async (_next: AccessRequest, _from: string) => saves);
    const requests = {
      findPendingByConfirmation: find,
      saveTransition: save,
    } as unknown as AccessRequestRepository;
    return { request, secret, find, save, requests };
  }

  it('Dado o link, Quando só abrir, Então acha o pedido e não grava nada', async () => {
    const t = confirmSetup();
    expect(await findRequestByLink(t.requests, t.secret, NOW)).toBe(t.request);
    expect(t.find).toHaveBeenCalledWith(hashConfirmationSecret(t.secret), NOW);
    expect(t.save).not.toHaveBeenCalled();
  });

  it('Dado o link, Quando confirmar, Então grava CPF e telefone a partir do pedido pendente', async () => {
    const t = confirmSetup();
    await new ConfirmAccessRequest(t.requests).execute(t.secret, CONTACT, NOW);
    const [next, from] = t.save.mock.calls[0];
    expect(from).toBe('pending');
    expect(next.toState()).toMatchObject({
      status: 'confirmed',
      cpf: '52998224725',
      phone: '+5511988887777',
      confirmedAt: NOW,
    });
  });

  it('Dado um link desconhecido, Quando confirmar, Então diz que não vale mais', async () => {
    const t = confirmSetup();
    await expect(
      new ConfirmAccessRequest(t.requests).execute('outro', CONTACT, NOW),
    ).rejects.toThrow(INVALID_LINK_MESSAGE);
    expect(t.save).not.toHaveBeenCalled();
  });

  it('Dada outra confirmação que chegou antes, Quando confirmar, Então diz que não vale mais', async () => {
    const t = confirmSetup(false);
    await expect(
      new ConfirmAccessRequest(t.requests).execute(t.secret, CONTACT, NOW),
    ).rejects.toThrow(INVALID_LINK_MESSAGE);
  });

  it('Dado um CPF inválido, Quando confirmar, Então recusa sem gastar o link', async () => {
    const t = confirmSetup();
    await expect(
      new ConfirmAccessRequest(t.requests).execute(
        t.secret,
        { ...CONTACT, cpf: '11111111111' },
        NOW,
      ),
    ).rejects.toThrow(/CPF/);
    expect(t.save).not.toHaveBeenCalled();
  });
});
