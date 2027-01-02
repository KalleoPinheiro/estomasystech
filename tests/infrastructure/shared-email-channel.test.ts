import * as fc from 'fast-check';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from 'vitest';
import { IssueAuthToken } from '@/application/auth/auth-token-flow';
import { UserAccount } from '@/domain/auth/user-account';
import { getRepositories } from '@/infrastructure/container';
import {
  sharedEmailConfigFromEnv,
  sharedEmailGateway,
  sharedSender,
} from '@/infrastructure/email/shared-email-channel';
import { getDb } from '@/infrastructure/persistence/drizzle/db';
import { DrizzleRateLimitStore } from '@/infrastructure/persistence/drizzle/drizzle-rate-limit-store';
import * as schema from '@/infrastructure/persistence/drizzle/schema';
import { clinicScope, systemScope } from '@/lib/auth/tenant-scope';
import {
  CLINIC_A_ID,
  CLINIC_B_ID,
  ensureTestClinics,
} from '../support/clinics';
import {
  clearEmailChannels,
  saveEmailChannel,
  stubProviderFetch,
} from '../support/email-channel';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

const ADDRESS = 'avisos@envio.estomasystech.test';
const notice = { to: 'paciente@x.test', subject: 'Assunto', text: 'Corpo' };
const access = { ...notice, kind: 'access' as const };

interface Sent {
  auth: string;
  from: string;
  reply_to?: string;
}

const sentWith = (fetchMock: Mock): Sent[] =>
  fetchMock.mock.calls.map(([, init]) => {
    const { from, reply_to } = JSON.parse(init.body as string);
    return { auth: init.headers.Authorization, from, reply_to };
  });

const emailOf = async (clinicId: string) =>
  (await getRepositories(clinicScope(clinicId))).email;

const turnOn = (limits: { total?: string; clinic?: string } = {}) => {
  vi.stubEnv('SHARED_EMAIL_API_KEY', 're_compartilhada');
  vi.stubEnv('SHARED_EMAIL_ADDRESS', ADDRESS);
  vi.stubEnv('SHARED_EMAIL_DAILY_LIMIT', limits.total ?? '');
  vi.stubEnv('SHARED_EMAIL_CLINIC_DAILY_LIMIT', limits.clinic ?? '');
};

