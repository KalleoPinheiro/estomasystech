import { describe, expect, it } from 'vitest';
import { completeTime24h, isTime24h, maskTime24h } from '@/lib/time-input';

describe('Feature: hora em 24h digitada em qualquer aparelho', () => {
  it.each([
    ['', ''],
    ['1', '1'],
    ['14', '14'],
    ['143', '14:3'],
    ['1430', '14:30'],
    ['14305', '14:30'],
    ['93', '09:3'],
    ['0930', '09:30'],
    ['09:3', '09:3'],
    ['14:', '14:'],
    ['9:3', '9:3'],
    ['9:30', '09:30'],
    ['14h30', '14:30'],
    ['14:30:59', '14:30'],
    ['10:305', '10:30'],
  ])('Dado %j, Então mostra %j', (typed, shown) => {
    expect(maskTime24h(typed)).toBe(shown);
  });

  it.each([
    ['9', '09:00'],
    ['14', '14:00'],
    ['14:', '14:00'],
    ['14:3', '14:3'],
    ['14:30', '14:30'],
    ['', ''],
  ])('Ao sair do campo com %j, Então fica %j', (typed, shown) => {
    expect(completeTime24h(typed)).toBe(shown);
  });

  it.each([
    ['00:00', true],
    ['19:59', true],
    ['23:59', true],
    ['24:00', false],
    ['12:60', false],
    ['9:30', false],
    ['2:30 PM', false],
    ['112:30', false],
  ])('%j é hora válida? %s', (value, valid) => {
    expect(isTime24h(value)).toBe(valid);
  });
});
