import { ValidationError } from '../shared/errors';

export const LAB_EXAM_CODES = [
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
] as const;

export type LabExamCode = (typeof LAB_EXAM_CODES)[number];

export const MAX_LAB_EXAM_TEXT_LENGTH = 120;
export const MAX_LAB_EXAM_NOTES_LENGTH = 500;

const CIVIL_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Valida data civil no formato `AAAA-MM-DD` sem rollover de calendário. */
export function isValidCivilDate(value: string): boolean {
  if (!CIVIL_DATE_RE.test(value)) {
    return false;
  }
  const [y, m, day] = value.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1, day));
  return (
    d.getUTCFullYear() === y &&
    d.getUTCMonth() + 1 === m &&
    d.getUTCDate() === day
  );
}

export interface LabExamProps {
  id?: string;
  patientId: string;
  examDate: string;
  examCode: string;
  customName?: string | null;
  result: string;
  referenceRange?: string | null;
  notes?: string | null;
  createdAt?: Date;
}

export interface LabExamState {
  id: string;
  patientId: string;
  examDate: string;
  examCode: LabExamCode;
  customName: string | null;
  result: string;
  referenceRange: string | null;
  notes: string | null;
  createdAt: Date;
}

export interface LabExamContent {
  examCode: LabExamCode;
  customName: string | null;
  result: string;
  referenceRange: string | null;
  notes: string | null;
}

function isLabExamCode(value: unknown): value is LabExamCode {
  return (LAB_EXAM_CODES as readonly unknown[]).includes(value);
}

function normalizeRequiredText(
  value: unknown,
  maxLength: number,
  requiredMsg: string,
  tooLongMsg: string,
): string {
  if (typeof value !== 'string') {
    throw new ValidationError(requiredMsg);
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new ValidationError(requiredMsg);
  }
  if (trimmed.length > maxLength) {
    throw new ValidationError(tooLongMsg);
  }
  return trimmed;
}

function normalizeOptionalText(
  value: unknown,
  maxLength: number,
  invalidTypeMsg: string,
  tooLongMsg: string,
): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    throw new ValidationError(invalidTypeMsg);
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (trimmed.length > maxLength) {
    throw new ValidationError(tooLongMsg);
  }
  return trimmed;
}

function normalizeLabExamContent(raw: {
  examCode: unknown;
  customName?: unknown;
  result: unknown;
  referenceRange?: unknown;
  notes?: unknown;
}): LabExamContent {
  if (!isLabExamCode(raw.examCode)) {
    throw new ValidationError('Código do exame inválido');
  }
  const examCode = raw.examCode;
  const customName =
    examCode === 'outro'
      ? normalizeRequiredText(
          raw.customName,
          MAX_LAB_EXAM_TEXT_LENGTH,
          'Nome do exame é obrigatório para "outro"',
          `Nome do exame deve ter no máximo ${MAX_LAB_EXAM_TEXT_LENGTH} caracteres`,
        )
      : null;
  const result = normalizeRequiredText(
    raw.result,
    MAX_LAB_EXAM_TEXT_LENGTH,
    'Resultado do exame é obrigatório',
    `Resultado do exame deve ter no máximo ${MAX_LAB_EXAM_TEXT_LENGTH} caracteres`,
  );
  const referenceRange = normalizeOptionalText(
    raw.referenceRange,
    MAX_LAB_EXAM_TEXT_LENGTH,
    'Valor de referência inválido',
    `Valor de referência deve ter no máximo ${MAX_LAB_EXAM_TEXT_LENGTH} caracteres`,
  );
  const notes = normalizeOptionalText(
    raw.notes,
    MAX_LAB_EXAM_NOTES_LENGTH,
    'Observação inválida',
    `Observação deve ter no máximo ${MAX_LAB_EXAM_NOTES_LENGTH} caracteres`,
  );
  return { examCode, customName, result, referenceRange, notes };
}

/** Exame laboratorial seriado vinculado ao paciente (#967). */
export class LabExam {
  private constructor(private readonly state: LabExamState) {}

