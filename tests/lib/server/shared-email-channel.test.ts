import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { getRepositories } from '@/infrastructure/container';
import type { Session } from '@/lib/auth/session';
import { clinicScope } from '@/lib/auth/tenant-scope';
import {
  loadEmailChannel,
  loadOwnAccountView,
} from '@/lib/server/data/settings';
import { buildProfessional, buildUserAccount } from '../../support/builders';
import { ensureClinic } from '../../support/clinics';
import {
  clearEmailChannels,
  saveEmailChannel,
} from '../../support/email-channel';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

const CLINIC = 'canal-compartilhado-leitura';
const sessionOf = (subject: string, role: Session['role']) =>
  ({ subject, role, clinicId: CLINIC }) as Session;
const ADMIN = sessionOf('admin@compartilhado.test', 'company_admin');

beforeAll(async () => {
  await ensureClinic(CLINIC);
});

/** ADR-125: o que a tela Canal de e-mail lê com o compartilhado ligado e desligado. */
describe('Feature: leitura do canal de e-mail da clínica', () => {
  beforeEach(clearEmailChannels);
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('Dado o compartilhado desligado, Quando lê, Então a chave `shared` não vem', async () => {
    expect(await loadEmailChannel(ADMIN)).toEqual({ channel: null });
  });

  it('Dado o compartilhado ligado, Quando lê, Então vem `shared`, com ou sem canal próprio', async () => {
    vi.stubEnv('SHARED_EMAIL_API_KEY', 're_compartilhada');
    vi.stubEnv('SHARED_EMAIL_ADDRESS', 'avisos@envio.estomasystech.test');

    expect(await loadEmailChannel(ADMIN)).toEqual({
      channel: null,
      shared: true,
    });
    await saveEmailChannel(CLINIC, 're_propria');
    expect(await loadEmailChannel(ADMIN)).toMatchObject({
      channel: { provider: 'resend' },
      shared: true,
    });
  });
});

describe('Feature: cadastro profissional em Minha conta', () => {
  it('Quando o Admin lê a própria conta, Então vê nome e registro do cadastro ligado; a atendente não tem a chave', async () => {
    const { professionals, userAccounts } = await getRepositories(
      clinicScope(CLINIC),
    );
    const professional = buildProfessional({ fullName: 'Enf. Ligada' });
    await professionals.save(professional);
    await userAccounts.save(
      buildUserAccount({
        email: ADMIN.subject,
        role: 'company_admin',
        professionalId: professional.id,
        clinicId: CLINIC,
      }),
    );
    await userAccounts.save(
      buildUserAccount({
        email: 'atendente@compartilhado.test',
        role: 'atendente',
        clinicId: CLINIC,
      }),
    );

    expect(await loadOwnAccountView(ADMIN)).toMatchObject({
      professional: {
        fullName: 'Enf. Ligada',
        registry: professional.registry,
      },
    });
    expect(
      await loadOwnAccountView(
        sessionOf('atendente@compartilhado.test', 'atendente'),
      ),
    ).not.toHaveProperty('professional');
  });
});