/** ADR-125: empresa sem canal próprio envia pela conta da plataforma. */
describe('Feature: canal de e-mail compartilhado', () => {
  let fetchMock: Mock;

  beforeAll(ensureTestClinics);

  beforeEach(async () => {
    await clearEmailChannels();
    await (await getDb()).delete(schema.rateLimitWindows);
    vi.stubEnv('SHARED_EMAIL_API_KEY', '');
    vi.stubEnv('SHARED_EMAIL_ADDRESS', '');
    fetchMock = stubProviderFetch();
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  describe('Scenario: qual conta envia', () => {
    it('Dado o canal desligado, Quando a empresa sem canal envia, Então nada sai', async () => {
      const email = await emailOf(CLINIC_A_ID);

      await email.send(notice);

      expect(await email.isEnabled()).toBe(false);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('Dado o canal ligado, Quando duas empresas sem canal enviam, Então cada uma sai com o próprio nome', async () => {
      turnOn();
      const [a, b] = [await emailOf(CLINIC_A_ID), await emailOf(CLINIC_B_ID)];
      const { clinics } = await getRepositories(systemScope());
      const nameB = (await clinics.findById(CLINIC_B_ID))?.name;

      await a.send(notice);
      await b.send(notice);

      expect(await a.isEnabled()).toBe(true);
      const sent = sentWith(fetchMock);
      expect(sent.map((call) => call.auth)).toEqual([
        'Bearer re_compartilhada',
        'Bearer re_compartilhada',
      ]);
      expect(sent[1].from).toBe(`"${nameB} via EstomaSysTech" <${ADDRESS}>`);
      expect(sent[0].from).not.toBe(sent[1].from);
    });

    it('Dado canal próprio, Quando envia, Então sai pela chave da empresa', async () => {
      turnOn();
      await saveEmailChannel(CLINIC_A_ID, 're_chave_da_A');

      await (await emailOf(CLINIC_A_ID)).send(notice);

      expect(sentWith(fetchMock)[0].auth).toBe('Bearer re_chave_da_A');
    });

    it('Dado canal próprio que falha, Quando envia, Então lança sem tentar o compartilhado', async () => {
      turnOn();
      await saveEmailChannel(CLINIC_A_ID, 're_chave_da_A');
      fetchMock = stubProviderFetch(500);

      await expect((await emailOf(CLINIC_A_ID)).send(notice)).rejects.toThrow(
        'Resend API 500',
      );
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('Dado canal próprio que não decifra, Quando envia, Então nada sai', async () => {
      turnOn();
      vi.stubEnv('DATA_ENCRYPTION_KEY', 'a'.repeat(64));
      await saveEmailChannel(CLINIC_A_ID, 're_chave_da_A');
      vi.stubEnv('DATA_ENCRYPTION_KEY', 'b'.repeat(64));

      const email = await emailOf(CLINIC_A_ID);
      await email.send(notice);

      expect(await email.isEnabled()).toBe(false);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('Dado o escopo de sistema, Quando só o compartilhado está ligado, Então segue desativado', async () => {
      turnOn();
      const { email } = await getRepositories(systemScope());

      expect(await email.isEnabled()).toBe(false);
    });
  });

  describe('Scenario: empresa suspensa, inexistente ou sem contato', () => {
    const clinic = async (change: object) => {
      const { clinics } = await getRepositories(systemScope());
      const real = await clinics.findById(CLINIC_A_ID);
      return Object.create(
        real,
        Object.getOwnPropertyDescriptors(change),
      ) as typeof real;
    };

    it('suspensa ou inexistente não envia', async () => {
      turnOn();
      const suspended = await clinic({ isSuspended: true });

      for (const found of [suspended, null]) {
        const email = await sharedEmailGateway(CLINIC_A_ID, async () => found);
        expect(await email.isEnabled()).toBe(false);
      }
    });

    it('a resposta vai para o contato da empresa; a mensagem pode trocar; sem contato não há campo', async () => {
      turnOn();
      const withContact = await clinic({ contactEmail: 'ana@clinica.test' });
      const without = await clinic({ contactEmail: null });
      const first = await sharedEmailGateway('r1', async () => withContact);
      const second = await sharedEmailGateway('r2', async () => without);

      await first.send(notice);
      await first.send({ ...notice, replyTo: 'outro@clinica.test' });
      await second.send(notice);

      expect(sentWith(fetchMock).map((call) => call.reply_to)).toEqual([
        'ana@clinica.test',
        'outro@clinica.test',
        undefined,
      ]);
    });
  });

  describe('Scenario: teto diário', () => {
    it('Dado teto de 5 por empresa, Quando os 4 avisos acabam, Então o 5º falha, o convite ainda sai e a outra empresa envia', async () => {
      turnOn({ clinic: '5' });
      const a = await emailOf(CLINIC_A_ID);
      for (let i = 0; i < 4; i += 1) await a.send(notice);

      await expect(a.send(notice)).rejects.toThrow(
        `teto diário de e-mail atingido (clínica ${CLINIC_A_ID}, notice)`,
      );
      await a.send(access);
      await expect(a.send(access)).rejects.toThrow('access');
      await (await emailOf(CLINIC_B_ID)).send(notice);

      expect(fetchMock).toHaveBeenCalledTimes(6);
    });

    it('Dado teto total de 5, Quando uma empresa gasta os avisos, Então a outra falha nos avisos e envia o convite', async () => {
      turnOn({ total: '5' });
      const a = await emailOf(CLINIC_A_ID);
      const b = await emailOf(CLINIC_B_ID);
      for (let i = 0; i < 4; i += 1) await a.send(notice);

      await expect(b.send(notice)).rejects.toThrow('teto diário');
      await b.send(access);

      expect(fetchMock).toHaveBeenCalledTimes(5);
    });

    it('Dado o teto total atingido, Quando a empresa B tenta, Então a vaga dela não é gasta', async () => {
      turnOn({ total: '5', clinic: '5' });
      const a = await emailOf(CLINIC_A_ID);
      const b = await emailOf(CLINIC_B_ID);
      for (let i = 0; i < 4; i += 1) await a.send(notice);
      for (let i = 0; i < 6; i += 1) {
        await expect(b.send(notice)).rejects.toThrow('teto diário');
      }

      turnOn({ total: '50', clinic: '5' });
      const later = await emailOf(CLINIC_B_ID);
      for (let i = 0; i < 4; i += 1) await later.send(notice);

      await expect(later.send(notice)).rejects.toThrow('teto diário');
      expect(fetchMock).toHaveBeenCalledTimes(8);
    });

    it.each([{ clinic: '1' }, { total: '1' }])(
      'Dado teto %j, Quando envia, Então só um acesso sai, e nenhum aviso',
      async (limits) => {
        turnOn(limits);
        const a = await emailOf(CLINIC_A_ID);

        await expect(a.send(notice)).rejects.toThrow('teto diário');
        await a.send(access);
        await expect(a.send(access)).rejects.toThrow('teto diário');

        expect(fetchMock).toHaveBeenCalledTimes(1);
      },
    );

    it('Dado o mesmo endereço, Quando recebe 3 e-mails de acesso, Então o 4º falha, escrito de outro jeito também, e outra pessoa recebe', async () => {
      turnOn();
      const a = await emailOf(CLINIC_A_ID);
      for (let i = 0; i < 3; i += 1) await a.send(access);

      await expect(
        a.send({ ...access, to: ' PACIENTE@x.test' }),
      ).rejects.toThrow('teto diário');
      await a.send({ ...access, to: 'outra@x.test' });

      expect(fetchMock).toHaveBeenCalledTimes(4);
      const rows = await (await getDb()).select().from(schema.rateLimitWindows);
      expect(JSON.stringify(rows)).not.toContain('x.test');
    });

    const reset = { ...access, selfService: true };

    it('Dada a parte da tela de login gasta em duas empresas, Quando a equipe de qualquer uma convida, Então o convite sai', async () => {
      turnOn();
      const clinics = [await emailOf(CLINIC_A_ID), await emailOf(CLINIC_B_ID)];
      const results = [];
      for (const [index, email] of clinics.entries()) {
        for (let i = 0; i < 9; i += 1) {
          const to = `conta${index}${Math.floor(i / 3)}@x.test`;
          results.push(
            await email.send({ ...reset, to }).then(
              () => 'saiu',
              () => 'teto',
            ),
          );
        }
      }
      // 5 por empresa e 9 no total (metade de 10 e de 18).
      expect(results.filter((result) => result === 'saiu')).toHaveLength(9);

      for (const [index, email] of clinics.entries()) {
        await email.send({ ...access, to: `convidada${index}@x.test` });
      }
      expect(fetchMock).toHaveBeenCalledTimes(11);
    });

    it('Dadas duas empresas na tela de login, Quando a primeira passa da parte dela, Então saem 5 dela e 4 da outra', async () => {
      turnOn();
      const sent: number[] = [];
      for (const clinicId of [CLINIC_A_ID, CLINIC_B_ID]) {
        const email = await emailOf(clinicId);
        const before = fetchMock.mock.calls.length;
        for (let i = 0; i < 9; i += 1) {
          const to = `pessoa${i}@${clinicId}.test`;
          await email.send({ ...reset, to }).catch(() => undefined);
        }
        sent.push(fetchMock.mock.calls.length - before);
      }
      expect(sent).toEqual([5, 4]);
    });

    it('Dados convites da equipe, Quando gastam a fatia de acesso, Então a tela de login não passa do teto', async () => {
      turnOn({ clinic: '10' });
      const a = await emailOf(CLINIC_A_ID);
      await a.send({ ...access, to: 'um@x.test' });
      await a.send({ ...access, to: 'dois@x.test' });

      await expect(a.send(reset)).rejects.toThrow('teto diário');
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('Dada falha ao devolver a vaga, Quando o teto recusa, Então o erro é o do teto', async () => {
      turnOn({ total: '1' });
      const a = await emailOf(CLINIC_A_ID);
      await a.send(access);
      const real = DrizzleRateLimitStore.prototype.hit;
      vi.spyOn(DrizzleRateLimitStore.prototype, 'hit').mockImplementation(
        function (this: DrizzleRateLimitStore, ...args) {
          if (args[3] === -1) return Promise.reject(new Error('banco fora'));
          return real.apply(this, args);
        },
      );

      await expect(a.send(access)).rejects.toThrow('teto diário');
    });

    it('Dado o teto de acesso atingido, Quando emite um convite, Então devolve o link como não entregue', async () => {
      turnOn({ clinic: '1' });
      const { email, authTokens, userAccounts } = await getRepositories(
        clinicScope(CLINIC_A_ID),
      );
      const account = UserAccount.create({
        email: 'convidada@clinica.test',
        passwordHash: 'scrypt$teste',
        role: 'company_admin',
        clinicId: CLINIC_A_ID,
      });
      await userAccounts.save(account);
      const issue = () =>
        new IssueAuthToken(authTokens, email).issueAndTryDeliver({
          account,
          purpose: 'invite',
          appUrl: 'https://app.test',
        });

      expect((await issue()).delivered).toBe(true);
      const second = await issue();

      expect(second.delivered).toBe(false);
      expect(second.inviteUrl).toContain('/definir-senha?token=');
    });
  });

  describe('Scenario: o teto vale por dia UTC, como a cota do Resend', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    const at = (iso: string | number) =>
      vi.useFakeTimers({ toFake: ['Date'], now: new Date(iso) });

    it('Dado o lote de ontem às 8h, Quando o de hoje começa segundos mais cedo, Então sai inteiro', async () => {
      turnOn({ clinic: '5' });
      const a = await emailOf(CLINIC_A_ID);
      at('2027-01-05T11:00:03Z');
      for (let i = 0; i < 4; i += 1) await a.send(notice);

      at('2027-01-06T11:00:01Z');
      for (let i = 0; i < 4; i += 1) await a.send(notice);

      await expect(a.send(notice)).rejects.toThrow('teto diário');
      expect(fetchMock).toHaveBeenCalledTimes(8);
    });

    it('Dado o teto gasto às 20h de Brasília, Quando passa das 21h, Então volta a enviar', async () => {
      turnOn({ clinic: '1' });
      const a = await emailOf(CLINIC_A_ID);
      at('2027-01-05T23:00:00Z');
      await a.send(access);
      at('2027-01-05T23:59:59Z');
      await expect(a.send(access)).rejects.toThrow('teto diário');

      at('2027-01-06T00:00:00Z');
      await a.send(access);

      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('Dados horários quaisquer em 3 dias, Então cada dia UTC envia o que foi pedido, até o teto', async () => {
      const start = Date.parse('2027-01-05T00:00:00Z');
      const limit = 4;
      turnOn({ clinic: '5' });
      const a = await emailOf(CLINIC_A_ID);
      await fc.assert(
        fc.asyncProperty(
          fc.array(fc.integer({ min: 0, max: 3 * 24 * 60 - 1 }), {
            maxLength: 18,
          }),
          async (minutes) => {
            await (await getDb()).delete(schema.rateLimitWindows);
            const asked = [0, 0, 0];
            const sent = [0, 0, 0];
            for (const minute of [...minutes].sort((x, y) => x - y)) {
              const day = Math.floor(minute / (24 * 60));
              at(start + minute * 60_000);
              asked[day] += 1;
              await a.send(notice).then(
                () => {
                  sent[day] += 1;
                },
                () => undefined,
              );
            }
            expect(sent).toEqual(asked.map((n) => Math.min(n, limit)));
          },
        ),
        { numRuns: 20 },
      );
    });
  });

  describe('Scenario: configuração', () => {
    it('sem chave, sem endereço ou com nome no endereço, fica desligado', () => {
      turnOn();
      vi.stubEnv('SHARED_EMAIL_API_KEY', '');
      expect(sharedEmailConfigFromEnv()).toBeNull();
      turnOn();
      vi.stubEnv('SHARED_EMAIL_ADDRESS', '');
      expect(sharedEmailConfigFromEnv()).toBeNull();
      vi.stubEnv('SHARED_EMAIL_ADDRESS', `EstomaSysTech <${ADDRESS}>`);
      expect(sharedEmailConfigFromEnv()).toBeNull();
    });

    it.each(['', '0', '-3', '2.5', 'muitos'])(
      'teto inválido "%s" usa o padrão (90 no total, 50 por empresa)',
      (raw) => {
        turnOn({ total: raw, clinic: raw });
        expect(sharedEmailConfigFromEnv()).toMatchObject({
          dailyLimit: 90,
          clinicDailyLimit: 50,
        });
      },
    );
  });

  describe('Scenario: nome do remetente', () => {
    it.each([
      ['Clínica Ágil', `"Clínica Ágil via EstomaSysTech" <${ADDRESS}>`],
      [
        'X" <golpe@mal.test>\r\nBcc: y@z.test',
        `"X golpe mal.test Bcc: y z.test via EstomaSysTech" <${ADDRESS}>`,
      ],
      ['"<>', `"EstomaSysTech" <${ADDRESS}>`],
      ['a'.repeat(80), `"${'a'.repeat(60)} via EstomaSysTech" <${ADDRESS}>`],
    ])('%j', (name, expected) => {
      expect(sharedSender(name, ADDRESS)).toBe(expected);
    });
  });
});
