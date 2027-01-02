'use client';

import {
  Button,
  Card,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@still-void/ui/react';

import { useToast } from '@still-void/ui/react/client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ConfirmAction } from '@/components/confirm-action';
import { ErrorAlert } from '@/components/feedback';
import { LoadMoreButton } from '@/components/load-more-button';
import { Modal } from '@/components/modal';
import { PageHeader } from '@/components/page-header';
import { PagedList } from '@/components/paged-list';
import { PatientPhone } from '@/components/patient-phone';
import { StatusBadge } from '@/components/status-badge';
import { apiFetch } from '@/lib/client';
import type { PartnerDto, PatientDto } from '@/lib/dto';
import { formatCivilDate } from '@/lib/format';
import { abbreviatePatientName } from '@/lib/patient-name';
import { useCursorPagedQuery } from '@/lib/use-cursor-paged-query';
import { createPatient } from './actions';
import { PAGE_SIZE } from './page-size';
import { PatientForm, type PatientFormValues } from './patient-form';
import { consumeSignatureReturn } from './signature-return';

/** URL da lista sem busca: a 1ª página que o servidor já leu corresponde a ela. */
const LIST_URL = '/api/patients';

/** Busca digitada: o termo vai no corpo, nunca na URL (PRO-RN-32). */
const SEARCH_URL = '/api/patients/search';

const MIN_SEARCH_LENGTH = 2;

const SEARCH_DEBOUNCE_MS = 300;

interface PatientsTableProps {
  patients: PatientDto[];
  isStale: boolean;
  onEdit: (patient: PatientDto) => void;
  onToggleActive: (patient: PatientDto) => void;
}

type PatientRowProps = Pick<PatientsTableProps, 'onEdit' | 'onToggleActive'> & {
  patient: PatientDto;
};

function PatientActiveAction({
  patient,
  onToggleActive,
}: Omit<PatientRowProps, 'onEdit'>) {
  if (patient.active) {
    return (
      <ConfirmAction
        trigger={
          // Ação rara e de peso menor que Prontuário e Editar: tinta apagada,
          // sem negrito e afastada das outras duas no celular.
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="ml-auto sm:ml-0"
          >
            <span className="font-normal text-ink-3">Desativar</span>
          </Button>
        }
        title="Desativar paciente?"
        description="O paciente para de aparecer nos fluxos ativos."
        confirmLabel="Confirmar"
        variant="danger"
        onConfirm={() => onToggleActive(patient)}
      />
    );
  }
  if (patient.anonymized) {
    return (
      <span className="whitespace-normal text-ink-3 text-xs">
        Anonimizado: para voltar, cadastre a pessoa novamente.
      </span>
    );
  }
  return (
    <Button
      type="button"
      onClick={() => onToggleActive(patient)}
      variant="ghost"
      size="sm"
    >
      Reativar
    </Button>
  );
}

function PatientRow({ patient, onEdit, onToggleActive }: PatientRowProps) {
  return (
    <TableRow className={patient.active ? '' : 'bg-surface-2/60'}>
      <TableCell label="Nome" className="px-4 py-3 font-medium">
        {abbreviatePatientName(patient.fullName)}
      </TableCell>
      <TableCell label="Contato" className="px-4 py-3 text-ink-2">
        {/* O e-mail quebra em qualquer ponto: inteiro, ele alarga a tabela além de 768 px (#1009). */}
        {patient.email && <div className="break-all">{patient.email}</div>}
        <div className="text-ink-3 text-xs">
          <PatientPhone
            phone={patient.phone}
            needsCorrection={patient.phoneNeedsCorrection}
          />
        </div>
      </TableCell>
      <TableCell label="Nascimento" className="px-4 py-3 text-ink-2">
        {patient.birthDate ? formatCivilDate(patient.birthDate) : '—'}
      </TableCell>
      <TableCell label="Situação" className="px-4 py-3">
        <StatusBadge
          status={patient.active ? 'confirmed' : 'cancelled'}
          label={patient.active ? 'Ativo' : 'Inativo'}
        />
      </TableCell>
      <TableCell label="Ações" className="px-4 py-3 text-right">
        {/* Um só filho: no modo empilhado (< 40rem) a célula põe cada filho numa linha da
            2ª coluna; agrupadas, as ações ficam lado a lado e alinhadas (#971). A 2ª coluna
            tem ~180 px no celular, menos que as três ações: o grupo ocupa a linha inteira
            (col-span-full) e não quebra; na tabela, nowrap dá à coluna a largura das três
            (#1009). */}
        <div
          data-testid="patient-row-actions"
          className="col-span-full flex flex-nowrap items-center justify-start gap-2 whitespace-nowrap sm:justify-end"
        >
          <Link
            href={`/pacientes/${patient.id}`}
            className="font-semibold text-accent-ink hover:underline"
          >
            Prontuário
          </Link>
          <Button
            type="button"
            onClick={() => onEdit(patient)}
            variant="ghost"
            size="sm"
          >
            Editar
          </Button>
          <PatientActiveAction
            patient={patient}
            onToggleActive={onToggleActive}
          />
        </div>
      </TableCell>
    </TableRow>
  );
}

function PatientsTable({
  patients,
  isStale,
  onEdit,
  onToggleActive,
}: PatientsTableProps) {
  return (
    <div
      className={`overflow-x-auto ${isStale ? 'pointer-events-none opacity-60' : ''}`}
      aria-busy={isStale || undefined}
    >
      <Table stack className="w-full text-left text-sm">
        <TableHeader>
          <TableRow>
            <TableHead className="px-4 py-3">Nome</TableHead>
            <TableHead className="px-4 py-3">Contato</TableHead>
            <TableHead className="px-4 py-3">Nascimento</TableHead>
            <TableHead className="px-4 py-3">Situação</TableHead>
            <TableHead className="px-4 py-3 text-right">Ações</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {patients.map((patient) => (
            <PatientRow
              key={patient.id}
              patient={patient}
              onEdit={onEdit}
              onToggleActive={onToggleActive}
            />
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

const toPatientPayload = (values: PatientFormValues) => ({
  fullName: values.fullName,
  email: values.email.trim() || null,
  phone: values.phone,
  // Em branco: novo cadastro sem CPF; edição mantém o que está guardado.
  cpf: values.cpf.trim() || undefined,
  // Data civil: AAAA-MM-DD, sem hora nem fuso (ADR-073).
  birthDate: values.birthDate || null,
  notes: values.notes || null,
  referredByPartnerId: values.referredByPartnerId || null,
});

type EditingPatient = PatientDto | 'new' | null;

async function savePatient(
  editing: EditingPatient,
  payload: ReturnType<typeof toPatientPayload>,
): Promise<void> {
  if (editing === 'new') {
    const created = await createPatient(payload);
    if (!created.success) throw new Error(created.error);
  } else if (editing) {
    await apiFetch<PatientDto>(`/api/patients/${editing.id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }
}

interface PatientsClientProps {
  /** 1ª página lida no servidor; sem ela (falha de leitura) a lista busca por `/api`. */
  initialPage?: { items: PatientDto[]; nextCursor: string | null };
  partners: PartnerDto[];
}

export function PatientsClient({ initialPage, partners }: PatientsClientProps) {
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [editing, setEditing] = useState<EditingPatient>(null);

  // Retorno da assinatura sem fluxo (vencido ou de outra sessão) cai aqui (#958).
  // biome-ignore lint/correctness/useExhaustiveDependencies: roda só ao montar; o resultado vem uma vez, na URL.
  useEffect(() => {
    const result = consumeSignatureReturn(null);
    if (result) {
      toast({
        description: result.message,
        variant: result.ok ? 'success' : 'danger',
      });
    }
  }, []);

  useEffect(() => {
    const handle = setTimeout(
      () => setDebouncedSearch(search.trim()),
      SEARCH_DEBOUNCE_MS,
    );
    return () => clearTimeout(handle);
  }, [search]);

  // Uma letra só ainda não é busca: a lista segue inteira, como no seletor.
  const searchTerm =
    debouncedSearch.length < MIN_SEARCH_LENGTH ? undefined : debouncedSearch;
  const {
    items: patients,
    hasMore,
    error: loadError,
    isLoading,
    refresh,
    loadMore,
  } = useCursorPagedQuery<PatientDto>(
    searchTerm ? SEARCH_URL : LIST_URL,
    PAGE_SIZE,
    initialPage && { baseUrl: LIST_URL, ...initialPage },
    searchTerm,
  );
  const error = actionError ?? loadError;
  const emptyMessage = searchTerm
    ? `Nenhum paciente encontrado para "${searchTerm}".`
    : 'Nenhum paciente cadastrado.';

  const handleSubmit = async (values: PatientFormValues) => {
    try {
      await savePatient(editing, toPatientPayload(values));
      toast({
        description:
          editing === 'new' ? 'Paciente criado' : 'Paciente atualizado',
        variant: 'success',
      });
    } catch (err) {
      toast({
        description:
          err instanceof Error ? err.message : 'Erro ao salvar paciente',
        variant: 'danger',
      });
      throw err;
    }
    setEditing(null);
    refresh();
  };

  const toggleActive = async (patient: PatientDto) => {
    try {
      await apiFetch<PatientDto>(`/api/patients/${patient.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: !patient.active }),
      });
      setActionError(null);
      toast({
        description: patient.active
          ? 'Paciente desativado'
          : 'Paciente reativado',
        variant: 'success',
      });
      refresh();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Erro ao atualizar paciente';
      setActionError(message);
      toast({ description: message, variant: 'danger' });
    }
  };

  return (
    <div>
      <PageHeader
        title="Pacientes"
        actions={
          <Button
            type="button"
            onClick={() => setEditing('new')}
            variant="accent"
          >
            + Novo paciente
          </Button>
        }
      />

      {error && <ErrorAlert message={error} />}

      <Input
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Buscar por nome, email ou telefone…"
        className="mb-4 w-full"
      />

      <Card>
        <PagedList
          items={patients}
          emptyMessage={emptyMessage}
          render={(list) => (
            <PatientsTable
              patients={list}
              isStale={isLoading}
              onEdit={setEditing}
              onToggleActive={(patient) => void toggleActive(patient)}
            />
          )}
        />
      </Card>

      <LoadMoreButton
        visible={Boolean(patients) && hasMore}
        onClick={loadMore}
      />

      {editing && (
        <Modal
          title={editing === 'new' ? 'Novo paciente' : 'Editar paciente'}
          onClose={() => setEditing(null)}
        >
          <PatientForm
            initial={editing === 'new' ? undefined : editing}
            partners={partners}
            onSubmit={handleSubmit}
            existingPatientHref={(patient) => `/pacientes/${patient.id}`}
          />
        </Modal>
      )}
    </div>
  );
}
