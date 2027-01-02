import { randomInt } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { apiGet, apiPost } from '../../../e2e/support/api';
import { SUPER_ADMIN_STORAGE_STATE_PATH } from '../../../e2e/support/constants';
import { sessionCookie } from '../../../e2e/support/session-token';

/** CPF sintético com dígitos verificadores válidos, para a empresa da profissional autônoma. */
function cpfSintetico(): string {
  const base = Array.from({ length: 9 }, () => randomInt(10));
  const digito = (numeros: number[]): number => {
    const soma = numeros.reduce((total, n, i) => total + n * (numeros.length + 1 - i), 0);
    return ((soma * 10) % 11) % 10;
  };
  const primeiro = digito(base);
  return [...base, primeiro, digito([...base, primeiro])].join('');
}

/** Empresa nova com uma profissional só, e a sessão da conta Admin ligada a ela. */
export async function entrarComoAutonoma(page: Page, sufixo: string): Promise<string> {
  const sessao = page.context();
  await sessao.clearCookies();
  const operador = JSON.parse(readFileSync(SUPER_ADMIN_STORAGE_STATE_PATH, 'utf8')) as {
    cookies: Parameters<typeof sessao.addCookies>[0];
  };
  await sessao.addCookies(operador.cookies);
  const adminEmail = `autonoma-${sufixo}@estomasystech.test`;
  const { clinic } = await apiPost<{ clinic: { id: string } }>(page.request, '/api/platform/clinics', {
    name: `Enfermeira Sintética ${sufixo}`,
    kind: 'individual',
    cpf: cpfSintetico(),
    contactPhone: '11 3333-4444',
    contactEmail: `contato-${sufixo}@estomasystech.test`,
    adminEmail,
    professionalName: `Enfermeira Sintética ${sufixo}`,
    professionalRegistry: 'COREN-SP 268',
  });
  await sessao.clearCookies();
  await sessao.addCookies([sessionCookie(adminEmail, 'company_admin', 'localhost', clinic.id)]);
  const [profissional] = await apiGet<Array<{ id: string }>>(page.request, '/api/professionals');
  return profissional.id;
}
