import { describe, expect, it } from 'vitest';
import {
  hasHighOutput,
  stomaAssessmentSummary,
} from '@/lib/stoma-assessment-summary';

describe('Feature: resumo da avaliação de estomia (#960)', () => {
  it('Dado avaliação sem campos de estomia, Então não há resumo', () => {
    expect(stomaAssessmentSummary(undefined)).toBeNull();
    expect(stomaAssessmentSummary({})).toBeNull();
    expect(hasHighOutput(undefined)).toBe(false);
  });

  it('Dado alto débito, Então o resumo começa pelo alerta', () => {
    const stoma = { stomaEffluent: 'liquid', stomaOutputMl: 1500 };
    expect(stomaAssessmentSummary(stoma)).toBe(
      'Fezes líquidas, Alto débito: 1500 ml/24 h',
    );
    expect(hasHighOutput(stoma)).toBe(true);
  });

  it('Dado débito normal, Então mostra o débito sem alerta', () => {
    const stoma = { stomaOutputMl: 800 };
    expect(stomaAssessmentSummary(stoma)).toBe('débito 800 ml/24 h');
    expect(hasHighOutput(stoma)).toBe(false);
  });

  it('Dado estomia, equipamento, adjuvantes e autocuidado, Então junta tudo em ordem', () => {
    expect(
      stomaAssessmentSummary({
        stomaMucosaColor: 'bright_red',
        stomaShape: 'round',
        stomaDiameterMm: 30,
        stomaHeight: 'protruding',
        stomaHeightMm: 15,
        stomaDrainageAngle: 'central',
        appliancePieces: 'two_piece',
        applianceBag: 'drainable',
        appliancePlate: 'convex',
        applianceCut: 'cut_to_fit',
        applianceChangeDays: 3,
        applianceSource: 'public_program',
        stomaAdjuvants: ['powder', 'ring'],
        stomaSelfCare: ['emptying'],
      }),
    ).toBe(
      'mucosa vermelho vivo, redondo, Ø 30 mm, protrusa 15 mm, drenagem central · ' +
        'Equipamento: Duas peças, drenável, placa convexa, recortável, troca a cada 3 dias, ' +
        'origem: programa público (polo) · Adjuvantes: pó, anel · Faz sozinho: esvaziamento',
    );
  });

  it('Dado altura só em mm, Então mostra a medida', () => {
    expect(stomaAssessmentSummary({ stomaHeightMm: 5 })).toBe('5 mm');
  });

  it('Dado cateter de gastrostomia, Então resume tipo, calibre, balão, anteparo, giro e troca', () => {
    expect(
      stomaAssessmentSummary({
        gastroCatheter: 'low_profile',
        gastroFrench: 18,
        gastroBalloonMl: 5,
        gastroBumperCm: 2,
        gastroRotationFree: true,
        gastroLastChange: '2026-10-15',
      }),
    ).toBe(
      'Cateter: Botton (baixo perfil), 18 Fr, balão 5 ml, anteparo na marca 2 cm, gira livre, última troca 15/10/2026',
    );
    expect(stomaAssessmentSummary({ gastroRotationFree: false })).toBe(
      'Cateter: não gira',
    );
  });

  it('Dado código desconhecido, Então mostra o próprio código', () => {
    expect(
      stomaAssessmentSummary({ stomaEffluent: 'novo', stomaAdjuvants: ['X'] }),
    ).toBe('novo · Adjuvantes: x');
  });
});
