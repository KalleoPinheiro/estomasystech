// @vitest-environment jsdom

import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithToast } from '@/../tests/support/render-with-toast';
import { DressingsSection } from '@/app/(staff)/pacientes/[id]/dressings-section';
import type {
  ConditionDto,
  DressingRecordDto,
  PatientDressingsDto,
} from '@/lib/dto';

const { addDressingRecord } = vi.hoisted(() => ({
  addDressingRecord: vi.fn(),
}));
vi.mock('@/app/(staff)/pacientes/[id]/actions/curativo', () => ({
  addDressingRecord,
}));

const condition = {
  id: 'ferida-1',
  title: 'Úlcera venosa',
} as unknown as ConditionDto;

const record: DressingRecordDto = {
  id: 'cur-1',
  patientId: 'pac-1',
  appointmentId: 'con-1',
  conditionId: 'ferida-1',
  professionalId: null,
  content: {
    painBefore: null,
    removal: null,
    cleansingMethod: null,
    cleansingSolution: null,
    debridementType: null,
    debridementResult: null,
    adjuvantTherapy: null,
    periwoundProtection: null,
    primaryCover: 'Hidrofibra com prata',
    secondaryCover: null,
    fixation: null,
    guidance: null,
    painAfter: null,
    nextChangeOn: '2026-12-02',
    laser: null,
  },
  items: [
    { role: 'cobertura_primaria', supplyId: 'ins-1', quantity: 1 },
    { role: 'cobertura_primaria', supplyId: 'ins-2', quantity: 1 },
    { role: 'fixacao', supplyId: 'ins-3', quantity: 1 },
  ],
  createdAt: '2026-11-28T13:00:00.000Z',
} as unknown as DressingRecordDto;

const data = (
  overrides: Partial<PatientDressingsDto> = {},
): PatientDressingsDto => ({
  records: [],
  appointments: [
    {
      id: 'con-2',
      startsAt: '2026-11-29T12:00:00.000Z',
      procedure: 'Curativo',
    },
    {
      id: 'con-1',
      startsAt: '2026-11-28T12:00:00.000Z',
      procedure: 'Curativo',
    },
  ],
  supplies: [
    { id: 'ins-1', name: 'Hidrofibra', unit: 'un', category: 'cobertura' },
    { id: 'ins-2', name: 'Soro', unit: 'ml', category: 'solucao' },
  ],
  ...overrides,
});

const render = (
  props: Partial<Parameters<typeof DressingsSection>[0]> = {},
) => {
  const handlers = {
    onSaved: vi.fn(),
    onRetry: vi.fn(),
    onDirtyChange: vi.fn(),
  };
  renderWithToast(
    <DressingsSection
      patientId="pac-1"
      data={data()}
      conditions={[condition]}
      error={null}
      isLoading={false}
      {...handlers}
      {...props}
    />,
  );
  return handlers;
};

afterEach(() => {
  addDressingRecord.mockReset();
});

