// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  EMPTY_TIME_VALUES,
  TimeFields,
  type TimeFormValues,
} from '@/app/(staff)/pacientes/[id]/assessment-time-fields';
import { InfectionScreenAlert } from '@/app/(staff)/pacientes/[id]/assessment-wound-extras';

const SISTEMICO =
  'Sinal sistêmico de infecção: encaminhe o paciente para avaliação médica agora.';

function stubScroll() {
  const scroll = vi.fn();
  HTMLElement.prototype.scrollIntoView = scroll;
  return scroll;
}

function stubReducedMotion(reduce: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: reduce })),
  );
}

function renderFields(signs: string[]) {
  const values: TimeFormValues = {
    ...EMPTY_TIME_VALUES,
    infectionSigns: signs,
  };
  return render(<TimeFields values={values} onChange={() => undefined} />);
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
});

describe('Feature: alerta de sinal sistêmico visível no celular (#1046)', () => {
  it('Dado letargia marcada, Então o alerta fica dentro do grupo de infecção, logo depois dos sinais', () => {
    stubScroll();
    renderFields(['lethargy']);

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(SISTEMICO);
    const group = screen
      .getByText('Infecção / Inflamação')
      .closest('fieldset') as HTMLFieldSetElement;
    expect(group).toContainElement(alert);
    const lastSign = screen.getByRole('button', { name: 'Perda do apetite' });
    expect(
      lastSign.compareDocumentPosition(alert) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('Dado o aviso que aparece, Então rola o mínimo até ele, sem tirar o foco do sinal', () => {
    const scroll = stubScroll();
    stubReducedMotion(false);
    const { rerender } = renderFields([]);
    expect(scroll).not.toHaveBeenCalled();

    const sign = screen.getByRole('button', { name: 'Febre' });
    sign.focus();
    rerender(
      <TimeFields
        values={{ ...EMPTY_TIME_VALUES, infectionSigns: ['fever'] }}
        onChange={() => undefined}
      />,
    );

    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll).toHaveBeenCalledWith({
      block: 'nearest',
      behavior: 'smooth',
    });
    expect(scroll.mock.contexts[0]).toBe(screen.getByRole('alert'));
    expect(sign).toHaveFocus();
  });

  it('Dado o mesmo aviso depois de outro sinal que não muda o texto, Então não rola de novo', () => {
    const scroll = stubScroll();
    const { rerender } = render(<InfectionScreenAlert signs={['fever']} />);
    rerender(<InfectionScreenAlert signs={['fever', 'malaise']} />);

    expect(scroll).toHaveBeenCalledTimes(1);
  });

  it('Dado redução de movimento no sistema, Então rola sem animação', () => {
    const scroll = stubScroll();
    stubReducedMotion(true);
    render(<InfectionScreenAlert signs={['fever']} />);

    expect(scroll).toHaveBeenCalledWith({ block: 'nearest', behavior: 'auto' });
  });

  it('Dado nenhum sinal que dispare aviso, Então não há alerta nem rolagem', () => {
    const scroll = stubScroll();
    render(<InfectionScreenAlert signs={[]} />);

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(scroll).not.toHaveBeenCalled();
  });
});
