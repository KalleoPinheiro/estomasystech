// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CarePlanFamilyCare } from '@/components/care-plan-family-care';
import type { CarePlanDetailDto } from '@/lib/dto';

type Diagnosis = CarePlanDetailDto['diagnoses'][number];

const diagnosis = (over: Partial<Diagnosis>): Diagnosis => ({
  id: 'dx1',
  carePlanId: 'plan-1',
  diagnosisCode: null,
  diagnosisLabel: 'Autocuidado com a estomia',
  type: 'promocao-saude',
  relatedFactors: null,
  definingCharacteristics: 'Quer aprender',
  createdAt: '2026-11-30T12:00:00.000Z',
  ...over,
});

afterEach(cleanup);

describe('Feature: cuidados para a família no plano impresso (PRO-RN-55)', () => {
  it('Dado diagnósticos sem cuidados, Quando imprimir, Então a seção não aparece', () => {
    const { container } = render(
      <CarePlanFamilyCare diagnoses={[diagnosis({})]} />,
    );
    expect(container.querySelector('[data-family-care]')).toBeNull();
  });

  it('Dado diagnósticos com e sem cuidados, Quando imprimir, Então lista só os que têm texto, com o título', () => {
    const { container } = render(
      <CarePlanFamilyCare
        diagnoses={[
          diagnosis({ id: 'a', familyCare: 'Esvazie a bolsa\ncom calma' }),
          diagnosis({ id: 'b', diagnosisLabel: 'Dor aguda' }),
        ]}
      />,
    );
    expect(
      screen.getByRole('heading', { name: 'Cuidados para você e sua família' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Autocuidado com a estomia')).toBeInTheDocument();
    expect(screen.queryByText('Dor aguda')).toBeNull();
    expect(
      container.querySelector('[data-family-care]')?.textContent,
    ).toContain('Esvazie a bolsa\ncom calma');
  });
});
