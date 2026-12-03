import { describe, expect, it } from 'vitest';
import {
  buildLabExamMatrix,
  isValidCivilDate,
  LabExam,
  MAX_LAB_EXAM_NOTES_LENGTH,
  MAX_LAB_EXAM_TEXT_LENGTH,
  parseLabExamContent,
} from '@/domain/clinical/lab-exam';

describe('Feature: bordas e mensagens exatas de LabExam (#967)', () => {
  it('rejeita prefixos/sufixos inválidos de data civil e datas sem salto de mês', () => {
    expect(isValidCivilDate('x2026-01-10')).toBe(false);
    expect(isValidCivilDate('2026-01-10x')).toBe(false);
    expect(isValidCivilDate('2026-13-01')).toBe(false);
    expect(isValidCivilDate('2026-02-29')).toBe(false);
    expect(isValidCivilDate('2024-02-29')).toBe(true);
  });

  it('remove espaços da data e aceita exatamente os limites máximos de caracteres', () => {
    const exam = LabExam.create({
      patientId: 'pac-1',
      examDate: '  2026-01-15  ',
      examCode: 'outro',
      customName: 'b'.repeat(MAX_LAB_EXAM_TEXT_LENGTH),
      result: 'a'.repeat(MAX_LAB_EXAM_TEXT_LENGTH),
      referenceRange: 'c'.repeat(MAX_LAB_EXAM_TEXT_LENGTH),
      notes: 'd'.repeat(MAX_LAB_EXAM_NOTES_LENGTH),
    });

    expect(exam.examDate).toBe('2026-01-15');
    expect(exam.customName).toHaveLength(MAX_LAB_EXAM_TEXT_LENGTH);
    expect(exam.result).toHaveLength(MAX_LAB_EXAM_TEXT_LENGTH);
    expect(exam.referenceRange).toHaveLength(MAX_LAB_EXAM_TEXT_LENGTH);
    expect(exam.notes).toHaveLength(MAX_LAB_EXAM_NOTES_LENGTH);
  });

  it('emite as mensagens exatas de validação em criação e parseLabExamContent', () => {
    expect(() =>
      LabExam.create({
        patientId: '   ',
        examDate: '2026-01-15',
        examCode: 'pcr',
        result: '3 mg/L',
      }),
    ).toThrow('Paciente é obrigatório');

    expect(() =>
      LabExam.create({
        patientId: 'pac-1',
        examDate: '2026-02-30',
        examCode: 'pcr',
        result: '3 mg/L',
      }),
    ).toThrow('Data do exame inválida');

    expect(() =>
      LabExam.create({
        patientId: 'pac-1',
        examDate: '2026-01-15',
        examCode: 'invalido',
        result: '3 mg/L',
      }),
    ).toThrow('Código do exame inválido');

    expect(() =>
      LabExam.create({
        patientId: 'pac-1',
        examDate: '2026-01-15',
        examCode: 'outro',
        customName: '   ',
        result: '3 mg/L',
      }),
    ).toThrow('Nome do exame é obrigatório para "outro"');

    expect(() =>
      LabExam.create({
        patientId: 'pac-1',
        examDate: '2026-01-15',
        examCode: 'outro',
        customName: 'x'.repeat(MAX_LAB_EXAM_TEXT_LENGTH + 1),
        result: '3 mg/L',
      }),
    ).toThrow('Nome do exame deve ter no máximo 120 caracteres');

    expect(() =>
      LabExam.create({
        patientId: 'pac-1',
        examDate: '2026-01-15',
        examCode: 'pcr',
        result: '   ',
      }),
    ).toThrow('Resultado do exame é obrigatório');

    expect(() =>
      LabExam.create({
        patientId: 'pac-1',
        examDate: '2026-01-15',
        examCode: 'pcr',
        result: 'r'.repeat(MAX_LAB_EXAM_TEXT_LENGTH + 1),
      }),
    ).toThrow('Resultado do exame deve ter no máximo 120 caracteres');

    expect(() =>
      LabExam.create({
        patientId: 'pac-1',
        examDate: '2026-01-15',
        examCode: 'pcr',
        result: '3 mg/L',
        referenceRange: 'v'.repeat(MAX_LAB_EXAM_TEXT_LENGTH + 1),
      }),
    ).toThrow('Valor de referência deve ter no máximo 120 caracteres');

    expect(() =>
      LabExam.create({
        patientId: 'pac-1',
        examDate: '2026-01-15',
        examCode: 'pcr',
        result: '3 mg/L',
        notes: 'n'.repeat(MAX_LAB_EXAM_NOTES_LENGTH + 1),
      }),
    ).toThrow('Observação deve ter no máximo 500 caracteres');

    expect(() => parseLabExamContent('nao-e-json')).toThrow(
      'Conteúdo do exame inválido',
    );
    expect(() => parseLabExamContent('null')).toThrow(
      'Conteúdo do exame inválido',
    );
    expect(() => parseLabExamContent('[]')).toThrow(
      'Conteúdo do exame inválido',
    );
    expect(() =>
      parseLabExamContent(
        JSON.stringify({
          examCode: 'pcr',
          result: '3 mg/L',
          referenceRange: 123,
        }),
      ),
    ).toThrow('Valor de referência inválido');
    expect(() =>
      parseLabExamContent(
        JSON.stringify({
          examCode: 'pcr',
          result: '3 mg/L',
          notes: 123,
        }),
      ),
    ).toThrow('Observação inválida');
  });

  it('ordena datas fora de ordem cronológica, diferencia chaves minúsculas de "outro" e ordena linhas', () => {
    const laterDate = LabExam.create({
      id: 'ex-later',
      patientId: 'pac-1',
      examDate: '2026-03-10',
      examCode: 'outro',
      customName: 'Zinco livre',
      result: '80 mcg/dL',
      createdAt: new Date('2026-03-10T10:00:00.000Z'),
    });
    const earlierDate = LabExam.create({
      id: 'ex-earlier',
      patientId: 'pac-1',
      examDate: '2026-01-05',
      examCode: 'outro',
      customName: 'Ácido fólico',
      result: '9 ng/mL',
      createdAt: new Date('2026-01-05T10:00:00.000Z'),
    });
    const standard = LabExam.create({
      id: 'ex-std',
      patientId: 'pac-1',
      examDate: '2026-02-01',
      examCode: 'pcr',
      result: '4 mg/L',
      createdAt: new Date('2026-02-01T10:00:00.000Z'),
    });

    const matrix = buildLabExamMatrix([laterDate, earlierDate, standard]);

    expect(matrix.dates).toEqual(['2026-01-05', '2026-02-01', '2026-03-10']);
    expect(matrix.rows.map((r) => r.key)).toEqual([
      'pcr',
      'outro:ácido fólico',
      'outro:zinco livre',
    ]);
  });
});
