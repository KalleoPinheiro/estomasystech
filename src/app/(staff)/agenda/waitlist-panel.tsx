'use client';

import {
  Button,
  Card,
  Input,
  NativeSelect,
  Textarea,
} from '@still-void/ui/react';
import { useToast } from '@still-void/ui/react/client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ConfirmAction } from '@/components/confirm-action';
import { EmptyState, ErrorAlert } from '@/components/feedback';
import { Modal } from '@/components/modal';
import { PatientPicker } from '@/components/patient-picker';
import { SafeForm } from '@/components/safe-form';
import { formatDateKey } from '@/domain/scheduling/schedule-availability';
import { apiFetch } from '@/lib/client';
import type {
  ProcedureOptionDto,
  ProfessionalOptionDto,
  WaitlistEntryDto,
} from '@/lib/dto';
import { abbreviatePatientName } from '@/lib/patient-name';
import { useApiQuery } from '@/lib/use-api-query';

interface WaitlistPanelProps {
  professionals: ProfessionalOptionDto[];
  /** Fila lida no servidor junto com a página (#551); `null` quando a leitura falhou. */
  entries: WaitlistEntryDto[] | null;
  /** Mensagem da leitura que falhou. */
  error: string | null;
  onSchedule: (entry: WaitlistEntryDto) => void;
}

function WaitlistRow({
  entry,
  professionalLabel,
  onSchedule,
  onRemove,
}: {
  entry: WaitlistEntryDto;
  professionalLabel: string;
  onSchedule: (entry: WaitlistEntryDto) => void;
  onRemove: (entry: WaitlistEntryDto) => Promise<void>;
}) {
  return (
    <li className="flex flex-wrap items-center gap-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="font-medium">
          {entry.patientName
            ? abbreviatePatientName(entry.patientName)
            : 'Paciente'}
          {entry.source === 'patient' && (
            <span className="ml-2 text-ink-3 text-xs">(pelo portal)</span>
          )}
        </p>
        <p className="text-ink-3 text-xs">
          {entry.procedureName ?? 'Qualquer procedimento'} · {professionalLabel}{' '}
          · {formatDateKey(entry.fromDate)} a {formatDateKey(entry.toDate)}
        </p>
        {entry.notes && <p className="text-ink-2 text-xs">{entry.notes}</p>}
      </div>
      <Button
        type="button"
        size="sm"
        variant="accent"
        onClick={() => onSchedule(entry)}
      >
        Agendar
      </Button>
      <ConfirmAction
        trigger={
          <Button type="button" size="sm" variant="ghost">
            Remover
          </Button>
        }
        title="Remover da lista de espera"
        description={`Tirar ${entry.patientName ?? 'o paciente'} da lista de espera?`}
        confirmLabel="Remover"
        variant="danger"
        onConfirm={() => onRemove(entry)}
      />
    </li>
  );
}

/**
 * Lista de espera por ordem de chegada. Quando um horário vaga, a recepção
 * oferece a vaga a quem aceita aquele dia e marca pela agenda ("Agendar").
 */
