// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithToast } from '@/../tests/support/render-with-toast';
import {
  LunchBreakFields,
  type LunchBreakValue,
} from '@/app/(staff)/configuracoes/lunch-break-fields';
import { AvailabilityForm } from '@/app/(staff)/profissionais/availability-form';
import type { ProfessionalDto } from '@/lib/dto';
import { equipe } from '../support/equipe-data';

vi.mock('@/app/(staff)/profissionais/professional-actions', async () => {
  const { equipe } = await import('../support/equipe-data');
  return { saveAvailability: equipe.saveAvailability };
});

beforeEach(() => equipe.reset());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Pausa({ onValue }: { onValue: (v: LunchBreakValue | null) => void }) {
  const [value, setValue] = useState<LunchBreakValue | null>({
    startMinute: 720,
    endMinute: 780,
  });
  return (
    <LunchBreakFields
      value={value}
      onChange={(next) => {
        setValue(next);
        onValue(next);
      }}
    />
  );
}

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('Feature: hora em 24h na pausa de almoço (#1256)', () => {
  it('Dado a pausa salva, Quando abrir, Então os campos são texto em HH:mm, não o seletor do navegador', () => {
    render(<Pausa onValue={() => {}} />);
    const start = screen.getByLabelText('Início da pausa');
    expect(start).toHaveValue('12:00');
    expect(start).toHaveAttribute('type', 'text');
    expect(start).toHaveAttribute('inputmode', 'numeric');
    expect(screen.getByLabelText('Fim da pausa')).toHaveValue('13:00');
  });

  it('Dado a digitação tecla a tecla, Quando a hora fica completa, Então ela aparece e é gravada em minutos', () => {
    const onValue = vi.fn();
    render(<Pausa onValue={onValue} />);
    for (const [typed, shown] of [
      ['', ''],
      ['1', '1'],
      ['13', '13'],
      ['133', '13:3'],
      ['13:30', '13:30'],
    ]) {
      type('Fim da pausa', typed);
      expect(screen.getByLabelText('Fim da pausa')).toHaveValue(shown);
    }
    expect(onValue).toHaveBeenLastCalledWith({
      startMinute: 720,
      endMinute: 810,
    });
  });

  it('Dado só a hora cheia, Quando sair do campo, Então completa com :00', () => {
    const onValue = vi.fn();
    render(<Pausa onValue={onValue} />);
    type('Início da pausa', '11');
    fireEvent.blur(screen.getByLabelText('Início da pausa'));
    expect(screen.getByLabelText('Início da pausa')).toHaveValue('11:00');
    expect(onValue).toHaveBeenLastCalledWith({
      startMinute: 660,
      endMinute: 780,
    });
  });

  it.each(['12:75', '25:10', ''])(
    'Dado %j, que não é hora, Quando digitar, Então não vira outro horário e a grade recusa',
    (typed) => {
      const onValue = vi.fn();
      render(<Pausa onValue={onValue} />);
      type('Fim da pausa', typed);
      expect(onValue).toHaveBeenLastCalledWith({
        startMinute: 720,
        endMinute: 0,
      });
      expect(screen.getByLabelText('Fim da pausa')).toHaveValue(typed);
    },
  );
});

describe('Feature: hora em 24h no horário do profissional (#1256)', () => {
  const ana = { id: 'prof-1', fullName: 'Ana' } as ProfessionalDto;
  const open = async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            windows: [{ weekday: 1, startMinute: 480, endMinute: 1080 }],
          },
          error: null,
        }),
      })),
    );
    const onDone = vi.fn();
    renderWithToast(<AvailabilityForm professional={ana} onDone={onDone} />);
    await screen.findByLabelText('Segunda: início');
    return onDone;
  };
  const save = () =>
    fireEvent.click(screen.getByRole('button', { name: 'Salvar horários' }));

  it('Dado 1400 digitado, Quando salvar, Então mostra 14:00 e grava 840 minutos', async () => {
    const onDone = await open();
    expect(screen.getByLabelText('Segunda: fim')).toHaveAttribute(
      'type',
      'text',
    );
    type('Segunda: fim', '1400');
    expect(screen.getByLabelText('Segunda: fim')).toHaveValue('14:00');
    save();
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(equipe.saveAvailability).toHaveBeenCalledWith({
      professionalId: 'prof-1',
      windows: [{ weekday: 1, startMinute: 480, endMinute: 840 }],
    });
  });

  it.each(['12:75', ''])(
    'Dado %j num dia marcado, Quando salvar, Então não envia',
    async (typed) => {
      const onDone = await open();
      type('Segunda: início', typed);
      save();
      expect(screen.getByLabelText('Segunda: início')).toBeInvalid();
      expect(equipe.saveAvailability).not.toHaveBeenCalled();
      expect(onDone).not.toHaveBeenCalled();
    },
  );

  it('Dado o dia desmarcado com hora incompleta, Quando salvar, Então o campo não trava o envio', async () => {
    const onDone = await open();
    type('Segunda: início', '');
    const segunda = screen.getByText('Segunda').closest('label');
    fireEvent.click(within(segunda as HTMLElement).getByRole('checkbox'));
    save();
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(equipe.saveAvailability).toHaveBeenCalledWith({
      professionalId: 'prof-1',
      windows: [],
    });
  });
});
