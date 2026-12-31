import { randomBytes } from 'node:crypto';
import { expect } from '@playwright/test';
import { apiGet, apiPost, createPatient } from '../../../e2e/support/api';
import { sessionCookie } from '../../../e2e/support/session-token';
import type { Fluxo } from './tipos';

/**
 * DEV-254: a dona da clínica liga a própria conta ao cadastro profissional dela em Minha conta. A evolução
 * escrita antes continua sem autora; a de depois sai em nome do cadastro.
 */
const fluxo: Fluxo = {
  titulo: 'Ligar a conta da administradora ao cadastro profissional',
  async passos({ page, print, largura }) {
    const sufixo = randomBytes(3).toString('hex');
    // A sessão padrão da evidência não tem conta gravada, e a ligação vale uma vez: cada largura usa uma admin própria.
    const email = `admin-que-atende-${sufixo}@estomasystech.test`;
    await apiPost(page.request, '/api/accounts', { email, role: 'company_admin', professionalId: null });
    await page.context().clearCookies();
    await page.context().addCookies([sessionCookie(email, 'company_admin')]);

    const nome = `Enfermeira Sintética ${sufixo}`;
    const registro = `COREN-SP ${largura}`;
    const profissional = await apiPost<{ id: string }>(page.request, '/api/professionals', {
      fullName: nome,
      registry: registro,
    });
    const paciente = await createPatient(page.request, { fullName: `Paciente Sintético ${sufixo}` });
    const evolucoes = `/api/patients/${paciente.id}/evolutions`;
    await apiPost(page.request, evolucoes, { subjective: 'Escrita antes da ligação.' });

    await page.goto('/minha-conta');
    const escolha = page.locator('#conteudo-principal').getByRole('combobox');
    await expect(escolha).toBeVisible();
    await print('sem-vinculo');

    await escolha.selectOption({ label: `${nome} (${registro})` });
    await page.getByRole('button', { name: 'Ligar à minha conta' }).click();
    await expect(page.getByText(nome)).toBeVisible();
    await expect(escolha).toHaveCount(0);
    await print('conta-ligada');

    await apiPost(page.request, evolucoes, { subjective: 'Escrita depois da ligação.' });
    const notas = await apiGet<Array<{ subjective: string; professionalId: string | null }>>(page.request, evolucoes);
    expect(Object.fromEntries(notas.map((nota) => [nota.subjective, nota.professionalId]))).toEqual({
      'Escrita antes da ligação.': null,
      'Escrita depois da ligação.': profissional.id,
    });
  },
};

export default fluxo;
