import { describe, expect, it } from 'vitest';
import { ConditionAssessment } from '@/domain/clinical/condition-assessment';
import {
  BIOFILM_SIGNS,
  PERIWOUND_SKIN_SIGNS,
  WOUND_CLASSIFICATIONS,
} from '@/domain/clinical/wound-assessment-extras';
import { INFECTION_SIGNS } from '@/domain/clinical/wound-time';
import { type AssessmentDto, toAssessmentDto } from '@/lib/dto';
import {
  BIOFILM_SIGN_LABELS,
  INFECTION_SIGN_LABELS,
  PERIWOUND_SKIN_LABELS,
  WOUND_CLASSIFICATION_LABELS,
} from '@/lib/format';
import { assessmentSchema } from '@/lib/patient-record-schemas';
import { woundExtrasSummary } from '@/lib/wound-time-summary';

const base = { id: 'a1', createdAt: '2026-11-29T00:00:00.000Z' };

describe('Feature: Série da avaliação de ferida com o modelo da clínica (#959)', () => {
  it('Dado cada código do domínio, Então há rótulo em pt-BR', () => {
    const classifications = Object.values(WOUND_CLASSIFICATIONS).flat();
    for (const code of classifications) {
      expect(WOUND_CLASSIFICATION_LABELS[code]).toBeTruthy();
    }
    expect(Object.keys(PERIWOUND_SKIN_LABELS)).toEqual([
      ...PERIWOUND_SKIN_SIGNS,
    ]);
    expect(Object.keys(BIOFILM_SIGN_LABELS)).toEqual([...BIOFILM_SIGNS]);
    for (const sign of INFECTION_SIGNS) {
      expect(INFECTION_SIGN_LABELS[sign]).toBeTruthy();
    }
  });

  it('Dado avaliação completa, Então resume classificação, túnel, pele, dor e biofilme', () => {
    expect(
      woundExtrasSummary({
        ...base,
        woundClassification: 'stage_3',
        tunnelDepthMm: 15,
        tunnelClock: 12,
        periwoundSkin: ['erythema', 'maceration'],
        painAtDressing: 6,
        biofilmSigns: ['visible_film'],
      } as unknown as AssessmentDto),
    ).toBe(
      'Estágio 3 · Túnel 15 mm às 12h · Pele adjacente: hiperemiada, macerada · Dor no curativo 6/10 · Biofilme: película brilhante que volta após a limpeza',
    );
  });

  it('Dado túnel sem posição e código sem rótulo, Então mostra o que há', () => {
    expect(
      woundExtrasSummary({
        ...base,
        woundClassification: 'novo',
        tunnelDepthMm: 0,
        periwoundSkin: ['xyz'],
        painAtDressing: 0,
      } as unknown as AssessmentDto),
    ).toBe('novo · Túnel 0 mm · Pele adjacente: xyz · Dor no curativo 0/10');
  });

  it('Dado avaliação antiga, Então não há resumo', () => {
    expect(woundExtrasSummary(base as unknown as AssessmentDto)).toBeNull();
    expect(
      woundExtrasSummary({
        ...base,
        periwoundSkin: [],
        biofilmSigns: [],
      } as unknown as AssessmentDto),
    ).toBeNull();
  });

  it('Dado avaliação sem os campos, Quando virar DTO, Então eles não aparecem', () => {
    const dto = toAssessmentDto(
      ConditionAssessment.create({ conditionId: 'c' }),
    );
    expect(dto).not.toHaveProperty('woundClassification');
    expect(dto).not.toHaveProperty('periwoundSkin');
    expect(dto).not.toHaveProperty('painAtDressing');
  });

  it('Dado avaliação com os campos, Quando virar DTO, Então eles aparecem', () => {
    const dto = toAssessmentDto(
      ConditionAssessment.create({
        conditionId: 'c',
        woundClassification: 'type_1',
        tunnelDepthMm: 3,
        tunnelClock: 9,
        periwoundSkin: 'intact',
        painAtDressing: 4,
        biofilmSigns: 'stalled_healing',
      }),
    );
    expect(dto).toMatchObject({
      woundClassification: 'type_1',
      tunnelDepthMm: 3,
      tunnelClock: 9,
      periwoundSkin: ['intact'],
      painAtDressing: 4,
      biofilmSigns: ['stalled_healing'],
    });
  });

  it('Dado o corpo da avaliação, Quando validar, Então aceita os campos e recusa a hora fora do relógio', () => {
    expect(
      assessmentSchema.safeParse({ tunnelClock: 3, painAtDressing: 5 }).success,
    ).toBe(true);
    expect(assessmentSchema.safeParse({ tunnelClock: 13 }).success).toBe(false);
  });
});
