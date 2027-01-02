// @vitest-environment jsdom

import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AccessRequestForm } from '@/app/pedir-acesso/access-request-form';

afterEach(() => vi.unstubAllGlobals());

it('Dado que não há vaga agora, Quando pedir, Então diz que não foi enviado e quando tentar (DEV-274)', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: { received: false, notice: 'Tente de novo amanhã.' },
        error: null,
      }),
    })),
  );
  render(<AccessRequestForm states={['SP']} />);
  for (const [label, value] of [
    ['Nome completo', 'Maria Fictícia'],
    ['E-mail', 'maria@exemplo.test'],
    ['Número do COREN', '123456'],
    ['Estado', 'SP'],
  ]) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  fireEvent.click(screen.getByRole('button', { name: 'Pedir acesso' }));

  const message = await screen.findByRole('status');
  expect(message.textContent).toMatch(/não foi enviado.*amanhã/);
  expect(screen.queryByText(/Confira o seu e-mail/)).toBeNull();
});
