import { describe, expect, it } from 'vitest';
import { ConditionAssessment } from '@/domain/clinical/condition-assessment';
import {
  BIOFILM_SIGNS,
  classificationsFor,
  infectionScreen,
  infectionScreenWarnings,
  MNEMONIC_THRESHOLD,
  PERIWOUND_SKIN_SIGNS,
  parseCodes,
  validateWoundAssessmentExtras,
  validateWoundClassification,
  WOUND_CLASSIFICATIONS,
} from '@/domain/clinical/wound-assessment-extras';
import {
  INFECTION_SIGNS,
  infectionCoherenceWarnings,
} from '@/domain/clinical/wound-time';
import { ValidationError } from '@/domain/shared/errors';

describe('Feature: Campos do modelo da clínica na avaliação de ferida (#959)', () => {
  describe('Cenário: vocabulário', () => {
    it('Dado as etiologias com escala própria, Então cada uma tem a sua lista', () => {
      expect(WOUND_CLASSIFICATIONS.pressure_injury).toEqual([
        'stage_1',
        'stage_2',
        'stage_3',
        'stage_4',
        'unstageable',
        'deep_tissue',
      ]);
      expect(WOUND_CLASSIFICATIONS.skin_tear).toEqual([
        'type_1',
        'type_2',
        'type_3',
      ]);
      expect(WOUND_CLASSIFICATIONS.incontinence_dermatitis).toEqual([
        'category_1a',
        'category_1b',
        'category_2a',
        'category_2b',
      ]);
      expect(WOUND_CLASSIFICATIONS.peristomal_dermatitis).toEqual([
        'l1',
        'l2',
        'l3',
        'l4',
        'lx',
      ]);
      expect(WOUND_CLASSIFICATIONS.burn).toHaveLength(4);
      expect(WOUND_CLASSIFICATIONS.dehiscence).toHaveLength(6);
      expect(WOUND_CLASSIFICATIONS.marsi).toHaveLength(7);
      expect(MNEMONIC_THRESHOLD).toBe(3);
    });

    it('Dado os sinais novos de infecção, Então entram no vocabulário do TIME', () => {
      for (const sign of [
        'debris',
        'wound_enlargement',
        'probes_to_bone',
        'satellite_breakdown',
        'lethargy',
        'appetite_loss',
      ]) {
        expect(INFECTION_SIGNS).toContain(sign);
      }
    });
  });

  describe('Cenário: classificação pela etiologia', () => {
    it('Dado etiologia sem escala ou ausente, Então não há classificações', () => {
      expect(classificationsFor('venous')).toEqual([]);
      expect(classificationsFor(null)).toEqual([]);
      expect(classificationsFor(undefined)).toEqual([]);
    });

    it('Dado classificação da etiologia certa ou vazia, Então aceita', () => {
      expect(() =>
        validateWoundClassification('pressure_injury', 'stage_3'),
      ).not.toThrow();
      expect(() => validateWoundClassification('venous', null)).not.toThrow();
      expect(() => validateWoundClassification(null, '')).not.toThrow();
    });

    it('Dado classificação de outra etiologia, Então recusa com a mensagem', () => {
      expect(() => validateWoundClassification('burn', 'stage_3')).toThrow(
        new ValidationError(
          'Classificação stage_3 não se aplica à etiologia da ferida',
        ),
      );
    });

    it('Dado classificação sem etiologia na ferida, Então recusa', () => {
      expect(() => validateWoundClassification(null, 'stage_1')).toThrow(
        ValidationError,
      );
    });
  });

  describe('Cenário: validação dos campos', () => {
    it('Dado todos vazios ou válidos nos limites, Então aceita', () => {
      expect(() => validateWoundAssessmentExtras({})).not.toThrow();
      expect(() =>
        validateWoundAssessmentExtras({
          tunnelDepthMm: 0,
          tunnelClock: 1,
          painAtDressing: 0,
          periwoundSkin: 'intact, erythema',
          biofilmSigns: 'visible_film',
        }),
      ).not.toThrow();
      expect(() =>
        validateWoundAssessmentExtras({ tunnelClock: 12, painAtDressing: 10 }),
      ).not.toThrow();
    });

    it.each([
      [{ tunnelDepthMm: -1 }, 'Profundidade do túnel não pode ser negativa'],
      [{ tunnelDepthMm: 1.5 }, 'Profundidade do túnel não pode ser negativa'],
      [{ tunnelClock: 0 }, 'Posição do túnel deve ser uma hora de 1 a 12'],
      [{ tunnelClock: 13 }, 'Posição do túnel deve ser uma hora de 1 a 12'],
      [{ painAtDressing: -1 }, 'Dor no curativo deve estar entre 0 e 10'],
      [{ painAtDressing: 11 }, 'Dor no curativo deve estar entre 0 e 10'],
      [
        { periwoundSkin: 'intact,azul' },
        'Sinais da pele adjacente inválidos: azul',
      ],
      [{ biofilmSigns: 'gosma' }, 'Sinais de biofilme inválidos: gosma'],
    ])('Dado %o, Então recusa com "%s"', (props, message) => {
      expect(() => validateWoundAssessmentExtras(props)).toThrow(
        new ValidationError(message),
      );
    });

    it('Dado CSV com espaços e vazios, Quando ler, Então devolve só os códigos', () => {
      expect(parseCodes(' intact , ,erythema')).toEqual(['intact', 'erythema']);
      expect(parseCodes(null)).toEqual([]);
      expect(parseCodes(undefined)).toEqual([]);
    });

    it('Dado as listas, Então têm os códigos do modelo', () => {
      expect(PERIWOUND_SKIN_SIGNS).toContain('maceration');
      expect(BIOFILM_SIGNS[0]).toBe('visible_film');
      expect(BIOFILM_SIGNS).toHaveLength(7);
    });
  });

  describe('Cenário: triagem por NERDS, STONEES e sinais sistêmicos', () => {
    it('Dado eritema e edema, Então contam como uma letra só do STONEES', () => {
      expect(infectionScreen('erythema,edema')).toEqual({
        nerds: 0,
        stonees: 1,
        systemic: false,
      });
    });

    it('Dado sinais comuns aos dois, Então contam nos dois', () => {
      expect(
        infectionScreen('increased_exudate,malodor,debris,probes_to_bone'),
      ).toEqual({ nerds: 3, stonees: 3, systemic: false });
    });

    it.each(['fever', 'malaise', 'lethargy', 'appetite_loss'])(
      'Dado %s, Então é sinal sistêmico',
      (sign) => {
        expect(infectionScreen(sign).systemic).toBe(true);
      },
    );

    it('Dado sem sinais, Então tudo zerado e sem avisos', () => {
      const screen = infectionScreen(null);
      expect(screen).toEqual({ nerds: 0, stonees: 0, systemic: false });
      expect(infectionScreenWarnings(screen)).toEqual([]);
    });

    it('Dado sistêmico e 3 letras de cada, Então avisa as três coisas na ordem', () => {
      expect(
        infectionScreenWarnings({ nerds: 3, stonees: 4, systemic: true }),
      ).toEqual([
        'Sinal sistêmico de infecção: encaminhe o paciente para avaliação médica agora.',
        '4 sinais de STONEES: sugere infecção profunda.',
        '3 sinais de NERDS: sugere infecção superficial.',
      ]);
    });

    it('Dado 2 letras de cada, Então não avisa', () => {
      expect(
        infectionScreenWarnings({ nerds: 2, stonees: 2, systemic: false }),
      ).toEqual([]);
    });

    it('Dado letargia com nível local, Então o aviso de coerência pede infecção sistêmica', () => {
      expect(infectionCoherenceWarnings('local', 'lethargy')).toHaveLength(1);
    });

    it('Dado debris com nível sem sinais, Então avisa a incoerência', () => {
      expect(infectionCoherenceWarnings('none', 'debris')).toHaveLength(1);
      expect(infectionCoherenceWarnings('local', 'debris')).toEqual([]);
    });
  });

  describe('Cenário: avaliação com os campos novos', () => {
    it('Dado avaliação preenchida, Então expõe os campos normalizados', () => {
      const assessment = ConditionAssessment.create({
        conditionId: 'c1',
        woundClassification: 'stage_2',
        tunnelDepthMm: 15,
        tunnelClock: 12,
        periwoundSkin: 'erythema,maceration',
        painAtDressing: 6,
        biofilmSigns: ' visible_film ',
      });

      expect(assessment.woundClassification).toBe('stage_2');
      expect(assessment.tunnelDepthMm).toBe(15);
      expect(assessment.tunnelClock).toBe(12);
      expect(assessment.periwoundSkin).toEqual(['erythema', 'maceration']);
      expect(assessment.painAtDressing).toBe(6);
      expect(assessment.biofilmSigns).toEqual(['visible_film']);
    });

    it('Dado avaliação sem os campos, Então ficam nulos ou vazios', () => {
      const assessment = ConditionAssessment.create({
        conditionId: 'c1',
        periwoundSkin: '  ',
      });

      expect(assessment.woundClassification).toBeNull();
      expect(assessment.tunnelDepthMm).toBeNull();
      expect(assessment.tunnelClock).toBeNull();
      expect(assessment.periwoundSkin).toEqual([]);
      expect(assessment.painAtDressing).toBeNull();
      expect(assessment.biofilmSigns).toEqual([]);
    });

    it('Dado dor no curativo fora da escala, Quando criar, Então recusa', () => {
      expect(() =>
        ConditionAssessment.create({ conditionId: 'c1', painAtDressing: 12 }),
      ).toThrow(ValidationError);
    });

    it('Dado estado antigo, Quando restaurar, Então os getters devolvem vazio', () => {
      const assessment = ConditionAssessment.restore({
        id: 'a1',
        conditionId: 'c1',
        createdAt: new Date('2026-01-01T00:00:00Z'),
      });

      expect(assessment.woundClassification).toBeNull();
      expect(assessment.tunnelClock).toBeNull();
      expect(assessment.painAtDressing).toBeNull();
      expect(assessment.tunnelDepthMm).toBeNull();
      expect(assessment.periwoundSkin).toEqual([]);
      expect(assessment.biofilmSigns).toEqual([]);
    });
  });
});
