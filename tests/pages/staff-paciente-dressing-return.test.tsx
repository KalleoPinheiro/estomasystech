// @vitest-environment jsdom

import { ToastProvider, TooltipProvider } from '@still-void/ui/react/client';
import { fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithToast } from '@/../tests/support/render-with-toast';
import { DressingsSection } from '@/app/(staff)/pacientes/[id]/dressings-section';
import type { DressingRecordDto, PatientDressingsDto } from '@/lib/dto';

const { scheduleDressingReturn } = vi.hoisted(() => ({
  scheduleDressingReturn: vi.fn(),
}));
vi.mock('@/app/(staff)/pacientes/[id]/actions/curativo', () => ({
  addDressingRecord: vi.fn(),
  scheduleDressingReturn,
}));

const record = {
  id: 'cur-1',
  patientId: 'pac-1',
  appointmentId: 'con-1',
  conditionId: null,
  professionalId: null,
  content: { primaryCover: 'Alginato', nextChangeOn: '2026-12-02' },
  items: [],
  createdAt: '2026-11-28T13:00:00.000Z',
} as unknown as DressingRecordDto;

const data: PatientDressingsDto = {
  records: [record],
  appointments: [],
  supplies: [],
};

const render = () =>
  renderWithToast(
    <DressingsSection
      patientId="pac-1"
      data={data}
      conditions={[]}
      error={null}
      isLoading={false}
      onSaved={vi.fn()}
      onRetry={vi.fn()}
      onDirtyChange={vi.fn()}
    />,
  );

afterEach(() => {
  scheduleDressingReturn.mockReset();
});

describe('Feature: retorno sugerido pela próxima troca (#963, T6)', () => {
  it('Dado um curativo com próxima troca, Quando a equipe confirma, Então programa o retorno da consulta e avisa a data', async () => {
    scheduleDressingReturn.mockResolvedValue({
      success: true,
      data: { id: 'ret-1' },
      error: null,
    });
    render();

    fireEvent.click(
      screen.getByRole('button', { name: 'Programar retorno em 02/12/2026' }),
    );

    expect(
      await screen.findByText('Retorno programado para 02/12/2026.'),
    ).toBeTruthy();
    expect(scheduleDressingReturn).toHaveBeenCalledWith({
      patientId: 'pac-1',
      dressingRecordId: 'cur-1',
    });
  });

  it('Dado a ação recusada, Quando confirma, Então avisa o erro e o botão volta', async () => {
    scheduleDressingReturn.mockResolvedValue({
      success: false,
      data: null,
      error: 'Curativo não encontrado',
    });
    render();

    fireEvent.click(
      screen.getByRole('button', { name: 'Programar retorno em 02/12/2026' }),
    );

    expect(await screen.findByText('Curativo não encontrado')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Programar retorno em 02/12/2026' }),
    ).toBeTruthy();
  });

  it('Dado falha sem mensagem, Quando confirma, Então mostra o erro padrão', async () => {
    scheduleDressingReturn.mockRejectedValue('falha');
    render();

    fireEvent.click(
      screen.getByRole('button', { name: 'Programar retorno em 02/12/2026' }),
    );

    expect(await screen.findByText('Erro ao programar o retorno')).toBeTruthy();
  });
});

describe('Feature: retorno já programado e troca atrasada na ficha (#1030)', () => {
  const renderWith = (returnStates: PatientDressingsDto['returnStates']) =>
    renderWithToast(
      <DressingsSection
        patientId="pac-1"
        data={{ ...data, returnStates }}
        conditions={[]}
        error={null}
        isLoading={false}
        onSaved={vi.fn()}
        onRetry={vi.fn()}
        onDirtyChange={vi.fn()}
      />,
    );

  it('Dado um retorno já programado, Quando abre a ficha, Então mostra o retorno sem o botão', () => {
    renderWith({ 'cur-1': 'scheduled' });

    expect(
      screen.getByText('Retorno programado para 02/12/2026.'),
    ).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: /Programar retorno/ }),
    ).toBeNull();
  });

  it('Dado a troca já passada sem retorno, Quando abre a ficha, Então destaca o atraso sem o botão', () => {
    renderWith({ 'cur-1': 'overdue' });

    expect(screen.getByText(/Troca atrasada desde 02\/12\/2026/)).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: /Programar retorno/ }),
    ).toBeNull();
  });
});

describe('Feature: retorno programado por outro curativo da mesma consulta (#1030)', () => {
  it('Dado o botão na tela, Quando a leitura nova traz o retorno programado, Então troca o botão pelo retorno', () => {
    const props = {
      patientId: 'pac-1',
      conditions: [],
      error: null,
      isLoading: false,
      onSaved: vi.fn(),
      onRetry: vi.fn(),
      onDirtyChange: vi.fn(),
    };
    const { rerender } = renderWithToast(
      <DressingsSection {...props} data={data} />,
    );
    expect(
      screen.getByRole('button', { name: 'Programar retorno em 02/12/2026' }),
    ).toBeTruthy();

    rerender(
      <ToastProvider>
        <TooltipProvider delayDuration={300}>
          <DressingsSection
            {...props}
            data={{ ...data, returnStates: { 'cur-1': 'scheduled' } }}
          />
        </TooltipProvider>
      </ToastProvider>,
    );

    expect(
      screen.getByText('Retorno programado para 02/12/2026.'),
    ).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: /Programar retorno/ }),
    ).toBeNull();
  });
});
