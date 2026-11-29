'use client';

import { Button, Card } from '@still-void/ui/react';
import { useToast } from '@still-void/ui/react/client';
import { useEffect, useState } from 'react';
import {
  EmptyState,
  ErrorAlert,
  LoadingIndicator,
} from '@/components/feedback';
import { SafeForm } from '@/components/safe-form';
import {
  DRESSING_ITEM_ROLE_LABELS,
  type DressingContent,
} from '@/domain/clinical/dressing-record';
import { unwrapAction } from '@/lib/action-result';
import {
  type DressingForm,
  emptyDressingForm,
  isDressingFormDirty,
  toDressingBody,
} from '@/lib/dressing-form';
import type {
  ConditionDto,
  DressingRecordDto,
  PatientDressingsDto,
} from '@/lib/dto';
import { formatCivilDate, formatDateTime } from '@/lib/format';
import { addDressingRecord } from './actions/curativo';
import { DressingFormFields } from './dressing-form';

interface DressingsSectionProps {
  patientId: string;
  data: PatientDressingsDto | null;
  conditions: ConditionDto[];
  error: string | null;
  isLoading: boolean;
  onSaved: () => void;
  onRetry: () => void;
  /** Curativo digitado e não salvo: trocar de aba pede confirmação. */
  onDirtyChange: (dirty: boolean) => void;
}

/**
 * Curativo em etapas na ficha (#963, T4b). Registrar grava o curativo da
 * consulta e baixa os insumos do estoque (PRO-RN-45, EST-RN-08); falta de
 * saldo vira aviso e não impede o registro. O registro não se edita: corrigir
 * é registrar outro (D4).
 */
export function DressingsSection({
  patientId,
  data,
  conditions,
  error,
  isLoading,
  onSaved,
  onRetry,
  onDirtyChange,
}: DressingsSectionProps) {
  const { toast } = useToast();
  const latestAppointment = data?.appointments[0]?.id ?? '';
  const [form, setForm] = useState<DressingForm>(() =>
    emptyDressingForm(latestAppointment),
  );
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const dirty = isDressingFormDirty(form);
  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const saved = await unwrapAction(
        addDressingRecord({ patientId, body: toDressingBody(form) }),
      );
      toast({ description: 'Curativo registrado', variant: 'success' });
      for (const warning of saved.stockWarnings) {
        toast({ description: warning, variant: 'warning' });
      }
      setForm(emptyDressingForm(latestAppointment));
      setShowForm(false);
      onSaved();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Erro ao registrar o curativo',
      );
    } finally {
      setSaving(false);
    }
  };

  if (isLoading) return <LoadingIndicator />;
  if (error || !data) {
    return (
      <ErrorAlert
        message={error ?? 'Erro ao carregar os curativos'}
        onRetry={onRetry}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-ink-3 text-sm">
          O curativo não se edita depois de registrado. Os insumos saem do
          estoque.
        </p>
        <Button
          type="button"
          variant="accent"
          onClick={() => setShowForm((open) => !open)}
        >
          {showForm ? 'Fechar' : '+ Novo curativo'}
        </Button>
      </div>

      {showForm && (
        <DressingFormPanel
          form={form}
          setForm={setForm}
          data={data}
          conditions={conditions}
          saving={saving}
          formError={formError}
          onSubmit={handleSubmit}
        />
      )}

      <DressingList records={data.records} conditions={conditions} />
    </div>
  );
}

function DressingFormPanel({
  form,
  setForm,
  data,
  conditions,
  saving,
  formError,
  onSubmit,
}: {
  form: DressingForm;
  setForm: (change: (form: DressingForm) => DressingForm) => void;
  data: PatientDressingsDto;
  conditions: ConditionDto[];
  saving: boolean;
  formError: string | null;
  onSubmit: (event: React.FormEvent) => void;
}) {
  if (data.appointments.length === 0) {
    return (
      <EmptyState message="O curativo é registrado numa consulta de hoje ou já realizada. Agende ou realize uma consulta com o paciente antes." />
    );
  }
  return (
    <SafeForm
      onSubmit={onSubmit}
      aria-label="Novo curativo"
      className="flex flex-col gap-3 rounded-lg border border-accent bg-accent-soft/40 p-4"
    >
      {formError && <ErrorAlert message={formError} />}
      <DressingFormFields
        form={form}
        update={setForm}
        appointments={data.appointments}
        conditions={conditions}
        supplies={data.supplies}
      />
      <Button
        type="submit"
        disabled={saving}
        variant="accent"
        className="self-start"
      >
        {saving ? 'Registrando…' : 'Registrar curativo'}
      </Button>
    </SafeForm>
  );
}

function DressingList({
  records,
  conditions,
}: {
  records: DressingRecordDto[];
  conditions: ConditionDto[];
}) {
  if (records.length === 0) {
    return <EmptyState message="Nenhum curativo registrado." />;
  }
  const conditionTitle = (id: string | null) =>
    conditions.find((condition) => condition.id === id)?.title ?? null;
  return (
    <ul className="flex flex-col gap-3">
      {records.map((record) => (
        <Card as="li" key={record.id} className="p-4">
          <p className="mb-2 font-medium text-ink-3 text-xs">
            {formatDateTime(record.createdAt)}
            {conditionTitle(record.conditionId) && (
              <span> · {conditionTitle(record.conditionId)}</span>
            )}
          </p>
          <DressingSummary content={record.content} />
          {record.items.length > 0 && (
            <p className="mt-2 text-ink-2 text-sm">
              {record.items.length}{' '}
              {record.items.length === 1 ? 'insumo' : 'insumos'}:{' '}
              {[...new Set(record.items.map((i) => i.role))]
                .map((role) => DRESSING_ITEM_ROLE_LABELS[role])
                .join(', ')}
            </p>
          )}
        </Card>
      ))}
    </ul>
  );
}

function DressingSummary({ content }: { content: DressingContent | null }) {
  if (!content) {
    return (
      <p className="text-ink-3 text-sm italic">
        Conteúdo removido na anonimização.
      </p>
    );
  }
  return (
    <dl className="grid gap-1 text-sm sm:grid-cols-2">
      <div>
        <dt className="font-semibold text-accent-ink">Cobertura primária</dt>
        <dd className="whitespace-pre-wrap">{content.primaryCover}</dd>
      </div>
      <div>
        <dt className="font-semibold text-accent-ink">Próxima troca</dt>
        <dd>{formatCivilDate(content.nextChangeOn)}</dd>
      </div>
    </dl>
  );
}
