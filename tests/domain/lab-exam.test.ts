import { describe, expect, it } from 'vitest';
import {
  buildLabExamMatrix,
  isValidCivilDate,
  LAB_EXAM_CODES,
  LabExam,
  MAX_LAB_EXAM_NOTES_LENGTH,
  MAX_LAB_EXAM_TEXT_LENGTH,
  parseLabExamContent,
  serializeLabExamContent,
} from '@/domain/clinical/lab-exam';
import { ValidationError } from '@/domain/shared/errors';

describe('Feature: Exame laboratorial no domínio (#967)', () => {
  it('expõe catálogo de códigos, limites de texto e valida data civil AAAA-MM-DD', () => {
    expect(LAB_EXAM_CODES).toEqual([
      'hemograma',
      'pcr',
      'vhs',
      'hba1c',
      'albumina',
      'ferritina',
      'zinco',
      'vitamina_d',
      'vitamina_b12',
      'glicemia',
      'creatinina',
      'outro',
    ]);
    expect(MAX_LAB_EXAM_TEXT_LENGTH).toBe(120);
    expect(MAX_LAB_EXAM_NOTES_LENGTH).toBe(500);

    expect(isValidCivilDate('2026-02-28')).toBe(true);
    expect(isValidCivilDate('2024-02-29')).toBe(true);
    expect(isValidCivilDate('2026-02-30')).toBe(false);
    expect(isValidCivilDate('2025-02-29')).toBe(false);
    expect(isValidCivilDate('10/01/2026')).toBe(false);
    expect(isValidCivilDate('2026-13-01')).toBe(false);
    expect(isValidCivilDate('0000-01-01')).toBe(false);
  });

  it('cria exame do catálogo normalizando espaços e descartando customName em código não-outro', () => {
    const exam = LabExam.create({
      patientId: 'pac-1',
      examDate: '2026-03-15',
      examCode: 'pcr',
      customName: 'Ignorado',
      result: '  12 mg/L  ',
      referenceRange: '  < 5 mg/L  ',
      notes: '  Pós-desbridamento  ',
    });

    expect(exam.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(exam.patientId).toBe('pac-1');
    expect(exam.examDate).toBe('2026-03-15');
    expect(exam.examCode).toBe('pcr');
    expect(exam.customName).toBeNull();
    expect(exam.result).toBe('12 mg/L');
    expect(exam.referenceRange).toBe('< 5 mg/L');
    expect(exam.notes).toBe('Pós-desbridamento');
    expect(exam.createdAt).toBeInstanceOf(Date);
  });

  it('cria exame "outro" com nome personalizado, id e createdAt explícitos e opcionais vazios como null', () => {
    const createdAt = new Date('2026-03-16T10:00:00.000Z');
    const exam = LabExam.create({
      id: 'exam-custom-1',
      patientId: 'pac-1',
      examDate: '2026-03-16',
      examCode: 'outro',
      customName: '  Ácido úrico  ',
      result: '6,2 mg/dL',
      referenceRange: '   ',
      notes: '',
      createdAt,
    });

    expect(exam.id).toBe('exam-custom-1');
    expect(exam.customName).toBe('Ácido úrico');
    expect(exam.referenceRange).toBeNull();
    expect(exam.notes).toBeNull();
    expect(exam.createdAt).toBe(createdAt);
  });

  it('rejeita entradas inválidas em LabExam.create com ValidationError', () => {
    const base = {
      patientId: 'pac-1',
      examDate: '2026-03-15',
      examCode: 'glicemia',
      result: '98 mg/dL',
    };

    expect(() => LabExam.create({ ...base, patientId: '   ' })).toThrow(
      ValidationError,
    );
    expect(() => LabExam.create({ ...base, examDate: '2026-02-30' })).toThrow(
      ValidationError,
    );
    expect(() => LabExam.create({ ...base, examDate: '10/01/2026' })).toThrow(
      ValidationError,
    );
    expect(() => LabExam.create({ ...base, examCode: 'colesterol' })).toThrow(
      ValidationError,
    );
    expect(() =>
      LabExam.create({ ...base, examCode: 'outro', customName: null }),
    ).toThrow(ValidationError);
    expect(() =>
      LabExam.create({ ...base, examCode: 'outro', customName: '   ' }),
    ).toThrow(ValidationError);
    expect(() =>
      LabExam.create({
        ...base,
        examCode: 'outro',
        customName: 'a'.repeat(MAX_LAB_EXAM_TEXT_LENGTH + 1),
      }),
    ).toThrow(ValidationError);
    expect(() => LabExam.create({ ...base, result: '   ' })).toThrow(
      ValidationError,
    );
    expect(() =>
      LabExam.create({
        ...base,
        result: 'a'.repeat(MAX_LAB_EXAM_TEXT_LENGTH + 1),
      }),
    ).toThrow(ValidationError);
    expect(() =>
      LabExam.create({
        ...base,
        referenceRange: 'a'.repeat(MAX_LAB_EXAM_TEXT_LENGTH + 1),
      }),
    ).toThrow(ValidationError);
    expect(() =>
      LabExam.create({
        ...base,
        notes: 'a'.repeat(MAX_LAB_EXAM_NOTES_LENGTH + 1),
      }),
    ).toThrow(ValidationError);
  });

  it('restaura estado persistido e serializa/desserializa conteúdo JSON com validação', () => {
    const createdAt = new Date('2026-03-10T08:00:00.000Z');
    const restored = LabExam.restore({
      id: 'exam-1',
      patientId: 'pac-1',
      examDate: '2026-03-10',
      examCode: 'hba1c',
      customName: null,
      result: '7,4%',
      referenceRange: '< 5,7%',
      notes: 'Controle trimestral',
      createdAt,
    });

    expect(restored.id).toBe('exam-1');
    expect(restored.patientId).toBe('pac-1');
    expect(restored.examDate).toBe('2026-03-10');
    expect(restored.examCode).toBe('hba1c');
    expect(restored.customName).toBeNull();
    expect(restored.result).toBe('7,4%');
    expect(restored.referenceRange).toBe('< 5,7%');
    expect(restored.notes).toBe('Controle trimestral');
    expect(restored.createdAt).toBe(createdAt);

    const serialized = serializeLabExamContent(restored);
    expect(parseLabExamContent(serialized)).toEqual({
      examCode: 'hba1c',
      customName: null,
      result: '7,4%',
      referenceRange: '< 5,7%',
      notes: 'Controle trimestral',
    });

    expect(
      parseLabExamContent(
        JSON.stringify({
          examCode: 'pcr',
          customName: 'Ignorar',
          result: '4 mg/L',
          referenceRange: null,
          notes: null,
        }),
      ),
    ).toEqual({
      examCode: 'pcr',
      customName: null,
      result: '4 mg/L',
      referenceRange: null,
      notes: null,
    });

    expect(
      parseLabExamContent(
        JSON.stringify({
          examCode: 'outro',
          customName: '  Pré-albumina  ',
          result: '22 mg/dL',
        }),
      ),
    ).toEqual({
      examCode: 'outro',
      customName: 'Pré-albumina',
      result: '22 mg/dL',
      referenceRange: null,
      notes: null,
    });

    expect(() => parseLabExamContent('{invalido')).toThrow(ValidationError);
    expect(() => parseLabExamContent('null')).toThrow(ValidationError);
    expect(() => parseLabExamContent('[]')).toThrow(ValidationError);
    expect(() => parseLabExamContent('"texto"')).toThrow(ValidationError);
    expect(() =>
      parseLabExamContent(
        JSON.stringify({ examCode: 'desconhecido', result: '1' }),
      ),
    ).toThrow(ValidationError);
    expect(() =>
      parseLabExamContent(JSON.stringify({ examCode: 'pcr', result: ' ' })),
    ).toThrow(ValidationError);
    expect(() =>
      parseLabExamContent(JSON.stringify({ examCode: 'pcr', result: 123 })),
    ).toThrow(ValidationError);
    expect(() =>
      parseLabExamContent(JSON.stringify({ examCode: 'outro', result: '10' })),
    ).toThrow(ValidationError);
    expect(() =>
      parseLabExamContent(
        JSON.stringify({ examCode: 'outro', customName: 123, result: '10' }),
      ),
    ).toThrow(ValidationError);
    expect(() =>
      parseLabExamContent(
        JSON.stringify({
          examCode: 'pcr',
          result: '10',
          referenceRange: 99,
        }),
      ),
    ).toThrow(ValidationError);
    expect(() =>
      parseLabExamContent(
        JSON.stringify({ examCode: 'pcr', result: '10', notes: 99 }),
      ),
    ).toThrow(ValidationError);
  });

  it('monta matriz em ordem cronológica, ordem do catálogo e alfabética para "outro", resolvendo empates pelo createdAt mais recente', () => {
    expect(buildLabExamMatrix([])).toEqual({ dates: [], rows: [] });

    const pcrOld = LabExam.create({
      id: 'pcr-old',
      patientId: 'pac-1',
      examDate: '2026-03-10',
      examCode: 'pcr',
      result: '18 mg/L',
      referenceRange: '< 10 mg/L',
      createdAt: new Date('2026-03-10T08:00:00.000Z'),
    });
    const pcrNewSameDate = LabExam.create({
      id: 'pcr-new',
      patientId: 'pac-1',
      examDate: '2026-03-10',
      examCode: 'pcr',
      result: '15 mg/L',
      referenceRange: '< 5 mg/L',
      createdAt: new Date('2026-03-10T10:00:00.000Z'),
    });
    const pcrLaterWithoutRef = LabExam.create({
      id: 'pcr-later',
      patientId: 'pac-1',
      examDate: '2026-04-01',
      examCode: 'pcr',
      result: '4 mg/L',
      referenceRange: null,
      createdAt: new Date('2026-04-01T09:00:00.000Z'),
    });
    const hemograma = LabExam.create({
      id: 'hemo-1',
      patientId: 'pac-1',
      examDate: '2026-02-01',
      examCode: 'hemograma',
      result: 'Hb 12,5 g/dL',
      referenceRange: null,
      createdAt: new Date('2026-02-01T09:00:00.000Z'),
    });
    const outroZ = LabExam.create({
      id: 'outro-z',
      patientId: 'pac-1',
      examDate: '2026-03-10',
      examCode: 'outro',
      customName: 'Zinco eritrocitário',
      result: '90 µg/dL',
      referenceRange: '70 a 120 µg/dL',
      createdAt: new Date('2026-03-10T09:00:00.000Z'),
    });
    const outroA1 = LabExam.create({
      id: 'outro-a1',
      patientId: 'pac-1',
      examDate: '2026-02-01',
      examCode: 'outro',
      customName: 'Ácido úrico',
      result: '5,1 mg/dL',
      referenceRange: '3,5 a 7,2 mg/dL',
      createdAt: new Date('2026-02-01T08:00:00.000Z'),
    });
    const outroA2 = LabExam.create({
      id: 'outro-a2',
      patientId: 'pac-1',
      examDate: '2026-04-01',
      examCode: 'outro',
      customName: 'Ácido úrico',
      result: '5,8 mg/dL',
      referenceRange: '3,4 a 7,0 mg/dL',
      createdAt: new Date('2026-04-01T08:00:00.000Z'),
    });

    const matrix = buildLabExamMatrix([
      outroZ,
      pcrNewSameDate,
      pcrOld,
      hemograma,
      outroA2,
      pcrLaterWithoutRef,
      outroA1,
    ]);

    expect(matrix.dates).toEqual(['2026-02-01', '2026-03-10', '2026-04-01']);
    expect(matrix.rows.map((row) => row.examCode)).toEqual([
      'hemograma',
      'pcr',
      'outro',
      'outro',
    ]);
    expect(matrix.rows.map((row) => row.customName)).toEqual([
      null,
      null,
      'Ácido úrico',
      'Zinco eritrocitário',
    ]);

    const hemoRow = matrix.rows[0];
    expect(hemoRow.key).toBe('hemograma');
    expect(hemoRow.referenceRange).toBeNull();
    expect(hemoRow.valuesByDate['2026-02-01']?.id).toBe('hemo-1');

    const pcrRow = matrix.rows[1];
    expect(pcrRow.key).toBe('pcr');
    expect(pcrRow.valuesByDate['2026-03-10']?.id).toBe('pcr-new');
    expect(pcrRow.valuesByDate['2026-04-01']?.id).toBe('pcr-later');
    expect(pcrRow.referenceRange).toBe('< 5 mg/L');

    const acidoUricoRow = matrix.rows[2];
    expect(acidoUricoRow.referenceRange).toBe('3,4 a 7,0 mg/dL');
    expect(acidoUricoRow.valuesByDate['2026-02-01']?.id).toBe('outro-a1');
    expect(acidoUricoRow.valuesByDate['2026-04-01']?.id).toBe('outro-a2');
  });
});