export function WaitlistPanel({
  professionals,
  entries: data,
  error,
  onSchedule,
}: WaitlistPanelProps) {
  const { toast } = useToast();
  const router = useRouter();
  const refresh = () => router.refresh();
  const [adding, setAdding] = useState(false);

  const professionalName = (id: string | null) =>
    id === null
      ? 'Qualquer profissional'
      : (professionals.find((p) => p.id === id)?.fullName ?? 'Profissional');

  const remove = async (entry: WaitlistEntryDto) => {
    try {
      await apiFetch(`/api/waitlist/${entry.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ resolution: 'removed' }),
      });
      toast({ description: 'Removido da lista de espera', variant: 'success' });
      refresh();
    } catch (err) {
      toast({
        description:
          err instanceof Error ? err.message : 'Erro ao remover da lista',
        variant: 'danger',
      });
    }
  };

  return (
    <Card as="section" className="mt-6 p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-semibold text-lg">
          Lista de espera{data && data.length > 0 ? ` (${data.length})` : ''}
        </h2>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => setAdding(true)}
        >
          + Adicionar
        </Button>
      </div>
      {error && <ErrorAlert message={error} />}
      {data && data.length === 0 && (
        <EmptyState message="Ninguém aguardando vaga." />
      )}
      {data && data.length > 0 && (
        <ol className="flex flex-col divide-y divide-border text-sm">
          {data.map((entry) => (
            <WaitlistRow
              key={entry.id}
              entry={entry}
              professionalLabel={professionalName(entry.professionalId)}
              onSchedule={onSchedule}
              onRemove={remove}
            />
          ))}
        </ol>
      )}

      {adding && (
        <Modal
          title="Adicionar à lista de espera"
          onClose={() => setAdding(false)}
        >
          <WaitlistForm
            professionals={professionals}
            onSaved={() => {
              setAdding(false);
              refresh();
            }}
          />
        </Modal>
      )}
    </Card>
  );
}

interface WaitlistDraft {
  patientId: string;
  procedureId: string;
  professionalId: string;
  fromDate: string;
  toDate: string;
  notes: string;
}

function buildWaitlistPayload(draft: WaitlistDraft) {
  return {
    patientId: draft.patientId,
    procedureId: draft.procedureId || null,
    professionalId: draft.professionalId || null,
    fromDate: draft.fromDate,
    toDate: draft.toDate,
    notes: draft.notes.trim() || null,
  };
}

async function submitWaitlistEntry(draft: WaitlistDraft): Promise<void> {
  await apiFetch('/api/waitlist', {
    method: 'POST',
    body: JSON.stringify(buildWaitlistPayload(draft)),
  });
}

function WaitlistFormFields({
  draft,
  catalog,
  professionals,
  onChange,
}: {
  draft: WaitlistDraft;
  catalog: ProcedureOptionDto[] | null | undefined;
  professionals: ProfessionalOptionDto[];
  onChange: (change: Partial<WaitlistDraft>) => void;
}) {
  return (
    <>
      <PatientPicker
        label="Paciente *"
        value={draft.patientId}
        onChange={(patientId) => onChange({ patientId })}
      />
      <label className="font-medium text-sm">
        Procedimento
        <NativeSelect
          value={draft.procedureId}
          onChange={(e) => onChange({ procedureId: e.target.value })}
          className="mt-1"
        >
          <option value="">Qualquer</option>
          {(catalog ?? [])
            .filter((p) => p.active)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
        </NativeSelect>
      </label>
      <label className="font-medium text-sm">
        Profissional
        <NativeSelect
          value={draft.professionalId}
          onChange={(e) => onChange({ professionalId: e.target.value })}
          className="mt-1"
        >
          <option value="">Qualquer</option>
          {professionals
            .filter((p) => p.active)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.fullName}
              </option>
            ))}
        </NativeSelect>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="font-medium text-sm">
          Aceita a partir de *
          <Input
            type="date"
            required
            value={draft.fromDate}
            onChange={(e) => onChange({ fromDate: e.target.value })}
            className="mt-1"
          />
        </label>
        <label className="font-medium text-sm">
          Até *
          <Input
            type="date"
            required
            min={draft.fromDate || undefined}
            value={draft.toDate}
            onChange={(e) => onChange({ toDate: e.target.value })}
            className="mt-1"
          />
        </label>
      </div>
      <label className="font-medium text-sm">
        Observação
        <Textarea
          maxLength={500}
          placeholder="Ex.: só de manhã"
          value={draft.notes}
          onChange={(e) => onChange({ notes: e.target.value })}
          className="mt-1"
        />
      </label>
    </>
  );
}

function WaitlistForm({
  professionals,
  onSaved,
}: {
  professionals: ProfessionalOptionDto[];
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const { data: catalog, error: catalogError } = useApiQuery<
    ProcedureOptionDto[]
  >('/api/options/procedures');
  const [draft, setDraft] = useState<WaitlistDraft>({
    patientId: '',
    procedureId: '',
    professionalId: '',
    fromDate: '',
    toDate: '',
    notes: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (change: Partial<WaitlistDraft>) =>
    setDraft((prev) => ({ ...prev, ...change }));

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!draft.patientId) {
      setError('Selecione o paciente');
      return;
    }
    setSaving(true);
    try {
      await submitWaitlistEntry(draft);
      toast({
        description: 'Adicionado à lista de espera',
        variant: 'success',
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao adicionar');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeForm onSubmit={handleSubmit} className="flex flex-col gap-3">
      {error && <ErrorAlert message={error} />}
      {catalogError && (
        <ErrorAlert
          message={`Não foi possível carregar o catálogo de procedimentos: ${catalogError}`}
        />
      )}
      <WaitlistFormFields
        draft={draft}
        catalog={catalog}
        professionals={professionals}
        onChange={set}
      />
      <Button type="submit" variant="accent" disabled={saving}>
        {saving ? 'Salvando…' : 'Adicionar à lista'}
      </Button>
    </SafeForm>
  );
}
