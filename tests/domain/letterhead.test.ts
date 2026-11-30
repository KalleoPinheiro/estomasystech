import { describe, expect, it } from 'vitest';
import { Clinic } from '@/domain/clinic/clinic';
import {
  EMPTY_LETTERHEAD,
  LETTERHEAD_COLOR_INVALID_MESSAGE,
  LETTERHEAD_FOOTER_MAX,
  LETTERHEAD_FOOTER_TOO_LONG_MESSAGE,
  letterheadFromStored,
  parseLetterhead,
} from '@/domain/clinic/letterhead';
import { ValidationError } from '@/domain/shared/errors';

describe('Feature: timbre dos documentos (#965)', () => {
  it('Dada cor #RRGGBB e rodapé, Quando validar, Então guarda a cor em minúsculas e o rodapé sem espaços nas pontas', () => {
    expect(
      parseLetterhead({ color: ' #1F6F8B ', footer: '  COREN-SP 123  ' }),
    ).toEqual({ color: '#1f6f8b', footer: 'COREN-SP 123' });
  });

  it('Dados campos vazios, ausentes ou nulos, Quando validar, Então limpa o timbre', () => {
    expect(parseLetterhead({})).toEqual(EMPTY_LETTERHEAD);
    expect(parseLetterhead({ color: null, footer: null })).toEqual(
      EMPTY_LETTERHEAD,
    );
    expect(parseLetterhead({ color: '   ', footer: ' \n ' })).toEqual(
      EMPTY_LETTERHEAD,
    );
  });

  it.each([['#12345'], ['123456'], ['#12345g'], ['red'], ['#1234567']])(
    'Dada cor fora do formato (%s), Quando validar, Então recusa',
    (color) => {
      expect(() => parseLetterhead({ color })).toThrow(
        LETTERHEAD_COLOR_INVALID_MESSAGE,
      );
    },
  );

  it('Dada cor que não é texto, Quando validar, Então recusa', () => {
    expect(() => parseLetterhead({ color: 123 })).toThrow(ValidationError);
  });

  it('Dado rodapé no limite, Quando validar, Então aceita; um a mais, recusa', () => {
    const limit = 'a'.repeat(LETTERHEAD_FOOTER_MAX);
    expect(parseLetterhead({ footer: limit }).footer).toBe(limit);
    expect(() => parseLetterhead({ footer: `${limit}a` })).toThrow(
      LETTERHEAD_FOOTER_TOO_LONG_MESSAGE,
    );
  });

  it('Dado rodapé que não é texto, Quando validar, Então recusa', () => {
    expect(() => parseLetterhead({ footer: ['x'] })).toThrow(
      'Rodapé do timbre inválido',
    );
  });

  it('Dado valor gravado fora do formato, Quando ler, Então vale sem cor; rodapé vazio vira nulo', () => {
    expect(letterheadFromStored('#ABCDEF', ' Tel. 11 ')).toEqual({
      color: '#abcdef',
      footer: 'Tel. 11',
    });
    expect(letterheadFromStored('azul', '   ')).toEqual(EMPTY_LETTERHEAD);
    expect(letterheadFromStored(null, null)).toEqual(EMPTY_LETTERHEAD);
    expect(letterheadFromStored(undefined, undefined)).toEqual(
      EMPTY_LETTERHEAD,
    );
  });

  it('Dada clínica sem timbre, Quando trocar, Então a nova instância traz o timbre e a antiga não muda', () => {
    const clinic = Clinic.restore({
      id: 'c1',
      name: 'Clínica',
      createdBy: 'a',
      createdAt: new Date(),
    });
    const changed = clinic.withLetterhead({ color: '#112233', footer: 'Tel.' });

    expect(clinic.letterhead).toEqual(EMPTY_LETTERHEAD);
    expect(changed.letterhead).toEqual({ color: '#112233', footer: 'Tel.' });
    expect(changed.name).toBe('Clínica');
  });
});
