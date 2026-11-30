// @vitest-environment jsdom

import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithToast } from '@/../tests/support/render-with-toast';
import { ClinicDiagnosesSection } from '@/app/(staff)/configuracoes/clinic-diagnoses-section';
import { AddDiagnosisForm } from '@/app/(staff)/pacientes/[id]/care-plans-section';
import type { ClinicNursingDiagnosisDto } from '@/lib/dto';

const settings = vi.hoisted(() => ({ setFamilyCare: vi.fn() }));
const plan = vi.hoisted(() => ({ add: vi.fn() }));
const queries = vi.hoisted(() => ({ data: {} as Record<string, unknown> }));

vi.mock('@/app/(staff)/configuracoes/diagnosticos/diagnosis-actions', () => ({
  createClinicDiagnosis: vi.fn(),
  importClinicDiagnoses: vi.fn(),
  setClinicDiagnosisActive: vi.fn(),
  setClinicDiagnosisFamilyCare: settings.setFamilyCare,
}));
vi.mock('@/app/(staff)/pacientes/[id]/actions/plano-cuidados', () => ({
  addCarePlanDiagnosis: plan.add,
  evaluateCarePlanOutcome: vi.fn(),
  openCarePlan: vi.fn(),
  prescribeCarePlanIntervention: vi.fn(),
  prescribeCarePlanOutcome: vi.fn(),
  recordCarePlanIntervention: vi.fn(),
  resolveCarePlan: vi.fn(),
}));
vi.mock('@/lib/use-api-query', () => ({
  useApiQuery: (url: string | null) => ({
    data: url ? queries.data[url.split('?')[0] as string] : undefined,
    error: null,
    refetch: vi.fn(),
  }),
}));

const ok = (data: unknown) => Promise.resolve({ success: true, data });
const fail = (error: string) => Promise.resolve({ success: false, error });
const CARE = 'Esvazie a bolsa com um terço do volume.';

const item = (
  over: Partial<ClinicNursingDiagnosisDto> = {},
): ClinicNursingDiagnosisDto => ({
  id: 'c1',
  code: null,
  label: 'Autocuidado com a estomia',
  domain: null,
  class: null,
  edition: null,
  definition: null,
  active: true,
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  queries.data = {};
});
afterEach(cleanup);