  static create(props: LabExamProps): LabExam {
    const patientId = props.patientId.trim();
    if (patientId.length === 0) {
      throw new ValidationError('Paciente é obrigatório');
    }
    const examDate = props.examDate.trim();
    if (!isValidCivilDate(examDate)) {
      throw new ValidationError('Data do exame inválida');
    }
    const content = normalizeLabExamContent(props);
    return new LabExam({
      id: props.id ?? crypto.randomUUID(),
      patientId,
      examDate,
      ...content,
      createdAt: props.createdAt ?? new Date(),
    });
  }

  static restore(state: LabExamState): LabExam {
    return new LabExam({ ...state });
  }

  get id(): string {
    return this.state.id;
  }

  get patientId(): string {
    return this.state.patientId;
  }

  get examDate(): string {
    return this.state.examDate;
  }

  get examCode(): LabExamCode {
    return this.state.examCode;
  }

  get customName(): string | null {
    return this.state.customName;
  }

  get result(): string {
    return this.state.result;
  }

  get referenceRange(): string | null {
    return this.state.referenceRange;
  }

  get notes(): string | null {
    return this.state.notes;
  }

  get createdAt(): Date {
    return this.state.createdAt;
  }
}

export function serializeLabExamContent(exam: LabExam): string {
  const content: LabExamContent = {
    examCode: exam.examCode,
    customName: exam.customName,
    result: exam.result,
    referenceRange: exam.referenceRange,
    notes: exam.notes,
  };
  return JSON.stringify(content);
}

export function parseLabExamContent(raw: string): LabExamContent {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ValidationError('Conteúdo do exame inválido');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new ValidationError('Conteúdo do exame inválido');
  }
  const record = parsed as Record<string, unknown>;
  return normalizeLabExamContent({
    examCode: record.examCode,
    customName: record.customName,
    result: record.result,
    referenceRange: record.referenceRange,
    notes: record.notes,
  });
}

export interface LabExamMatrixRow {
  key: string;
  examCode: LabExamCode;
  customName: string | null;
  referenceRange: string | null;
  valuesByDate: Record<string, LabExam>;
}

export interface LabExamMatrix {
  dates: string[];
  rows: LabExamMatrixRow[];
}

function examRowKey(exam: LabExam): string {
  return exam.examCode === 'outro'
    ? `outro:${String(exam.customName).toLocaleLowerCase('pt-BR')}`
    : exam.examCode;
}

function compareMatrixRows(a: LabExamMatrixRow, b: LabExamMatrixRow): number {
  const orderA = LAB_EXAM_CODES.indexOf(a.examCode);
  const orderB = LAB_EXAM_CODES.indexOf(b.examCode);
  if (orderA !== orderB) {
    return orderA - orderB;
  }
  return String(a.customName).localeCompare(String(b.customName), 'pt-BR');
}

function pickRowReferenceRange(
  valuesByDate: Record<string, LabExam>,
): string | null {
  const exams = Object.values(valuesByDate).sort((a, b) =>
    b.examDate.localeCompare(a.examDate),
  );
  for (const exam of exams) {
    if (exam.referenceRange !== null) {
      return exam.referenceRange;
    }
  }
  return null;
}

/** Agrupa exames em matriz cronológica (linhas pelo catálogo e "outro" em ordem alfabética). */
export function buildLabExamMatrix(exams: readonly LabExam[]): LabExamMatrix {
  const dateSet = new Set<string>();
  const rowMap = new Map<string, LabExamMatrixRow>();
  const chronological = [...exams].sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
  );

  for (const exam of chronological) {
    dateSet.add(exam.examDate);
    const key = examRowKey(exam);
    let row = rowMap.get(key);
    if (!row) {
      row = {
        key,
        examCode: exam.examCode,
        customName: exam.customName,
        referenceRange: null,
        valuesByDate: {},
      };
      rowMap.set(key, row);
    }
    row.valuesByDate[exam.examDate] = exam;
  }

  const rows = Array.from(rowMap.values()).sort(compareMatrixRows);
  for (const row of rows) {
    row.referenceRange = pickRowReferenceRange(row.valuesByDate);
  }

  return {
    dates: Array.from(dateSet).sort(),
    rows,
  };
}
