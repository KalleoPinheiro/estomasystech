// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DocumentFrame } from '@/components/document-frame';

afterEach(cleanup);

describe('Feature: barra Voltar/Imprimir fora da faixa do timbre (#1077)', () => {
  it('Dada cor do timbre, Quando montar o documento, Então a faixa não cobre a barra de ações da tela', () => {
    const { container } = render(
      <DocumentFrame
        clinic={{
          name: 'Clínica Aurora',
          cnpj: null,
          address: null,
          city: null,
          professionalName: null,
          professionalRegistry: null,
          letterheadColor: '#1f7a8c',
        }}
        title="Atestado"
        documentNumber="ATST-1"
        issuedAt="2026-09-03T14:30:00.000Z"
      >
        <p>Corpo</p>
      </DocumentFrame>,
    );

    const band = container.querySelector('[data-letterhead-band]');
    const print = screen.getByRole('button', { name: /Imprimir/ });
    expect(band?.contains(print)).toBe(false);
    expect(band?.contains(screen.getByText('Corpo'))).toBe(true);
  });
});
