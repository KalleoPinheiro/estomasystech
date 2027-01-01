import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newEvolutionHref, takesClinicalRecord } from '@/lib/evolution-link';

/** 15h de 10/03 em São Paulo; o dia da clínica acaba às 03:00 UTC de 11/03. */
const now = new Date('2026-03-10T18:00:00.000Z');

beforeEach(() => vi.stubEnv('APP_TIMEZONE', 'America/Sao_Paulo'));
afterEach(() => vi.unstubAllEnvs());

describe('Feature: da consulta direto para a evolução (DEV-267)', () => {
  it.each([
    ['scheduled', true],
    ['confirmed', true],
    ['completed', true],
    ['cancelled', false],
    ['no_show', false],
  ])(
    'Dado consulta de hoje com status %s, Então aceita registro = %s',
    (status, expected) => {
      expect(
        takesClinicalRecord(
          { status, startsAt: '2026-03-10T12:00:00.000Z' },
          now,
        ),
      ).toBe(expected);
    },
  );

  it.each([
    ['passada', '2026-02-01T12:00:00.000Z', true],
    ['hoje mais tarde, no último minuto', '2026-03-11T02:59:00.000Z', true],
    ['meia-noite de amanhã', '2026-03-11T03:00:00.000Z', false],
  ])(
    'Dado consulta %s, Então o dia vale no fuso da clínica',
    (_caso, startsAt, expected) => {
      expect(takesClinicalRecord({ status: 'confirmed', startsAt }, now)).toBe(
        expected,
      );
      expect(
        takesClinicalRecord(
          { status: 'confirmed', startsAt: new Date(startsAt) },
          now,
        ),
      ).toBe(expected);
    },
  );

  it('Dado a consulta, Quando monta o endereço, Então abre a aba com a consulta', () => {
    expect(newEvolutionHref({ id: 'con-1', patientId: 'pac-1' })).toBe(
      '/pacientes/pac-1?aba=evolucoes&consulta=con-1',
    );
  });
});
