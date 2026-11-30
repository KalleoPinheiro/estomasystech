// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { type ClinicInfoDto, DocumentFrame } from '@/components/document-frame';
import { Clinic } from '@/domain/clinic/clinic';
import { toClinicInfoDto } from '@/lib/dto';

const base: ClinicInfoDto = {
  name: 'Clínica Aurora',
  cnpj: null,
  address: null,
  city: null,
  professionalName: null,
  professionalRegistry: null,
};

const frame = (clinic: ClinicInfoDto) =>
  render(
    <DocumentFrame
      clinic={clinic}
      title="Atestado"
      documentNumber="ATST-1"
      issuedAt="2026-09-03T14:30:00.000Z"
    >
      <p>Corpo</p>
    </DocumentFrame>,
  );

afterEach(cleanup);

describe('Feature: timbre da clínica nos documentos (#965)', () => {
  it('Dada cor e rodapé, Quando montar o documento, Então a faixa lateral, a linha do cabeçalho e o rodapé usam a cor', () => {
    const { container } = frame({
      ...base,
      letterheadColor: '#1f6f8b',
      letterheadFooter: 'Tel. (11) 0000-0000\nCOREN-SP 123',
    });

    const band = container.querySelector('[data-letterhead-band]');
    expect(band).toHaveClass('border-l-4');
    expect(band).toHaveStyle({ borderColor: '#1f6f8b' });
    expect(container.querySelector('header')).toHaveStyle({
      borderColor: '#1f6f8b',
    });
    const footer = container.querySelector('[data-letterhead-footer]');
    expect(footer).toHaveTextContent('Tel. (11) 0000-0000');
    expect(footer).toHaveTextContent('COREN-SP 123');
    expect(footer).toHaveClass('whitespace-pre-line');
    expect(footer).toHaveStyle({ borderColor: '#1f6f8b' });
  });

  it('Dado só o rodapé, Quando montar, Então sai o rodapé sem faixa nem cor', () => {
    const { container } = frame({ ...base, letterheadFooter: 'Tel. 11' });

    expect(container.querySelector('[data-letterhead-band]')).toBeNull();
    const footer = container.querySelector('[data-letterhead-footer]');
    expect(footer).toHaveTextContent('Tel. 11');
    expect(footer?.getAttribute('style')).toBeNull();
  });

  it('Dada clínica sem timbre, Quando montar, Então o documento sai como antes', () => {
    const { container } = frame(base);

    expect(container.querySelector('[data-letterhead-band]')).toBeNull();
    expect(container.querySelector('[data-letterhead-footer]')).toBeNull();
    expect(container.querySelector('header')?.getAttribute('style')).toBeNull();
    expect(screen.getByText('Corpo')).toBeInTheDocument();
  });

  it('Dada clínica com e sem timbre, Quando converter para o DTO, Então os campos só existem quando preenchidos', () => {
    const clinic = Clinic.restore({
      id: 'c1',
      name: 'Clínica Aurora',
      createdBy: 't',
      createdAt: new Date(),
    });

    const empty = toClinicInfoDto(clinic);
    expect(empty).not.toHaveProperty('letterheadColor');
    expect(empty).not.toHaveProperty('letterheadFooter');
    const full = toClinicInfoDto(
      clinic.withLetterhead({ color: '#112233', footer: 'Tel.' }),
    );
    expect(full.letterheadColor).toBe('#112233');
    expect(full.letterheadFooter).toBe('Tel.');
  });
});
