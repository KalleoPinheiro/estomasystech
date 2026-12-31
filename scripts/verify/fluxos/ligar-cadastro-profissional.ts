import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { type APIRequestContext, expect } from '@playwright/test';
import { apiGet, createPatient } from '../../../e2e/support/api';
import { ROLE_ACCOUNTS } from '../../../e2e/support/constants';
import type { Fluxo } from './tipos';

async function criar<T>(request: APIRequestContext, url: string, data: unknown): Promise<T> {
  const resposta = await request.post(url, { data });
  expect(resposta.ok()).toBe(true);
  return ((await resposta.json()) as { data: T }).data;
}

/**
 * DEV-254: a dona da clínica liga a própria conta ao cadastro profissional dela em Minha conta. A evolução
 * escrita antes continua sem autora; a de depois sai em nome do cadastro.
 */
const fluxo: Fluxo = {
  titulo: 'Ligar a conta da administradora ao cadastro profissional',
  async passos({ page, print, largura }) {
    if (largura >= 768) {
      // As duas passadas dividem o banco e a ligação vale uma vez: a segunda entra com a outra admin da semente.
      const { cookies } = JSON.parse(readFileSync(ROLE_ACCOUNTS.company_admin.storageState, 'utf8'));
      await page.context().clearCookies();
      await page.context().addCookies(cookies);
    }
    const sufixo = randomBytes(3).toString('hex');
    const nome = `Enfermeira Sintética ${sufixo}`;
    const registro = `COREN-SP ${largura}`;
    const profissional = await criar<{ id: string }>(page.request, '/api/professionals', {
      fullName: nome,
      registry: registro,
    });
    const paciente = await createPatient(page.request, { fullName: `Paciente Sintético ${sufixo}` });
    const evolucoes = `/api/patients/${paciente.id}/evolutions`;
    await criar(page.request, evolucoes, { subjective: 'Escrita antes da ligação.' });

    await page.goto('/minha-conta');
    const escolha = page.getByLabel('Profissional', { exact: true });
    await expect(escolha).toBeVisible();
    await print('sem-vinculo');

    await escolha.selectOption({ label: `${nome} (${registro})` });
    await page.getByRole('button', { name: 'Ligar à minha conta' }).click();
    await expect(page.getByText(nome)).toBeVisible();
    await expect(escolha).toHaveCount(0);
    await print('conta-ligada');

    await criar(page.request, evolucoes, { subjective: 'Escrita depois da ligação.' });
    const notas = await apiGet<Array<{ subjective: string; professionalId: string | null }>>(page.request, evolucoes);
    expect(Object.fromEntries(notas.map((nota) => [nota.subjective, nota.professionalId]))).toEqual({
      'Escrita antes da ligação.': null,
      'Escrita depois da ligação.': profissional.id,
    });
  },
};

export default fluxo;
