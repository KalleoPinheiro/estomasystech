// @vitest-environment jsdom

import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithToast } from '@/../tests/support/render-with-toast';
import { EvolutionsSection } from '@/app/(staff)/pacientes/[id]/evolutions-section';
import type { DressingRecordDto, EvolutionNoteDto } from '@/lib/dto';

vi.mock('@/app/(staff)/pacientes/[id]/actions/prontuario', () => ({
  addEvolutionNote: vi.fn(),
}));

const note = (id: string, appointmentId: string | null): EvolutionNoteDto => ({
  id,
  patientId: 'pac-1',
  appointmentId,
  professionalId: null,
  subjective: `Nota ${id}`,
  objective: '',
  assessment: '',
  plan: '',
  createdAt: '2026-11-28T13:00:00.000Z',
});

const dressing = {
  id: 'cur-1',
  appointmentId: 'apt-1',
  content: { primaryCover: 'Hidrofibra', nextChangeOn: '2026-12-02' },
} as unknown as DressingRecordDto;

const render = (dressings?: DressingRecordDto[]) =>
  renderWithToast(
    <EvolutionsSection
      patientId="pac-1"
      evolutions={[note('e1', 'apt-1'), note('e2', null)]}
      professionals={[]}
      error={null}
      isLoading={false}
      onSaved={vi.fn()}
      onRetry={vi.fn()}
      onDirtyChange={vi.fn()}
      dressings={dressings}
    />,
  );

describe('Feature: resumo do curativo na evolução (#963, T7)', () => {
  it('Dado curativo na consulta da evolução, Quando abre Evoluções, Então a evolução mostra o resumo e a outra não', () => {
    render([dressing]);

    expect(screen.getAllByText('Curativo da consulta')).toHaveLength(1);
    expect(
      screen.getByText(/Hidrofibra · próxima troca 02\/12\/2026/),
    ).toBeTruthy();
  });

  it('Dado sem curativos, Quando abre Evoluções, Então nenhuma evolução mostra resumo', () => {
    render();

    expect(screen.queryByText('Curativo da consulta')).toBeNull();
  });
});
