// @vitest-environment jsdom

import { ToastProvider } from '@still-void/ui/react/client';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  PrescriptionsSection,
  SIGNATURE_RESULT_MESSAGES,
} from '@/app/(staff)/pacientes/[id]/prescriptions-section';
import { MyPrescriptions } from '@/app/portal/prescriptions';

/** Assinatura ICP-Brasil do receituário na tela do plano e no portal (#958). */

const ok = (data: unknown) => ({
  ok: true,
  json: async () => ({ success: true, data, error: null }),
});
const failure = (error: string) => ({
  ok: false,
  status: 503,
  json: async () => ({ success: false, data: null, error }),
});

const ISSUED = {
  id: 'rct-1',
  documentNumber: 'RCT-AAAA1111',
  issuedAt: '2026-11-22T12:00:00.000Z',
};

function mockFetch(post: unknown, listed: unknown[]) {
  const fn = vi.fn(async (_url: string, init?: RequestInit) =>
    init?.method === 'POST' ? post : ok(listed),
  );
  vi.stubGlobal('fetch', fn);
  return fn;
}

const renderSection = () =>
  render(
    <ToastProvider>
      <PrescriptionsSection planId="plano-1" />
    </ToastProvider>,
  );

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('Feature: assinar o receituário pela tela do plano (#958)', () => {
  it('Dado receituário que a prescritora pode assinar, Quando clica, Então pede o início e abre o PSC na mesma aba', async () => {
    const fetchMock = mockFetch(
      ok({ authorizeUrl: 'https://psc.test/autorizar' }),
      [{ ...ISSUED, canSign: true }],
    );
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    renderSection();

    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Assinar com certificado digital',
      }),
    );

    await waitFor(() =>
      expect(open).toHaveBeenCalledWith('https://psc.test/autorizar', '_self'),
    );
    const post = fetchMock.mock.calls.find(
      ([, init]) => init?.method === 'POST',
    );
    expect(post?.[0]).toBe(
      '/api/care-plans/plano-1/receituarios/rct-1/assinatura',
    );
    expect(
      screen.getByRole('button', { name: 'Abrindo o certificado…' }),
    ).toHaveProperty('disabled', true);
  });

  it('Dado o recurso desligado no servidor, Quando clica, Então mostra o erro e reabilita o botão', async () => {
    mockFetch(failure('Assinatura digital ICP-Brasil não está configurada.'), [
      { ...ISSUED, canSign: true },
    ]);
    renderSection();

    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Assinar com certificado digital',
      }),
    );

    expect(
      await screen.findByText(
        'Assinatura digital ICP-Brasil não está configurada.',
      ),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Assinar com certificado digital' }),
    ).toHaveProperty('disabled', false);
  });

  it('Dado receituário assinado, Quando lista, Então mostra o selo e não oferece assinar', async () => {
    mockFetch(ok({}), [{ ...ISSUED, signedAt: '2026-12-05T12:00:00.000Z' }]);
    renderSection();

    expect(await screen.findByText('Assinado ICP-Brasil')).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: 'Assinar com certificado digital' }),
    ).toBeNull();
  });

  it('Dado retorno com sucesso deste plano, Quando abre, Então avisa, recarrega e limpa a URL mantendo a aba', async () => {
    window.history.replaceState(
      null,
      '',
      '/pacientes/p1?aba=planoCuidados&plano=plano-1&assinatura=ok',
    );
    const fetchMock = mockFetch(ok({}), [ISSUED]);
    renderSection();

    expect(
      await screen.findByText(
        'Receituário assinado com certificado ICP-Brasil',
      ),
    ).toBeTruthy();
    expect(window.location.search).toBe('?aba=planoCuidados');
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(1));
  });

  it('Dado retorno com motivo conhecido ou desconhecido, Quando abre, Então mostra o texto da lista fechada', async () => {
    window.history.replaceState(
      null,
      '',
      '/pacientes/p1?plano=plano-1&assinatura=erro&motivo=cpf_divergente',
    );
    mockFetch(ok({}), [ISSUED]);
    renderSection();
    expect(
      await screen.findByText(
        SIGNATURE_RESULT_MESSAGES.cpf_divergente as string,
      ),
    ).toBeTruthy();
    cleanup();

    window.history.replaceState(
      null,
      '',
      '/pacientes/p1?plano=plano-1&assinatura=erro&motivo=%3Cscript%3E',
    );
    renderSection();
    expect(
      await screen.findByText('Não foi possível assinar o receituário.'),
    ).toBeTruthy();
    cleanup();

    window.history.replaceState(
      null,
      '',
      '/pacientes/p1?plano=plano-1&assinatura=erro',
    );
    renderSection();
    expect(
      await screen.findByText('Não foi possível assinar o receituário.'),
    ).toBeTruthy();
  });

  it('Dado retorno de outro plano, Quando abre, Então esta seção não mexe na URL', async () => {
    window.history.replaceState(
      null,
      '',
      '/pacientes/p1?plano=plano-2&assinatura=ok',
    );
    mockFetch(ok({}), [ISSUED]);
    renderSection();

    await screen.findByRole('link', { name: 'RCT-AAAA1111' });
    expect(window.location.search).toBe('?plano=plano-2&assinatura=ok');
  });

  it('Dado receituário assinado no portal, Quando o paciente lista, Então vê que foi assinado digitalmente', () => {
    render(
      <MyPrescriptions
        prescriptions={[
          ISSUED,
          { ...ISSUED, id: 'rct-2', signedAt: '2026-12-05T12:00:00.000Z' },
        ]}
      />,
    );

    expect(
      screen.getAllByText(/assinado digitalmente \(ICP-Brasil\)/),
    ).toHaveLength(1);
  });
});
