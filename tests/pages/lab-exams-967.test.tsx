// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LabExamsSection } from '@/app/(staff)/pacientes/[id]/lab-exams-section';
import type { LabExamDto } from '@/lib/dto';
import { renderWithToast } from '../support/render-with-toast';

const { addLabExamMock, deleteLabExamMock } = vi.hoisted(() => ({
  addLabExamMock: vi.fn(),
  deleteLabExamMock: vi.fn(),
}));

vi.mock('@/app/(staff)/pacientes/[id]/actions/exames', () => ({
  addLabExam: addLabExamMock,
  deleteLabExam: deleteLabExamMock,
}));

const makeExam = (overrides: Partial<LabExamDto> = {}): LabExamDto => ({
  id: 'exam-1',
  patientId: 'pac-1',
  examDate: '2026-01-10',
  examCode: 'hba1c',
  customName: null,
  result: '7,4%',
  referenceRange: '< 5,7% (meta DM < 7%)',
  notes: null,
  createdAt: '2026-01-10T12:00:00.000Z',
  ...overrides,
});

beforeEach(() => {
  vi.stubEnv('APP_TIMEZONE', 'America/Sao_Paulo');
  addLabExamMock.mockReset().mockResolvedValue({
    success: true,
    data: makeExam(),
    error: null,
  });
  deleteLabExamMock.mockReset().mockResolvedValue({
    success: true,
    data: { deleted: true },
    error: null,
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe('Feature: exames laboratoriais seriados na ficha (#967)', () => {
  it('preenche referência ao trocar exame, revela campo para "outro", envia addLabExam e notifica', async () => {
    const onChanged = vi.fn();
    renderWithToast(
      <LabExamsSection patientId="pac-1" exams={[]} onChanged={onChanged} />,
    );

    fireEvent.change(screen.getByLabelText('Exame'), {
      target: { value: 'hba1c' },
    });
    expect(screen.getByLabelText('Valor de referência (opcional)')).toHaveValue(
      '< 5,7% (meta DM < 7%)',
    );
    expect(screen.queryByLabelText('Nome do exame')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Exame'), {
      target: { value: 'outro' },
    });
    const customNameInput = screen.getByLabelText('Nome do exame');
    expect(customNameInput).toBeInTheDocument();
    expect(screen.getByLabelText('Valor de referência (opcional)')).toHaveValue(
      '',
    );

    fireEvent.change(customNameInput, {
      target: { value: 'Glicemia pós-prandial' },
    });
    fireEvent.change(screen.getByLabelText('Data do exame'), {
      target: { value: '2026-03-15' },
    });
    fireEvent.change(screen.getByLabelText('Resultado'), {
      target: { value: '142 mg/dL' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar exame' }));

    await waitFor(() => expect(addLabExamMock).toHaveBeenCalledTimes(1));
    expect(addLabExamMock).toHaveBeenCalledWith({
      patientId: 'pac-1',
      body: {
        examDate: '2026-03-15',
        examCode: 'outro',
        customName: 'Glicemia pós-prandial',
        result: '142 mg/dL',
        referenceRange: null,
        notes: null,
      },
    });
    expect(await screen.findByText('Exame registrado')).toBeInTheDocument();
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('renderiza tabela comparativa com datas civis em ordem cronológica e coluna de referência sem deslocamento de fuso', () => {
    const exams: LabExamDto[] = [
      makeExam({
        id: 'exam-2',
        examDate: '2026-02-15',
        result: '6,8%',
        notes: 'Meta atingida',
        createdAt: '2026-02-15T10:00:00.000Z',
      }),
      makeExam({
        id: 'exam-1',
        examDate: '2026-01-10',
        result: '7,4%',
        notes: null,
        createdAt: '2026-01-10T10:00:00.000Z',
      }),
    ];

    renderWithToast(
      <LabExamsSection patientId="pac-1" exams={exams} onChanged={vi.fn()} />,
    );

    const table = screen.getByRole('table');
    const headers = within(table).getAllByRole('columnheader');
    expect(headers.map((h) => h.textContent)).toEqual([
      'Exame',
      'Referência',
      '10/01/2026',
      '15/02/2026',
    ]);
    expect(screen.queryByText(/09\/01\/2026/)).not.toBeInTheDocument();
    expect(screen.queryByText(/14\/02\/2026/)).not.toBeInTheDocument();

    const rows = within(table).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('HbA1c (Hemoglobina glicada)');
    expect(rows[1]).toHaveTextContent('< 5,7% (meta DM < 7%)');
    expect(rows[1]).toHaveTextContent('7,4%');
    expect(rows[1]).toHaveTextContent('6,8%');
    expect(rows[1]).toHaveTextContent('Meta atingida');
  });

  it('ao clicar em Remover chama deleteLabExam e dispara onChanged', async () => {
    const onChanged = vi.fn();
    const exams: LabExamDto[] = [
      makeExam({
        id: 'exam-2',
        examDate: '2026-02-15',
        result: '6,8%',
        createdAt: '2026-02-15T10:00:00.000Z',
      }),
      makeExam({
        id: 'exam-1',
        examDate: '2026-01-10',
        result: '7,4%',
        createdAt: '2026-01-10T10:00:00.000Z',
      }),
    ];

    renderWithToast(
      <LabExamsSection patientId="pac-1" exams={exams} onChanged={onChanged} />,
    );

    const removeButtons = screen.getAllByRole('button', { name: 'Remover' });
    fireEvent.click(removeButtons[0]);

    await waitFor(() =>
      expect(deleteLabExamMock).toHaveBeenCalledWith({
        patientId: 'pac-1',
        examId: 'exam-2',
      }),
    );
    expect(await screen.findByText('Exame removido')).toBeInTheDocument();
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('exibe estado vazio quando não há exames laboratoriais registrados', () => {
    renderWithToast(
      <LabExamsSection patientId="pac-1" exams={[]} onChanged={vi.fn()} />,
    );

    expect(
      screen.getByText('Nenhum exame laboratorial registrado.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});
