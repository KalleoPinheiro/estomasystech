'use client';

import {
  Button,
  Input,
  NativeSelect,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@still-void/ui/react';
import { useToast } from '@still-void/ui/react/client';
import { useEffect, useState } from 'react';
import { EmptyState, ErrorAlert } from '@/components/feedback';
import { SafeForm } from '@/components/safe-form';
import { TABLE_VISIBLE_WIDTH_CONTAINER } from '@/components/table-visible-width';
import {
  buildLabExamMatrix,
  LAB_EXAM_CODES,
  LabExam,
  type LabExamCode,
  MAX_LAB_EXAM_NOTES_LENGTH,
  MAX_LAB_EXAM_TEXT_LENGTH,
} from '@/domain/clinical/lab-exam';
import { zonedDateKey } from '@/domain/shared/time-zone';
import { unwrapAction } from '@/lib/action-result';
import type { LabExamDto } from '@/lib/dto';
import { formatCivilDate } from '@/lib/format';
import { LAB_EXAM_CATALOG, labExamLabel } from '@/lib/lab-exam-catalog';
import { addLabExam, deleteLabExam } from './actions/exames';

export interface LabExamsSectionProps {
  patientId: string;
  exams: LabExamDto[];
  error?: string | null;
  onChanged: () => void;
  onRetry?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}

const todayDateKey = (): string => zonedDateKey(new Date());

const optionalText = (value: string): string | null => value.trim() || null;

function buildLabExamBody(fields: {
  examDate: string;
  examCode: LabExamCode;
  customName: string;
  result: string;
  referenceRange: string;
  notes: string;
}) {
  return {
    examDate: fields.examDate,
    examCode: fields.examCode,
    customName:
      fields.examCode === 'outro' ? optionalText(fields.customName) : null,
    result: fields.result.trim(),
    referenceRange: optionalText(fields.referenceRange),
    notes: optionalText(fields.notes),
  };
}

function LabExamForm({
  patientId,
  onSaved,
  onDirtyChange,
}: {
  patientId: string;
  onSaved: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const { toast } = useToast();
  const [examCode, setExamCode] = useState<LabExamCode>(LAB_EXAM_CODES[0]);
  const [customName, setCustomName] = useState('');
  const [examDate, setExamDate] = useState(todayDateKey);
  const [result, setResult] = useState('');
  const [referenceRange, setReferenceRange] = useState(
    () => LAB_EXAM_CATALOG[LAB_EXAM_CODES[0]].defaultReference,
  );
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const isDirty =
    result.trim() !== '' || customName.trim() !== '' || notes.trim() !== '';
  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const handleExamCodeChange = (nextCode: LabExamCode) => {
    const prevDefault = LAB_EXAM_CATALOG[examCode].defaultReference;
    const shouldAutofill =
      referenceRange.trim() === '' || referenceRange === prevDefault;
    setExamCode(nextCode);
    if (shouldAutofill) {
      setReferenceRange(LAB_EXAM_CATALOG[nextCode].defaultReference);
    }
    if (nextCode !== 'outro') {
      setCustomName('');
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const body = buildLabExamBody({
        examDate,
        examCode,
        customName,
        result,
        referenceRange,
        notes,
      });
      await unwrapAction(addLabExam({ patientId, body }));
      toast({ description: 'Exame registrado', variant: 'success' });
      setResult('');
      setCustomName('');
      setNotes('');
      onSaved();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Erro ao registrar exame',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeForm
      onSubmit={handleSubmit}
      className="mb-4 rounded-lg border border-border p-4"
    >
      {formError && <ErrorAlert message={formError} />}
      <fieldset disabled={saving} className="grid gap-3 md:grid-cols-2">
        <label className="block font-medium text-sm">
          Exame
          <NativeSelect
            value={examCode}
            onChange={(e) =>
              handleExamCodeChange(e.target.value as LabExamCode)
            }
            className="mt-1"
          >
            {LAB_EXAM_CODES.map((code) => (
              <option key={code} value={code}>
                {LAB_EXAM_CATALOG[code].label}
              </option>
            ))}
          </NativeSelect>
        </label>
        {examCode === 'outro' && (
          <label className="block font-medium text-sm">
            Nome do exame
            <Input
              required
              maxLength={MAX_LAB_EXAM_TEXT_LENGTH}
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              className="mt-1"
            />
          </label>
        )}
        <label className="block font-medium text-sm">
          Data do exame
          <Input
            required
            type="date"
            value={examDate}
            onChange={(e) => setExamDate(e.target.value)}
            className="mt-1"
          />
        </label>
        <label className="block font-medium text-sm">
          Resultado
          <Input
            required
            maxLength={MAX_LAB_EXAM_TEXT_LENGTH}
            placeholder="Ex.: 6,8%"
            value={result}
            onChange={(e) => setResult(e.target.value)}
            className="mt-1"
          />
        </label>
        <label className="block font-medium text-sm">
          Valor de referência (opcional)
          <Input
            maxLength={MAX_LAB_EXAM_TEXT_LENGTH}
            value={referenceRange}
            onChange={(e) => setReferenceRange(e.target.value)}
            className="mt-1"
          />
        </label>
        <label className="block font-medium text-sm">
          Observação (opcional)
          <Input
            maxLength={MAX_LAB_EXAM_NOTES_LENGTH}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="mt-1"
          />
        </label>
      </fieldset>
      <div className="mt-3">
        <Button type="submit" disabled={saving} variant="accent">
          {saving ? 'Salvando…' : 'Registrar exame'}
        </Button>
      </div>
    </SafeForm>
  );
}

function LabExamMatrixCell({
  date,
  exam,
}: {
  date: string;
  exam: LabExam | undefined;
}) {
  return (
    <TableCell label={formatCivilDate(date)} className="py-1.5 pr-3">
      {exam ? (
        <>
          <span>{exam.result}</span>
          {exam.notes && <span className="block text-ink-3">{exam.notes}</span>}
        </>
      ) : (
        '—'
      )}
    </TableCell>
  );
}

function LabExamMatrixTable({ exams }: { exams: LabExamDto[] }) {
  const reconstructed = exams.map((dto) =>
    LabExam.restore({ ...dto, createdAt: new Date(dto.createdAt) }),
  );
  const matrix = buildLabExamMatrix(reconstructed);

  return (
    <Table
      stack
      containerClassName={TABLE_VISIBLE_WIDTH_CONTAINER}
      className="text-left text-xs"
    >
      <TableHeader>
        <TableRow>
          <TableHead className="py-1 pr-3">Exame</TableHead>
          <TableHead className="py-1 pr-3">Referência</TableHead>
          {matrix.dates.map((date) => (
            <TableHead key={date} className="py-1 pr-3">
              {formatCivilDate(date)}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {matrix.rows.map((row) => (
          <TableRow key={row.key}>
            <TableCell label="Exame" className="py-1.5 pr-3 font-medium">
              {labExamLabel(row.examCode, row.customName)}
            </TableCell>
            <TableCell label="Referência" className="py-1.5 pr-3 text-ink-3">
              {row.referenceRange ?? '—'}
            </TableCell>
            {matrix.dates.map((date) => (
              <LabExamMatrixCell
                key={date}
                date={date}
                exam={row.valuesByDate[date]}
              />
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function LabExamEntriesList({
  exams,
  deletingId,
  onDelete,
}: {
  exams: LabExamDto[];
  deletingId: string | null;
  onDelete: (examId: string) => void;
}) {
  const sorted = [...exams].sort(
    (a, b) =>
      b.examDate.localeCompare(a.examDate) ||
      b.createdAt.localeCompare(a.createdAt),
  );

  return (
    <div className="mt-4">
      <h3 className="mb-2 font-medium text-ink-2 text-sm">Lançamentos</h3>
      <ul className="flex flex-col gap-2">
        {sorted.map((exam) => (
          <li
            key={exam.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm"
          >
            <div className="min-w-0 flex-1">
              <span className="font-medium">
                {labExamLabel(exam.examCode, exam.customName)}
              </span>
              <span className="text-ink-3">
                {' '}
                · {formatCivilDate(exam.examDate)}
              </span>
              <span> · {exam.result}</span>
              {exam.notes && (
                <span className="text-ink-3"> · {exam.notes}</span>
              )}
            </div>
            <Button
              type="button"
              variant="ghost"
              disabled={deletingId === exam.id}
              onClick={() => onDelete(exam.id)}
            >
              Remover
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Exames laboratoriais seriados na aba Anamnese (#967). */
export function LabExamsSection({
  patientId,
  exams,
  error = null,
  onChanged,
  onRetry,
  onDirtyChange,
}: LabExamsSectionProps) {
  const { toast } = useToast();
  const [actionError, setActionError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleDelete = async (examId: string) => {
    setDeletingId(examId);
    setActionError(null);
    try {
      await unwrapAction(deleteLabExam({ patientId, examId }));
      toast({ description: 'Exame removido', variant: 'success' });
      onChanged();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Erro ao remover exame',
      );
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section
      className="mt-6 border-border border-t pt-5"
      aria-labelledby="exames-lab-titulo"
    >
      <h2 id="exames-lab-titulo" className="mb-3 font-semibold text-lg">
        Exames laboratoriais em série
      </h2>
      {error ? (
        <ErrorAlert message={error} onRetry={onRetry} />
      ) : (
        <>
          {actionError && <ErrorAlert message={actionError} />}
          <LabExamForm
            patientId={patientId}
            onSaved={onChanged}
            onDirtyChange={onDirtyChange}
          />
          {exams.length === 0 ? (
            <EmptyState message="Nenhum exame laboratorial registrado." />
          ) : (
            <>
              <LabExamMatrixTable exams={exams} />
              <LabExamEntriesList
                exams={exams}
                deletingId={deletingId}
                onDelete={handleDelete}
              />
            </>
          )}
        </>
      )}
    </section>
  );
}
