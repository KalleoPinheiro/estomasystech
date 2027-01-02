// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ConfirmRequestPage from '@/app/confirmar-pedido/page';
import RequestAccessPage from '@/app/pedir-acesso/page';

const intake = vi.hoisted(() => ({
  openIntake: vi.fn(),
  isIntakeQueueFull: vi.fn(),
  previewAccessRequest: vi.fn(),
}));
vi.mock('@/lib/server/access-request-intake', () => intake);
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
}));

const stubFetch = (error: string | null = null) => {
  const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => ({
    ok: error === null,
    status: error === null ? 200 : 400,
    json: async () => ({ success: error === null, data: {}, error }),
  }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const openConfirm = async (token?: string | string[]) =>
  render(
    await ConfirmRequestPage({ searchParams: Promise.resolve({ token }) }),
  );

describe('Feature: telas públicas do pedido de acesso (DEV-274)', () => {
  beforeEach(() => {
    intake.openIntake.mockReturnValue({ contact: 'dados@plataforma.test' });
    intake.isIntakeQueueFull.mockResolvedValue(false);
    intake.previewAccessRequest.mockResolvedValue({
      fullName: 'Maria Fictícia',
      registry: 'COREN-SP 123456',
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('Dada a página fechada, Quando abrir, Então não existe', async () => {
    intake.openIntake.mockReturnValue(null);
    await expect(RequestAccessPage()).rejects.toThrow('NOT_FOUND');
    await expect(openConfirm('x')).rejects.toThrow('NOT_FOUND');
  });

  it('Dada a página aberta, Então traz o aviso de privacidade com o contato, sem falar de preço', async () => {
    const { container } = render(await RequestAccessPage());
    expect(screen.getByText(/dados@plataforma.test/)).toBeTruthy();
    expect(container.querySelector('#privacidade')?.textContent).toMatch(
      /Kalléo Pinheiro, do EstomaSysTech, é o responsável/,
    );
    expect(container.textContent).not.toMatch(
      /R\$|grátis|gratuit|dias de teste/i,
    );
  });

  it('Dada a fila cheia, Quando abrir, Então avisa e não mostra o formulário', async () => {
    intake.isIntakeQueueFull.mockResolvedValue(true);
    render(await RequestAccessPage());
    expect(screen.getByRole('status').textContent).toMatch(/está cheia/);
    expect(screen.queryByRole('button', { name: 'Pedir acesso' })).toBeNull();
  });

  it('Dado o pedido preenchido, Quando enviar, Então manda os campos e leva o foco à mensagem', async () => {
    const fetchMock = stubFetch();
    render(await RequestAccessPage());
    type('Nome completo', 'Maria Fictícia');
    type('E-mail', 'maria@exemplo.test');
    type('Número do COREN', '123456');
    type('Estado', 'SP');
    fireEvent.click(screen.getByRole('button', { name: 'Pedir acesso' }));

    const message = await screen.findByRole('status');
    expect(message.textContent).toMatch(/Confira o seu e-mail/);
    expect(document.activeElement).toBe(message);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/auth/access-request');
    expect(JSON.parse(String(init?.body))).toEqual({
      fullName: 'Maria Fictícia',
      email: 'maria@exemplo.test',
      corenState: 'SP',
      corenNumber: '123456',
      website: '',
    });
  });

  it('Dado um erro, Quando enviar, Então mostra e guarda o que foi digitado', async () => {
    stubFetch('Informe o nome completo');
    render(await RequestAccessPage());
    type('Nome completo', 'M');
    type('E-mail', 'maria@exemplo.test');
    type('Número do COREN', '123456');
    type('Estado', 'SP');
    fireEvent.click(screen.getByRole('button', { name: 'Pedir acesso' }));
    expect(await screen.findByText('Informe o nome completo')).toBeTruthy();
    expect(
      (screen.getByLabelText('Nome completo') as HTMLInputElement).value,
    ).toBe('M');
  });

  it('Dado o link, Quando abrir, Então mostra de quem é o pedido e não chama a rota', async () => {
    const fetchMock = stubFetch();
    await openConfirm(['segredo', 'outro']);
    expect(intake.previewAccessRequest).toHaveBeenCalledWith('segredo');
    expect(screen.getByText(/Maria Fictícia, COREN-SP 123456/)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('Dados CPF e celular, Quando confirmar, Então envia com o link e leva o foco ao resultado', async () => {
    const fetchMock = stubFetch();
    await openConfirm('segredo');
    type('CPF', '529.982.247-25');
    type('Celular', '(11) 98888-7777');
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar pedido' }));

    const message = await screen.findByRole('status');
    expect(message.textContent).toMatch(/Pedido confirmado/);
    await waitFor(() => expect(document.activeElement).toBe(message));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/auth/access-request/confirm');
    expect(JSON.parse(String(init?.body))).toEqual({
      token: 'segredo',
      cpf: '529.982.247-25',
      phone: '(11) 98888-7777',
    });
  });

  it('Dado CPF recusado, Quando confirmar, Então mostra o erro', async () => {
    stubFetch('CPF inválido');
    await openConfirm('segredo');
    type('CPF', '1');
    type('Celular', '1');
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar pedido' }));
    expect(await screen.findByText('CPF inválido')).toBeTruthy();
  });

  it('Dado um link sem valor, Quando abrir, Então explica e oferece pedir de novo', async () => {
    intake.previewAccessRequest.mockResolvedValue(null);
    await openConfirm();
    expect(screen.getByText(/Este link não vale mais/)).toBeTruthy();
    expect(
      screen
        .getByRole('link', { name: 'Fazer um novo pedido' })
        .getAttribute('href'),
    ).toBe('/pedir-acesso');
  });
});
