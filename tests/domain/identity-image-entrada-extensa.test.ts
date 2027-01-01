import { describe, expect, it } from 'vitest';
import {
  detectIdentityImage,
  prepareSvg,
} from '@/domain/clinic/identity-image';
import { sanitizeSvg } from '@/domain/clinic/svg-sanitizer';
import { ValidationError } from '@/domain/shared/errors';

const text = (value: string) => new TextEncoder().encode(value);

/** Folga larga para máquina lenta: o custo linear fica na casa de 1 ms. */
const MAX_MS = 1000;

function elapsed(run: () => void): number {
  const start = performance.now();
  run();
  return performance.now() - start;
}

describe('Feature: a validação da imagem de identidade responde rápido com entrada repetitiva (DEV-260)', () => {
  it.each([
    ['comentário', '<!---->'.repeat(30)],
    ['BOM', '\uFEFF'.repeat(36)],
    ['instrução de processamento', '<??>'.repeat(30)],
  ])(
    'Dado %s repetido sem <svg>, Quando detectar, Então recusa o formato sem demora',
    (_nome, source) => {
      const data = text(source);

      const ms = elapsed(() =>
        expect(() => detectIdentityImage(data)).toThrow(
          /Formato de imagem não suportado/,
        ),
      );

      expect(ms).toBeLessThan(MAX_MS);
    },
  );

  it.each([
    ['atributo', `<svg fill="${'url('.repeat(50_000)}"/>`],
    ['<style>', `<svg><style>${'url('.repeat(50_000)}</style></svg>`],
  ])(
    'Dado url( repetido sem fechamento em %s, Quando preparar, Então recusa sem demora',
    (_nome, source) => {
      const ms = elapsed(() =>
        expect(() => prepareSvg(source)).toThrow(
          'SVG não aceito: referência externa em url()',
        ),
      );

      expect(ms).toBeLessThan(MAX_MS);
    },
  );

  it('Dado comentário CSS aberto e repetido, Quando sanitizar, Então descarta até o fim sem demora', () => {
    let out = '';

    const ms = elapsed(() => {
      out = sanitizeSvg(
        `<svg><style>.a{fill:red}${'/* '.repeat(200_000)}</style></svg>`,
      );
    });

    expect(out).toContain('<style>.a{fill:red}</style>');
    expect(ms).toBeLessThan(MAX_MS);
  });
});

describe('Feature: o prólogo do SVG continua valendo como antes (DEV-260)', () => {
  it.each([
    ['BOM, espaço e quebra de linha', '\uFEFF\uFEFF \n\t<svg/>'],
    ['vários comentários', '<!-- a --><!-- b -->\n<svg>'],
    ['comentário com marcação dentro', '<!-- <svg> <? --><svg/>'],
    ['doctype em minúsculas', '<!doctype svg><SVG >'],
    ['prólogo completo repetido', '<?a?><!--b--><!DOCTYPE c> <?d?><svg\n/>'],
  ])('Dado %s, Quando detectar, Então é svg com o texto inteiro', (_n, src) => {
    expect(detectIdentityImage(text(`\uFEFF${src}`))).toEqual({
      type: 'svg',
      text: src,
    });
  });

  it.each([
    ['comentário sem fechamento', '<!-- a <svg/>'],
    ['instrução sem fechamento', '<?xml <svg/>'],
    ['doctype sem fechamento', '<!DOCTYPE svg'],
    ['texto antes do svg', '<!-- a -->x<svg/>'],
    ['elemento que só começa por svg', '<!-- a --><svgx/>'],
    ['outro elemento antes do svg', '<g/><svg/>'],
  ])('Dado %s, Quando detectar, Então recusa o formato', (_nome, source) => {
    expect(() => detectIdentityImage(text(source))).toThrow(ValidationError);
  });
});

describe('Feature: a folha de <style> é conferida inteira, mesmo dividida em trechos (DEV-260)', () => {
  const style = (css: string) =>
    sanitizeSvg(`<svg><style>${css}</style></svg>`);

  it('Dado comentário CSS em volta dos limites do CDATA, Quando sanitizar, Então mantém só as regras', () => {
    expect(style('/*<![CDATA[*/ .a{fill:red} /*]]>*/')).toContain(
      '<style>.a{fill:red}</style>',
    );
  });

  it('Dado url() de fragmento dividido entre texto e CDATA, Quando sanitizar, Então aceita', () => {
    expect(style('.a{fill:url(<![CDATA[#g)]]>}')).toContain(
      '<style>.a{fill:url(#g)}</style>',
    );
  });

  it('Dado elemento entre dois trechos, Quando sanitizar, Então junta as regras e mantém o elemento', () => {
    expect(style('.a{fill:red}<g id="k"/>.b{fill:blue}')).toContain(
      '<style>.a{fill:red}.b{fill:blue}<g id="k"/></style>',
    );
  });

  it.each([
    ['CDATA no meio do nome', '.a{fill:u<![CDATA[rl(https://x.test/a)]]>}'],
    ['elemento no meio do nome', '.a{fill:u<g/>rl(https://x.test/a)}'],
    ['comentário no meio do nome', '.a{fill:u/**/rl(https://x.test/a)}'],
  ])(
    'Dado url externa dividida por %s, Quando sanitizar, Então recusa',
    (_nome, css) => {
      expect(() => style(css)).toThrow(
        'SVG não aceito: referência externa em url()',
      );
    },
  );

  it('Dado @ dentro de comentário CSS, Quando sanitizar, Então recusa como antes', () => {
    expect(() => style('/* @import */.a{fill:red}')).toThrow(
      'SVG não aceito: <style> com at-rule',
    );
  });
});
