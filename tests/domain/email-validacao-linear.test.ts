import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { normalizeAccountEmail } from '@/domain/auth/user-account';
import { normalizeOptionalEmail } from '@/domain/shared/person-validation';

/** A regra escrita por extenso: uma arroba, sem espaço, e um ponto no meio do domínio. */
function isEmail(text: string): boolean {
  const [local, domain, ...rest] = text.split('@');
  if (!local || !domain || rest.length > 0 || /\s/.test(text)) return false;
  return domain.slice(1, -1).includes('.');
}

const accepts = (validate: (raw: string) => unknown, raw: string) => {
  try {
    validate(raw);
    return true;
  } catch {
    return false;
  }
};

describe.each([
  ['conta', normalizeAccountEmail],
  ['contato', normalizeOptionalEmail],
])('Feature: formato do e-mail de %s', (_name, validate) => {
  it('Aceita e recusa exatamente o que a regra diz', () => {
    const text = fc
      .array(fc.constantFrom('a', '@', '.', ' ', 'b'), {
        minLength: 1,
        maxLength: 12,
      })
      .map((chars) => chars.join('').trim())
      .filter((value) => value.length > 0);
    fc.assert(
      fc.property(text, (value) => {
        expect(accepts(validate, value)).toBe(isEmail(value));
      }),
      { numRuns: 2000 },
    );
  });

  it.each(['a@b.c', 'a@..c', 'a@b..c', 'a@b.c.d'])('Aceita «%s»', (value) => {
    expect(accepts(validate, value)).toBe(true);
  });

  it.each(['a@b', 'a@.c', 'a@b.', '@b.c', 'a@@b.c', 'a b@c.d'])(
    'Recusa «%s»',
    (value) => {
      expect(accepts(validate, value)).toBe(false);
    },
  );

  it('Texto muito longo é recusado na hora', () => {
    const started = performance.now();
    expect(accepts(validate, `a@${'a.'.repeat(80_000)}@`)).toBe(false);
    expect(performance.now() - started).toBeLessThan(1_000);
  });
});
