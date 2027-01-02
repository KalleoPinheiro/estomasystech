'use client';

import {
  Alert,
  AlertDescription,
  Button,
  Card,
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
import { useState } from 'react';
import { ConfirmAction } from '@/components/confirm-action';
import {
  EmptyState,
  ErrorAlert,
  LoadingIndicator,
} from '@/components/feedback';
import { SafeForm } from '@/components/safe-form';
import {
  type ClosureActor,
  canManageClosure,
} from '@/domain/scheduling/closure-permission';
import { formatDateKey } from '@/domain/scheduling/schedule-availability';
import { apiFetch } from '@/lib/client';
import { closuresUrl, closuresWindow } from '@/lib/closures-window';
import type {
  AffectedAppointmentDto,
  ProfessionalOptionDto,
  ScheduleClosureDto,
} from '@/lib/dto';
import { formatDateTime } from '@/lib/format';
import { useStaffIdentity } from '@/lib/staff-access';
import { useApiQuery } from '@/lib/use-api-query';

interface ClosureDraft {
  professionalId: string;
  startsOn: string;
  endsOn: string;
  reason: string;
}

const EMPTY_DRAFT: ClosureDraft = {
  professionalId: '',
  startsOn: '',
  endsOn: '',
  reason: '',
};

/**
 * Ator da sessão para a regra de bloqueios (#215). Sem provider ou sem conta
 * conhecida não restringe — a API continua sendo a barreira (ADR-003).
 */
/** Sem identidade carregada a UI não restringe; a API é a barreira (ADR-003). */
function canManage(
  actor: ClosureActor | null,
  closureProfessionalId: string | null,
): boolean {
  return actor === null || canManageClosure(actor, closureProfessionalId);
}

function useClosureActor(): ClosureActor | null {
  const account = useStaffIdentity()?.identity?.account;
  return account
    ? { role: account.role, professionalId: account.professionalId }
    : null;
}

/**
 * Feriados e recessos da clínica e ausências (férias, congresso) de um
 * profissional: a agenda e o portal deixam de oferecer esses dias. Admin e
 * Atendente cadastram qualquer um; o Profissional, só a própria ausência
 * (#215, AGE-RN-13).
 */
export function ClosuresSection() {
  const actor = useClosureActor();
  const solo = Boolean(useStaffIdentity()?.identity?.solo);
  // Sem a identidade, o formulário ofereceria "Clínica toda" e colegas ao
  // Profissional por um instante — espera em vez de piscar.
  const identityLoading = useStaffIdentity()?.loading ?? false;
  // Janela fixada na montagem (o relógio não pode ser lido em render).
  const [range] = useState(() => closuresWindow(new Date()));
  const { data, error, refresh } = useApiQuery<ScheduleClosureDto[]>(
    closuresUrl(range),
  );
  // Lista reduzida (#188): toda a equipe lê, sem comissão.
  const { data: professionals } = useApiQuery<ProfessionalOptionDto[]>(
    '/api/options/professionals',
  );
  const [affected, setAffected] = useState<AffectedAppointmentDto[]>([]);

  const professionalName = (id: string | null) =>
    id === null
      ? 'Clínica toda'
      : (professionals?.find((p) => p.id === id)?.fullName ?? 'Profissional');

  return (
    <Card as="section" className="p-5">
      <h2 className="mb-1 font-semibold text-lg">Feriados e ausências</h2>
      <p className="mb-4 text-ink-3 text-sm">
        {solo
          ? 'Dias em que você não atende: feriados, recesso, férias ou congresso.'
          : 'Dias sem atendimento da clínica toda (feriados, recesso) ou de um profissional (férias, congresso).'}{' '}
        Nenhum agendamento cai nesses dias.
      </p>

      {identityLoading ? (
        <LoadingIndicator />
      ) : (
        <ClosureForm
          professionals={professionals ?? []}
          actor={actor}
          onCreated={(created) => {
            setAffected(created);
            refresh();
          }}
        />
      )}

      {affected.length > 0 && (
        <Alert variant="warning" className="mt-4">
          <AlertDescription>
            <strong>
              Já havia {affected.length}{' '}
              {affected.length === 1
                ? 'consulta marcada'
                : 'consultas marcadas'}{' '}
              nesse período — remarque ou cancele pela agenda:
            </strong>
            <ul className="mt-1 list-inside list-disc">
              {affected.map((appointment) => (
                <li key={appointment.id}>
                  {formatDateTime(appointment.startsAt)} —{' '}
                  {appointment.procedure}
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      <div className="mt-4">
        {error && <ErrorAlert message={error} />}
        {!error && !data && <LoadingIndicator />}
        {data && data.length === 0 && (
          <EmptyState message="Nenhum feriado ou ausência cadastrado." />
        )}
        {data && data.length > 0 && (
          <ClosuresTable
            closures={data}
            professionalName={professionalName}
            canRemove={(closure) => canManage(actor, closure.professionalId)}
            onDeleted={refresh}
          />
        )}
      </div>
    </Card>
  );
}

function ClosureForm({
  professionals,
  actor,
  onCreated,
}: {
  professionals: ProfessionalOptionDto[];
  actor: ClosureActor | null;
  onCreated: (affected: AffectedAppointmentDto[]) => void;
}) {
  const { toast } = useToast();
  // Profissional: o "Quem" é sempre ele — sem "Clínica toda" nem colegas.
  // Lido do ator a cada render: a identidade pode chegar depois da montagem.
  const ownProfessionalId =
    actor !== null && !canManage(actor, null)
      ? (actor.professionalId ?? '')
      : null;
  const choices = professionals.filter(
    (p) => p.active && canManage(actor, p.id),
  );
  const [draft, setDraft] = useState<ClosureDraft>(EMPTY_DRAFT);
  const professionalId = ownProfessionalId ?? draft.professionalId;
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const result = await apiFetch<{
        affectedAppointments: AffectedAppointmentDto[];
      }>('/api/settings/schedule/closures', {
        method: 'POST',
        body: JSON.stringify({
          professionalId: professionalId || null,
          startsOn: draft.startsOn,
          endsOn: draft.endsOn || null,
          reason: draft.reason,
        }),
      });
      toast({ description: 'Bloqueio cadastrado', variant: 'success' });
      setDraft(EMPTY_DRAFT);
      onCreated(result.affectedAppointments);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao cadastrar bloqueio',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeForm onSubmit={handleSubmit} className="flex flex-col gap-3">
      {error && <ErrorAlert message={error} />}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="font-medium text-sm">
          Quem
          <NativeSelect
            value={professionalId}
            onChange={(e) =>
              setDraft({ ...draft, professionalId: e.target.value })
            }
            className="mt-1"
          >
            {ownProfessionalId === null && (
              <option value="">Clínica toda</option>
            )}
            {choices.map((p) => (
              <option key={p.id} value={p.id}>
                {p.fullName}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="font-medium text-sm">
          De *
          <Input
            type="date"
            required
            value={draft.startsOn}
            onChange={(e) => setDraft({ ...draft, startsOn: e.target.value })}
            className="mt-1"
          />
        </label>
        <label className="font-medium text-sm">
          Até
          <Input
            type="date"
            min={draft.startsOn || undefined}
            value={draft.endsOn}
            onChange={(e) => setDraft({ ...draft, endsOn: e.target.value })}
            className="mt-1"
          />
        </label>
        <label className="font-medium text-sm">
          Motivo *
          <Input
            required
            maxLength={200}
            placeholder="Ex.: Natal, férias"
            value={draft.reason}
            onChange={(e) => setDraft({ ...draft, reason: e.target.value })}
            className="mt-1"
          />
        </label>
      </div>
      <Button
        type="submit"
        variant="accent"
        disabled={saving}
        className="self-start"
      >
        {saving ? 'Salvando…' : 'Adicionar bloqueio'}
      </Button>
    </SafeForm>
  );
}

function ClosuresTable({
  closures,
  professionalName,
  canRemove,
  onDeleted,
}: {
  closures: ScheduleClosureDto[];
  professionalName: (id: string | null) => string;
  canRemove: (closure: ScheduleClosureDto) => boolean;
  onDeleted: () => void;
}) {
  const { toast } = useToast();

  const remove = async (closure: ScheduleClosureDto) => {
    try {
      await apiFetch(`/api/settings/schedule/closures/${closure.id}`, {
        method: 'DELETE',
      });
      toast({ description: 'Bloqueio removido', variant: 'success' });
      onDeleted();
    } catch (err) {
      toast({
        description:
          err instanceof Error ? err.message : 'Erro ao remover bloqueio',
        variant: 'danger',
      });
    }
  };

  return (
    <div className="overflow-x-auto">
      <Table stack className="w-full text-left text-sm">
        <TableHeader>
          <TableRow>
            <TableHead className="py-2 pr-3">Período</TableHead>
            <TableHead className="py-2 pr-3">Quem</TableHead>
            <TableHead className="py-2 pr-3">Motivo</TableHead>
            <TableHead className="py-2 text-right">Ações</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {closures.map((closure) => (
            <TableRow key={closure.id}>
              <TableCell label="Período" className="py-2 pr-3">
                {closure.startsOn === closure.endsOn
                  ? formatDateKey(closure.startsOn)
                  : `${formatDateKey(closure.startsOn)} a ${formatDateKey(closure.endsOn)}`}
              </TableCell>
              <TableCell label="Quem" className="py-2 pr-3">
                {professionalName(closure.professionalId)}
              </TableCell>
              <TableCell label="Motivo" className="py-2 pr-3">
                {closure.reason}
              </TableCell>
              <TableCell label="Ações" className="py-2 text-right">
                {canRemove(closure) && (
                  <ConfirmAction
                    trigger={
                      <Button type="button" size="sm" variant="ghost">
                        Remover
                      </Button>
                    }
                    title="Remover bloqueio"
                    description={`Remover "${closure.reason}"? Os dias voltam a aceitar agendamentos.`}
                    confirmLabel="Remover"
                    variant="danger"
                    onConfirm={() => remove(closure)}
                  />
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
