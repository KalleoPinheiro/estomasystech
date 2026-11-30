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
import { LetterheadSection } from '@/app/(staff)/configuracoes/letterhead-section';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const INFO = {
  name: 'Clínica Alfa',
  cnpj: null,
  address: null,
  city: null,
  professionalName: null,
  professionalRegistry: null,
};

const stub = (info: Record<string, unknown>) => {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => ({
    ok: true,
    status: 200,
    json: async () => ({
      success: true,
      data:
        init?.method === 'PUT'
          ? { letterhead: JSON.parse(String(init.body)) }
          : { info },
      error: null,
    }),
    url,
  }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

const renderSection = () =>
  render(
    <ToastProvider>
      <LetterheadSection />
    </ToastProvider>,
  );

const putBody = (fetchMock: ReturnType<typeof stub>) => {
  const call = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT');
  return call ? JSON.parse(String(call[1]?.body)) : undefined;
};

describe('Feature: Configurações → Timbre dos documentos (#965)', () => {
  it('Dada clínica com timbre, Quando abrir, Então mostra a cor e o rodapé gravados', async () => {
    stub({ ...INFO, letterheadColor: '#1f6f8b', letterheadFooter: 'Tel. 11' });
    renderSection();

    expect(
      ((await screen.findByLabelText('Cor de destaque')) as HTMLInputElement)
        .value,
    ).toBe('#1f6f8b');
    expect(
      (
        screen.getByLabelText(
          'Rodapé (contatos, COREN, CNPJ ou CPF)',
        ) as HTMLTextAreaElement
      ).value,
    ).toBe('Tel. 11');
    expect(screen.getByText('7/300 caracteres')).toBeInTheDocument();
  });

  it('Dada clínica sem timbre, Quando ligar a cor, escrever o rodapé e salvar, Então envia cor e rodapé', async () => {
    const fetchMock = stub(INFO);
    renderSection();

    const toggle = await screen.findByLabelText('Usar cor de destaque');
    expect(screen.queryByLabelText('Cor de destaque')).toBeNull();
    fireEvent.click(toggle);
    fireEvent.change(screen.getByLabelText('Cor de destaque'), {
      target: { value: '#aa3300' },
    });
    fireEvent.change(
      screen.getByLabelText('Rodapé (contatos, COREN, CNPJ ou CPF)'),
      { target: { value: 'COREN-SP 123' } },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Salvar timbre' }));

    await waitFor(() =>
      expect(putBody(fetchMock)).toEqual({
        color: '#aa3300',
        footer: 'COREN-SP 123',
      }),
    );
  });

  it('Dada cor ligada, Quando desligar e salvar, Então envia sem cor', async () => {
    const fetchMock = stub({ ...INFO, letterheadColor: '#1f6f8b' });
    renderSection();

    fireEvent.click(await screen.findByLabelText('Usar cor de destaque'));
    expect(screen.queryByLabelText('Cor de destaque')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar timbre' }));

    await waitFor(() =>
      expect(putBody(fetchMock)).toEqual({ color: null, footer: '' }),
    );
  });

  it('Dada falha na leitura, Quando abrir, Então mostra o erro', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 500,
        json: async () => ({ success: false, data: null, error: 'Falhou' }),
      })),
    );
    renderSection();

    expect(await screen.findByText(/Falhou|Erro/)).toBeInTheDocument();
  });
});
