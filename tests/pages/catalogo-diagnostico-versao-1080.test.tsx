// @vitest-environment jsdom

import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithToast } from '@/../tests/support/render-with-toast';
import { ClinicDiagnosesSection } from '@/app/(staff)/configuracoes/clinic-diagnoses-section';
import { CLINIC_DIAGNOSIS_EDIT_CONFLICT_MESSAGE } from '@/domain/taxonomy/clinic-nursing-diagnosis';
import type { ClinicNursingDiagnosisDto } from '@/lib/dto';

const settings = vi.hoisted(() => ({
  setActive: vi.fn(),
  setFamilyCare: vi.fn(),
}));

vi.mock('@/app/(staff)/configuracoes/diagnosticos/diagnosis-actions', () => ({
  createClinicDiagnosis: vi.fn(),
  importClinicDiagnoses: vi.fn(),
  setClinicDiagnosisActive: settings.setActive,
  setClinicDiagnosisFamilyCare: settings.setFamilyCare,
}));

const ok = (data: unknown) => Promise.resolve({ success: true, data });
const fail = (error: string) => Promise.resolve({ success: false, error });

const item: ClinicNursingDiagnosisDto = {
  id: 'c1',
  code: null,
  label: 'Autocuidado com a estomia',
  domain: null,
  class: null,
  edition: null,
  definition: null,
  active: true,
  version: 4,
};

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe('Feature: a tela do catálogo envia a versão que mostra (#1080)', () => {
  it('Dado item na versão 4, Quando desativar, Então envia expectedVersion 4', async () => {
    settings.setActive.mockReturnValueOnce(ok({ ...item, active: false }));
    renderWithToast(<ClinicDiagnosesSection diagnoses={[item]} />);

    fireEvent.click(screen.getByRole('button', { name: 'Desativar' }));

    await waitFor(() =>
      expect(settings.setActive).toHaveBeenCalledWith({
        id: 'c1',
        active: false,
        expectedVersion: 4,
      }),
    );
  });

  it('Dado item na versão 4, Quando salvar os cuidados, Então envia expectedVersion 4', async () => {
    settings.setFamilyCare.mockReturnValueOnce(ok(item));
    renderWithToast(<ClinicDiagnosesSection diagnoses={[item]} />);

    fireEvent.click(
      screen.getByRole('button', { name: 'Escrever cuidados para a família' }),
    );
    fireEvent.change(
      screen.getByLabelText(
        'Cuidados para paciente e família (linguagem simples)',
      ),
      { target: { value: 'Lave as mãos.' } },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Salvar cuidados' }));

    await waitFor(() =>
      expect(settings.setFamilyCare).toHaveBeenCalledWith({
        id: 'c1',
        familyCare: 'Lave as mãos.',
        expectedVersion: 4,
      }),
    );
  });

  it('Dado outra pessoa salvou antes, Quando salvar os cuidados, Então mostra o aviso e mantém o editor', async () => {
    settings.setFamilyCare.mockReturnValueOnce(
      fail(CLINIC_DIAGNOSIS_EDIT_CONFLICT_MESSAGE),
    );
    renderWithToast(<ClinicDiagnosesSection diagnoses={[item]} />);

    fireEvent.click(
      screen.getByRole('button', { name: 'Escrever cuidados para a família' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Salvar cuidados' }));

    expect(
      await screen.findByText(CLINIC_DIAGNOSIS_EDIT_CONFLICT_MESSAGE),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Salvar cuidados' }),
    ).toBeInTheDocument();
  });
});