describe('Feature: aba de curativos na ficha (#963, T4b)', () => {
  it('Dado um curativo registrado, Quando abre a aba, Então vê a data, a ferida, a cobertura, a próxima troca e as etapas dos insumos', () => {
    render({ data: data({ records: [record] }) });

    const item = screen.getByRole('listitem');
    expect(within(item).getByText(/Úlcera venosa/)).toBeTruthy();
    expect(within(item).getByText('Hidrofibra com prata')).toBeTruthy();
    expect(within(item).getByText('02/12/2026')).toBeTruthy();
    expect(within(item).getByText(/3 insumos/)).toBeTruthy();
  });

  it('Dado um curativo anonimizado e outro com um insumo, Quando abre a aba, Então avisa o conteúdo removido e usa o singular', () => {
    render({
      data: data({
        records: [
          {
            ...record,
            conditionId: null,
            content: null,
            items: [record.items[0]],
          } as unknown as DressingRecordDto,
        ],
      }),
    });

    expect(screen.getByText('Conteúdo removido na anonimização.')).toBeTruthy();
    expect(screen.getByText(/1 insumo:/)).toBeTruthy();
  });

  it('Dado nenhum curativo, Quando abre a aba, Então vê o estado vazio', () => {
    render();

    expect(screen.getByText('Nenhum curativo registrado.')).toBeTruthy();
  });

  it('Dado paciente sem consulta, Quando abre o formulário, Então é orientado a agendar antes', () => {
    render({ data: data({ appointments: [] }) });

    fireEvent.click(screen.getByRole('button', { name: '+ Novo curativo' }));

    expect(screen.getByText(/Agende ou realize uma consulta/)).toBeTruthy();
  });

  it('Dado erro na leitura, Quando abre a aba, Então vê o alerta e pode tentar de novo', () => {
    const { onRetry } = render({ data: null, error: 'Falhou a leitura' });

    expect(screen.getByText('Falhou a leitura')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Tentar novamente/ }));
    expect(onRetry).toHaveBeenCalled();
  });

  it('Dado a aba carregando, Quando abre, Então não mostra o formulário', () => {
    render({ isLoading: true });

    expect(
      screen.queryByRole('button', { name: '+ Novo curativo' }),
    ).toBeNull();
  });

  it('Dado o formulário preenchido com laser e insumo, Quando registra, Então envia o corpo, avisa a falta de saldo e fecha o formulário', async () => {
    addDressingRecord.mockResolvedValue({
      success: true,
      data: {
        ...record,
        stockWarnings: ['Estoque insuficiente de Hidrofibra'],
      },
      error: null,
    });
    const { onSaved, onDirtyChange } = render();

    fireEvent.click(screen.getByRole('button', { name: '+ Novo curativo' }));
    const form = screen.getByRole('form', { name: 'Novo curativo' });
    expect(
      (within(form).getByLabelText(/Consulta/) as HTMLSelectElement).value,
    ).toBe('con-2');
    fireEvent.change(within(form).getByLabelText(/Ferida ou estomia/), {
      target: { value: 'ferida-1' },
    });
    fireEvent.change(within(form).getByLabelText('Dor antes (0 a 10)'), {
      target: { value: '7' },
    });
    fireEvent.change(within(form).getByLabelText('Dor depois (0 a 10)'), {
      target: { value: '3' },
    });
    fireEvent.change(within(form).getByLabelText(/Cobertura primária/), {
      target: { value: 'Alginato' },
    });
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    fireEvent.change(
      within(form).getByLabelText('Leito: Comprimento de onda (nm)'),
      { target: { value: '660' } },
    );
    fireEvent.click(within(form).getByLabelText('PDT'));
    fireEvent.click(within(form).getByLabelText('ILIB'));
    fireEvent.click(within(form).getByRole('button', { name: '+ Insumo' }));
    fireEvent.change(within(form).getByLabelText('Etapa do insumo 1'), {
      target: { value: 'cobertura_primaria' },
    });
    fireEvent.change(within(form).getByLabelText('Insumo 1'), {
      target: { value: 'ins-1' },
    });
    fireEvent.change(within(form).getByLabelText('Quantidade do insumo 1'), {
      target: { value: '2' },
    });
    fireEvent.click(within(form).getByRole('button', { name: '+ Insumo' }));
    fireEvent.click(
      within(form).getByRole('button', { name: 'Remover insumo 2' }),
    );
    fireEvent.change(within(form).getByLabelText(/Próxima troca/), {
      target: { value: '2026-12-02' },
    });
    fireEvent.submit(form);

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(addDressingRecord).toHaveBeenCalledWith({
      patientId: 'pac-1',
      body: expect.objectContaining({
        appointmentId: 'con-2',
        conditionId: 'ferida-1',
        primaryCover: 'Alginato',
        painBefore: 7,
        painAfter: 3,
        nextChangeOn: '2026-12-02',
        laser: expect.objectContaining({
          bed: { wavelengthNm: 660, joulesPerPoint: null, points: null },
          pdt: true,
          ilib: true,
        }),
        items: [{ role: 'cobertura_primaria', supplyId: 'ins-1', quantity: 2 }],
      }),
    });
    expect(
      await screen.findByText('Estoque insuficiente de Hidrofibra'),
    ).toBeTruthy();
    expect(screen.queryByRole('form', { name: 'Novo curativo' })).toBeNull();
  });

  it('Dado a ação recusada, Quando registra, Então o formulário mostra o erro e segue aberto', async () => {
    addDressingRecord.mockResolvedValue({
      success: false,
      data: null,
      error: 'A dor vai de 0 a 10',
    });
    render();

    fireEvent.click(screen.getByRole('button', { name: '+ Novo curativo' }));
    const form = screen.getByRole('form', { name: 'Novo curativo' });
    fireEvent.submit(form);

    expect(await screen.findByText('A dor vai de 0 a 10')).toBeTruthy();
    expect(screen.getByRole('form', { name: 'Novo curativo' })).toBeTruthy();
  });

  it('Dado a ação falhando sem mensagem, Quando registra, Então mostra o erro padrão; e Fechar esconde o formulário', async () => {
    addDressingRecord.mockRejectedValue('falha');
    render();

    fireEvent.click(screen.getByRole('button', { name: '+ Novo curativo' }));
    fireEvent.submit(screen.getByRole('form', { name: 'Novo curativo' }));

    expect(
      await screen.findByText('Erro ao registrar o curativo'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    expect(screen.queryByRole('form', { name: 'Novo curativo' })).toBeNull();
  });
});