describe('Feature: cuidados para a família no catálogo da clínica (PRO-RN-55)', () => {
  it('Dado item sem cuidados, Quando escrever e salvar, Então envia o texto e fecha o editor', async () => {
    settings.setFamilyCare.mockReturnValueOnce(ok(item({ familyCare: CARE })));
    renderWithToast(<ClinicDiagnosesSection diagnoses={[item()]} />);

    fireEvent.click(
      screen.getByRole('button', { name: 'Escrever cuidados para a família' }),
    );
    fireEvent.change(
      screen.getByLabelText(
        'Cuidados para paciente e família (linguagem simples)',
      ),
      { target: { value: CARE } },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Salvar cuidados' }));

    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Salvar cuidados' }),
      ).toBeNull(),
    );
    expect(settings.setFamilyCare).toHaveBeenCalledWith({
      id: 'c1',
      familyCare: CARE,
    });
  });

  it('Dado item com cuidados, Quando apagar o texto e salvar, Então envia nulo', async () => {
    settings.setFamilyCare.mockReturnValueOnce(ok(item()));
    renderWithToast(
      <ClinicDiagnosesSection diagnoses={[item({ familyCare: CARE })]} />,
    );
    expect(screen.getByText(CARE)).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: 'Editar cuidados para a família' }),
    );
    fireEvent.change(
      screen.getByLabelText(
        'Cuidados para paciente e família (linguagem simples)',
      ),
      { target: { value: '  ' } },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Salvar cuidados' }));

    await waitFor(() =>
      expect(settings.setFamilyCare).toHaveBeenCalledWith({
        id: 'c1',
        familyCare: null,
      }),
    );
  });

  it('Dado erro ao salvar, Quando salvar, Então avisa e mantém o editor aberto; cancelar fecha', async () => {
    settings.setFamilyCare.mockReturnValueOnce(fail('Sem permissão'));
    renderWithToast(<ClinicDiagnosesSection diagnoses={[item()]} />);

    fireEvent.click(
      screen.getByRole('button', { name: 'Escrever cuidados para a família' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Salvar cuidados' }));

    expect(await screen.findByText('Sem permissão')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(
      screen.getByRole('button', { name: 'Escrever cuidados para a família' }),
    ).toBeInTheDocument();
  });
});

describe('Feature: cuidados para a família ao prescrever o diagnóstico (PRO-RN-55)', () => {
  const prescribe = async (choose: () => void) => {
    plan.add.mockReturnValue(ok({}));
    const onSaved = vi.fn();
    renderWithToast(<AddDiagnosisForm carePlanId="plan-1" onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText('Buscar diagnóstico (NANDA-I)'), {
      target: { value: 'au' },
    });
    choose();
    fireEvent.click(screen.getByRole('radio', { name: 'Promoção da saúde' }));
    fireEvent.change(
      screen.getByLabelText('Evidenciado por (características definidoras)'),
      { target: { value: 'Quer aprender' } },
    );
    return onSaved;
  };
  const careField = () =>
    screen.getByLabelText('Cuidados para paciente e família (opcional)');
  const submit = () =>
    fireEvent.click(
      screen.getByRole('button', { name: 'Prescrever diagnóstico' }),
    );

  it('Dado item da clínica com cuidados, Quando selecionar, Então o campo vem preenchido e o texto ajustado vai junto', async () => {
    queries.data['/api/taxonomy/clinic-diagnoses'] = [
      item({ familyCare: CARE }),
    ];
    const onSaved = await prescribe(() =>
      fireEvent.click(screen.getByText('Autocuidado com a estomia')),
    );
    expect(careField()).toHaveValue(CARE);

    fireEvent.change(careField(), { target: { value: 'Só deste paciente' } });
    submit();

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(plan.add).toHaveBeenCalledWith({
      id: 'plan-1',
      body: {
        clinicDiagnosisId: 'c1',
        type: 'promocao-saude',
        relatedFactors: null,
        definingCharacteristics: 'Quer aprender',
        familyCare: 'Só deste paciente',
      },
    });
  });

  it('Dado item da clínica com cuidados, Quando apagar o texto, Então envia nulo para o plano ficar sem cuidados', async () => {
    queries.data['/api/taxonomy/clinic-diagnoses'] = [
      item({ familyCare: CARE }),
    ];
    const onSaved = await prescribe(() =>
      fireEvent.click(screen.getByText('Autocuidado com a estomia')),
    );
    fireEvent.change(careField(), { target: { value: '' } });
    submit();

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(plan.add.mock.calls[0]?.[0].body.familyCare).toBeNull();
  });

  it('Dado diagnóstico global, Quando não escrever cuidados, Então não envia o campo; escrevendo, envia', async () => {
    queries.data['/api/taxonomy/diagnoses'] = [
      { code: '00046', label: 'Integridade da pele prejudicada' },
    ];
    const onSaved = await prescribe(() =>
      fireEvent.click(screen.getByText(/Integridade da pele prejudicada/)),
    );
    expect(careField()).toHaveValue('');
    submit();
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(plan.add.mock.calls[0]?.[0].body).not.toHaveProperty('familyCare');

    fireEvent.change(careField(), { target: { value: ' Hidrate a pele ' } });
    submit();
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(2));
    expect(plan.add.mock.calls[1]?.[0].body.familyCare).toBe('Hidrate a pele');
  });
});

describe('Feature: cuidados para a família não vazam entre diagnósticos (PRO-RN-55, revisão)', () => {
  it('Dado item da clínica com cuidados escolhido, Quando passar a escrever o diagnóstico à mão, Então os cuidados sugeridos não vão junto', async () => {
    queries.data['/api/taxonomy/clinic-diagnoses'] = [
      item({ familyCare: CARE }),
    ];
    plan.add.mockReturnValue(ok({}));
    const onSaved = vi.fn();
    renderWithToast(<AddDiagnosisForm carePlanId="plan-1" onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText('Buscar diagnóstico (NANDA-I)'), {
      target: { value: 'au' },
    });
    fireEvent.click(screen.getByText('Autocuidado com a estomia'));
    expect(
      screen.getByLabelText('Cuidados para paciente e família (opcional)'),
    ).toHaveValue(CARE);

    fireEvent.click(
      screen.getByRole('button', { name: 'Não achei: escrever o diagnóstico' }),
    );
    expect(
      screen.getByLabelText('Cuidados para paciente e família (opcional)'),
    ).toHaveValue('');
  });

  it('Dado editor do catálogo cancelado com texto mudado, Quando reabrir, Então volta o texto salvo', () => {
    renderWithToast(
      <ClinicDiagnosesSection diagnoses={[item({ familyCare: CARE })]} />,
    );
    const open = () =>
      fireEvent.click(
        screen.getByRole('button', { name: 'Editar cuidados para a família' }),
      );
    open();
    const field = () =>
      screen.getByLabelText(
        'Cuidados para paciente e família (linguagem simples)',
      );
    fireEvent.change(field(), { target: { value: 'Rascunho' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    open();
    expect(field()).toHaveValue(CARE);
  });
});
