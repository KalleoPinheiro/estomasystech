import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserRole } from '@/domain/auth/user-role';

/**
 * #1045 (ACE-RN-69): o Atendente não abre documento com conteúdo clínico pela
 * URL. A guarda da página recebe os papéis clínicos e o `forbidden()` (403)
 * acontece antes de qualquer leitura do prontuário. Os documentos sem dado
 * clínico seguem abertos à equipe da clínica.
 */

const guard = vi.hoisted(() => ({
  role: 'atendente' as UserRole,
  reads: 0,
}));

vi.mock('@/lib/server/session', () => ({
  requireStaffPage: async (options: { roles?: readonly UserRole[] } = {}) => {
    if (options.roles !== undefined && !options.roles.includes(guard.role)) {
      throw new Error('FORBIDDEN');
    }
    // Passou pela guarda: interrompe antes de ler dados, só conta a passagem.
    guard.reads += 1;
    throw new Error('PASSOU');
  },
}));

const PAGES: Record<string, () => Promise<{ default: Page }>> = {
  relatorio: () => import('@/app/documentos/relatorio/[conditionId]/page'),
  'plano-cuidados': () =>
    import('@/app/documentos/plano-cuidados/[carePlanId]/page'),
  atestado: () => import('@/app/documentos/atestado/[appointmentId]/page'),
  consentimento: () =>
    import('@/app/documentos/consentimento/[patientId]/page'),
  recibo: () => import('@/app/documentos/recibo/[invoiceId]/[paymentId]/page'),
  repasse: () => import('@/app/documentos/repasse/[payoutId]/page'),
};

const PARAMS = {
  conditionId: 'c-1',
  carePlanId: 'cp-1',
  appointmentId: 'a-1',
  patientId: 'p-1',
  invoiceId: 'f-1',
  paymentId: 'pg-1',
  payoutId: 'r-1',
};

type Page = (props: { params: Promise<typeof PARAMS> }) => unknown;

async function open(page: keyof typeof PAGES, role: UserRole) {
  guard.role = role;
  const { default: Page } = await PAGES[page]();
  return Promise.resolve()
    .then(() => Page({ params: Promise.resolve(PARAMS) }))
    .catch((error: Error) => error.message);
}

beforeEach(() => {
  guard.reads = 0;
});

describe('Feature: documento clínico fechado ao Atendente (#1045)', () => {
  it.each(['relatorio', 'plano-cuidados'] as const)(
    'Dado Atendente, Quando abre /documentos/%s pela URL, Então 403 antes de ler o prontuário',
    async (page) => {
      expect(await open(page, 'atendente')).toBe('FORBIDDEN');
      expect(guard.reads).toBe(0);
    },
  );

  it.each([
    ['relatorio', 'company_admin'],
    ['relatorio', 'profissional'],
    ['plano-cuidados', 'company_admin'],
    ['plano-cuidados', 'profissional'],
  ] as const)(
    'Dado /documentos/%s, Quando %s abre, Então passa pela guarda',
    async (page, role) => {
      expect(await open(page, role)).toBe('PASSOU');
      expect(guard.reads).toBe(1);
    },
  );

  // TESTE-ALTERADO (#1049): o repasse saiu desta lista; a guarda dele recusa o Atendente.
  it.each(['atestado', 'consentimento', 'recibo'] as const)(
    'Dado documento sem conteúdo clínico (%s), Quando o Atendente abre, Então a guarda da página não muda',
    async (page) => {
      expect(await open(page, 'atendente')).toBe('PASSOU');
    },
  );
});

describe('Feature: comprovante de repasse fechado ao Atendente (#1049)', () => {
  it('Dado Atendente, Quando abre /documentos/repasse pela URL, Então 403 antes de ler o repasse', async () => {
    expect(await open('repasse', 'atendente')).toBe('FORBIDDEN');
    expect(guard.reads).toBe(0);
  });

  it.each(['company_admin', 'profissional'] as const)(
    'Dado %s, Quando abre /documentos/repasse, Então passa pela guarda',
    async (role) => {
      expect(await open('repasse', role)).toBe('PASSOU');
    },
  );
});
