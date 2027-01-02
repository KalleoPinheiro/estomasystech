import { describe, expect, it } from 'vitest';
import { practiceOf } from '@/domain/professional/solo-practice';

const eu = { id: 'eu', isActive: true };
const colega = { id: 'colega', isActive: true };

describe('Feature: reconhecer quem atende sozinha (DEV-273)', () => {
  it.each([
    ['a única profissional ativa', 'eu', [eu], 'solo'],
    [
      'colega inativa ao lado dela',
      'eu',
      [{ ...colega, isActive: false }, eu],
      'solo',
    ],
    ['outra profissional ativa', 'eu', [eu, colega], 'team'],
    ['conta sem cadastro profissional', null, [colega], null],
    ['cadastro dela inativo', 'eu', [{ ...eu, isActive: false }, colega], null],
    ['empresa sem profissional', 'eu', [], null],
  ] as const)('Dado %s, Então responde %s', (_caso, own, members, expected) => {
    expect(practiceOf(own, members)).toBe(expected);
  });
});
