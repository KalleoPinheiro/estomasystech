import { describe, expect, it } from 'vitest';
import { ClinicalCondition } from '@/domain/clinical/clinical-condition';
import {
  CHRONIC_AFTER_DAYS,
  chronicityWarning,
  evolutionDays,
  normalizeWoundProfile,
  validateWoundProfile,
  WOUND_CHRONICITIES,
  WOUND_ETIOLOGIES,
} from '@/domain/clinical/wound-profile';
import { ValidationError } from '@/domain/shared/errors';

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-11-29T12:00:00Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY_MS);

describe('Feature: Perfil da ferida (#959)', () => {
  describe('Cenário: vocabulário', () => {
    it('Dado o modelo da clínica, Então lista as 15 etiologias em códigos estáveis', () => {
      expect(WOUND_ETIOLOGIES).toEqual([
        'pressure_injury',
        'burn',
        'dehiscence',
        'malignant',
        'radiodermatitis',
        'skin_tear',
        'incontinence_dermatitis',
        'marsi',
        'peristomal_dermatitis',
        'kennedy_terminal',
        'venous',
        'arterial',
        'mixed',
        'diabetic_foot',
        'other',
      ]);
      expect(WOUND_CHRONICITIES).toEqual(['acute', 'chronic']);
      expect(CHRONIC_AFTER_DAYS).toBe(90);
    });
  });

  describe('Cenário: validação', () => {
    it('Dado perfil vazio ou com códigos válidos, Quando validar, Então aceita', () => {
      expect(() => validateWoundProfile({})).not.toThrow();
      expect(() =>
        validateWoundProfile({
          etiology: 'venous',
          chronicity: 'chronic',
          recurrent: true,
        }),
      ).not.toThrow();
    });

    it('Dado etiologia fora da lista, Quando validar, Então recusa com a mensagem do campo', () => {
      expect(() => validateWoundProfile({ etiology: 'ulcera' })).toThrow(
        new ValidationError('Etiologia inválida: ulcera'),
      );
    });

    it('Dado cronicidade fora da lista, Quando validar, Então recusa com a mensagem do campo', () => {
      expect(() => validateWoundProfile({ chronicity: 'subaguda' })).toThrow(
        new ValidationError('Cronicidade inválida: subaguda'),
      );
    });
  });

  describe('Cenário: normalização por tipo de condição', () => {
    it('Dado ferida com perfil, Quando normalizar, Então mantém os valores', () => {
      expect(
        normalizeWoundProfile('wound', {
          etiology: 'burn',
          chronicity: 'acute',
          recurrent: false,
        }),
      ).toEqual({ etiology: 'burn', chronicity: 'acute', recurrent: false });
    });

    it('Dado ferida sem perfil, Quando normalizar, Então grava nulos', () => {
      expect(normalizeWoundProfile('wound', {})).toEqual({
        etiology: null,
        chronicity: null,
        recurrent: null,
      });
    });

    it('Dado estomia com perfil, Quando normalizar, Então descarta tudo', () => {
      expect(
        normalizeWoundProfile('stoma', {
          etiology: 'venous',
          chronicity: 'chronic',
          recurrent: true,
        }),
      ).toEqual({ etiology: null, chronicity: null, recurrent: null });
    });
  });

  describe('Cenário: tempo de evolução', () => {
    it('Dado sem data de início, Então é null', () => {
      expect(evolutionDays(null, NOW)).toBeNull();
      expect(evolutionDays(undefined, NOW)).toBeNull();
    });

    it('Dado início há 45 dias e meio, Então conta 45 dias inteiros', () => {
      expect(evolutionDays(daysAgo(45.5), NOW)).toBe(45);
    });

    it('Dado início no mesmo instante, Então conta 0 dias', () => {
      expect(evolutionDays(NOW, NOW)).toBe(0);
    });

    it('Dado início no futuro, Então não fica negativo', () => {
      expect(evolutionDays(daysAgo(-3), NOW)).toBe(0);
    });
  });

  describe('Cenário: aviso de cronicidade', () => {
    it('Dado aguda com mais de 90 dias, Então avisa para conferir', () => {
      expect(chronicityWarning('acute', 91)).toBe(
        'A lesão tem mais de 90 dias; confira se não é crônica.',
      );
    });

    it('Dado aguda com exatamente 90 dias, Então não avisa', () => {
      expect(chronicityWarning('acute', 90)).toBeNull();
    });

    it('Dado crônica, sem cronicidade ou sem tempo, Então não avisa', () => {
      expect(chronicityWarning('chronic', 400)).toBeNull();
      expect(chronicityWarning(null, 400)).toBeNull();
      expect(chronicityWarning('acute', null)).toBeNull();
    });
  });

  describe('Cenário: condição clínica com perfil', () => {
    it('Dado ferida com perfil, Quando criar, Então expõe etiologia, cronicidade e recidiva', () => {
      const condition = ClinicalCondition.create({
        patientId: 'p1',
        kind: 'wound',
        title: 'Úlcera perna E',
        etiology: 'venous',
        chronicity: 'chronic',
        recurrent: true,
      });

      expect(condition.etiology).toBe('venous');
      expect(condition.chronicity).toBe('chronic');
      expect(condition.recurrent).toBe(true);
    });

    it('Dado ferida sem perfil, Quando criar, Então os campos ficam nulos', () => {
      const condition = ClinicalCondition.create({
        patientId: 'p1',
        kind: 'wound',
        title: 'Ferida',
      });

      expect(condition.etiology).toBeNull();
      expect(condition.chronicity).toBeNull();
      expect(condition.recurrent).toBeNull();
    });

    it('Dado estomia com perfil, Quando criar, Então o perfil é descartado', () => {
      const condition = ClinicalCondition.create({
        patientId: 'p1',
        kind: 'stoma',
        title: 'Colostomia',
        stomaType: 'colostomia',
        etiology: 'venous',
        chronicity: 'chronic',
        recurrent: true,
      });

      expect(condition.etiology).toBeNull();
      expect(condition.chronicity).toBeNull();
      expect(condition.recurrent).toBeNull();
    });

    it('Dado etiologia inválida, Quando criar, Então lança ValidationError', () => {
      expect(() =>
        ClinicalCondition.create({
          patientId: 'p1',
          kind: 'wound',
          title: 'Ferida',
          etiology: 'xyz',
        }),
      ).toThrow(ValidationError);
    });

    it('Dado estado antigo sem perfil, Quando restaurar, Então os getters devolvem null', () => {
      const condition = ClinicalCondition.restore({
        id: 'c1',
        patientId: 'p1',
        kind: 'wound',
        title: 'Ferida',
        status: 'active',
        createdAt: NOW,
      });

      expect(condition.etiology).toBeNull();
      expect(condition.chronicity).toBeNull();
      expect(condition.recurrent).toBeNull();
    });

    it('Dado ferida com perfil resolvida, Quando resolver, Então mantém o perfil', () => {
      const resolved = ClinicalCondition.create({
        patientId: 'p1',
        kind: 'wound',
        title: 'Ferida',
        etiology: 'pressure_injury',
        recurrent: false,
      }).resolve();

      expect(resolved.etiology).toBe('pressure_injury');
      expect(resolved.recurrent).toBe(false);
    });
  });
});
