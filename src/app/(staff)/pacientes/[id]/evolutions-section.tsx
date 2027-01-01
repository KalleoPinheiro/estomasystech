'use client';

import {
  Alert,
  AlertDescription,
  Button,
  Card,
  NativeSelect,
  Textarea,
} from '@still-void/ui/react';
import { useToast } from '@still-void/ui/react/client';
import { useEffect, useRef, useState } from 'react';
import {
  DraftRecoveredAlert,
  EmptyState,
  ErrorAlert,
  LoadingIndicator,
} from '@/components/feedback';
import { SafeForm } from '@/components/safe-form';
import { unwrapAction } from '@/lib/action-result';
import { isSessionExpiredError } from '@/lib/client';
import { dressingSummariesFor } from '@/lib/dressing-summary';
import type {
  DressingAppointmentOptionDto,
  DressingRecordDto,
  EvolutionNoteDto,
  ProfessionalOptionDto,
} from '@/lib/dto';
import { formatDateTime } from '@/lib/format';
import { useSessionDraft } from '@/lib/use-session-draft';
import { addEvolutionNote } from './actions/prontuario';

interface EvolutionsSectionProps {
  patientId: string;
  evolutions: EvolutionNoteDto[];
  /** Nomes dos autores, lidos no servidor (lista reduzida, #189). */
  professionals: ProfessionalOptionDto[];
  error: string | null;
  isLoading: boolean;
  onSaved: () => void;
  onRetry: () => void;
  /** Reporta se há SOAP não salvo — troca de aba pede confirmação (issue #66). */
  onDirtyChange: (dirty: boolean) => void;
  /** Curativos do paciente: o resumo aparece na evolução da mesma consulta (#963, T7). */
  dressings?: DressingRecordDto[];
  /**
   * Consultas de hoje ou passadas, da mais nova (#1031): a evolução pode citar
   * uma, com a mais recente já escolhida. Sem consulta, a evolução é avulsa.
   * Ausente quando a leitura falhou.
   */
  appointments?: DressingAppointmentOptionDto[];
  /**
   * Consulta de onde a pessoa veio (DEV-267): abre o formulário já nela. Só vale
   * se estiver em `appointments`; fora dela (antiga, inválida ou alheia) a tela diz
   * sempre a mesma frase e não escolhe outra no lugar.
   */
  openAppointmentId?: string;
}

const SOAP_FIELDS = [
  {
    key: 'subjective',
    label: 'S — Subjetivo',
    placeholder: 'Queixas relatadas pelo paciente',
  },
  {
    key: 'objective',
    label: 'O — Objetivo',
    placeholder: 'Achados do exame físico',
  },
  {
    key: 'assessment',
    label: 'A — Avaliação',
    placeholder: 'Interpretação clínica',
  },
  { key: 'plan', label: 'P — Plano', placeholder: 'Conduta e orientações' },
] as const;

type SoapKey = (typeof SOAP_FIELDS)[number]['key'];

const EMPTY: Record<SoapKey, string> = {
  subjective: '',
  objective: '',
  assessment: '',
  plan: '',
};

const EVOLUTIONS_VISIBLE_DEFAULT = 10;
const NO_APPOINTMENTS: DressingAppointmentOptionDto[] = [];

/** A consulta só entra no corpo quando escolhida: a evolução avulsa segue igual. */
function evolutionBody(values: Record<SoapKey, string>, appointmentId: string) {
  return appointmentId ? { ...values, appointmentId } : values;
}

function visibleEvolutions(
  evolutions: EvolutionNoteDto[],
  showAll: boolean,
): EvolutionNoteDto[] {
  return showAll ? evolutions : evolutions.slice(0, EVOLUTIONS_VISIBLE_DEFAULT);
}

/** Margem do rodapé fixo do celular mais a barra de atalhos, para `keepAboveFooter`. */
const ABOVE_FOOTER = 'max-md:scroll-mb-36';

/** O navegador não desconta o rodapé fixo ao focar: o campo em uso sobe para cima dele. */
function keepAboveFooter(event: React.FocusEvent<HTMLElement>) {
  event.currentTarget.scrollIntoView?.({ block: 'nearest' });
}

/**
 * Quem vem da consulta cai no formulário (DEV-267): no celular o cabeçalho da
 * ficha o empurra para o fim da tela. Rola até o início do prontuário, que traz
 * o aviso de alergias logo antes. Onde já aparece, a página não se mexe.
 */
function useScrollToRecordStart(arrived: boolean) {
  const sectionRef = useRef<HTMLDivElement>(null);
  const arrivedRef = useRef(arrived);
  useEffect(() => {
    const section = sectionRef.current;
    if (!arrivedRef.current || !section) return;
    if (section.getBoundingClientRect().top > window.innerHeight / 2) {
      const start = section.closest('[data-record-start]') ?? section;
      start.scrollIntoView({ block: 'start' });
    }
  }, []);
  return sectionRef;
}

/**
 * Consulta escolhida e formulário aberto. A consulta da URL é aplicada uma vez,
 * assim que aparece na lista: se a leitura falhou e voltou em «Tentar novamente», o
 * pedido ainda vale (DEV-267). Fora da lista fica vazia, para não ligar a evolução
 * a outra; a escolha da pessoa nunca é trocada.
 */
function useAppointmentForm(
  appointments: DressingAppointmentOptionDto[],
  requestedId: string | undefined,
) {
  // `null` = ainda não mexeu: vale a consulta mais recente.
  const [chosen, setChosen] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [appliedId, setAppliedId] = useState<string>();
  const listed = appointments.some((a) => a.id === requestedId);
  if (requestedId && listed && appliedId !== requestedId && chosen === null) {
    setAppliedId(requestedId);
    setChosen(requestedId);
    setShowForm(true);
  }
  const suggested = requestedId ? '' : (appointments[0]?.id ?? '');
  return {
    appointmentId: chosen ?? suggested,
    setChosen,
    showForm,
    setShowForm,
    requestedMissing: Boolean(requestedId) && !listed,
  };
}

export function EvolutionsSection({
  patientId,
  evolutions,
  professionals,
  error,
  isLoading,
  onSaved,
  onRetry,
  onDirtyChange,
  dressings,
  appointments,
  openAppointmentId,
}: EvolutionsSectionProps) {
  const { toast } = useToast();
  const [values, setValues] = useState(EMPTY);
  const {
    appointmentId,
    setChosen: setChosenAppointment,
    showForm,
    setShowForm,
    requestedMissing,
  } = useAppointmentForm(appointments ?? NO_APPOINTMENTS, openAppointmentId);
  const sectionRef = useScrollToRecordStart(Boolean(openAppointmentId));
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showAll, setShowAll] = useState(false);
  // SOAP longo não se perde se a sessão expirar no salvamento (#207).
  const draft = useSessionDraft<Record<SoapKey, string>>(
    `soap:${patientId}`,
    (restored) => {
      setValues(restored);
      setShowForm(true);
    },
  );

  const isDirty = Object.values(values).some((value) => value.trim() !== '');
  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      // Autoria vem sempre da sessão autenticada no servidor (#64) — o corpo
      // nunca carrega professionalId, então não há como um papel forjar a
      // atribuição de uma nota clínica a outro profissional.
      await unwrapAction(
        addEvolutionNote({
          patientId,
          body: evolutionBody(values, appointmentId),
        }),
      );
      toast({ description: 'Evolução registrada', variant: 'success' });
      draft.dismiss();
      setValues(EMPTY);
      setChosenAppointment(null);
      setShowForm(false);
      onSaved();
    } catch (err) {
      if (isSessionExpiredError(err)) draft.stash(values);
      setFormError(
        err instanceof Error ? err.message : 'Erro ao registrar evolução',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div ref={sectionRef} className="flex flex-col gap-4">
      {requestedMissing && (
        <RequestedAppointmentNotice
          failed={appointments === undefined}
          onRetry={onRetry}
        />
      )}
      {/* flex-wrap (#1027): em 360 px o botão descia cortado na borda direita. */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 flex-1 text-ink-3 text-sm">
          Evoluções são imutáveis após registradas (integridade de prontuário).
        </p>
        <Button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          variant="accent"
          className="shrink-0"
        >
          {showForm ? 'Fechar' : '+ Nova evolução'}
        </Button>
      </div>

      {showForm && (
        <SafeForm
          onSubmit={handleSubmit}
          className="flex flex-col gap-3 rounded-lg border border-accent bg-accent-soft/40 p-4"
        >
          {draft.recovered && <DraftRecoveredAlert action="registre" />}
          {formError && <ErrorAlert message={formError} />}
          <EvolutionAppointmentSelect
            appointments={appointments ?? NO_APPOINTMENTS}
            value={appointmentId}
            onChange={setChosenAppointment}
          />
          {SOAP_FIELDS.map((field) => (
            <label key={field.key} className="font-medium text-sm">
              {field.label}
              <Textarea
                rows={2}
                value={values[field.key]}
                placeholder={field.placeholder}
                onChange={(e) =>
                  setValues((prev) => ({
                    ...prev,
                    [field.key]: e.target.value,
                  }))
                }
                onFocus={keepAboveFooter}
                className={`mt-1 w-full ${ABOVE_FOOTER}`}
              />
            </label>
          ))}
          {/* Celular (DEV-267): rodapé preso acima da barra de atalhos (57 px). É
              `sticky`, no fim do formulário: não tira lugar de nenhum campo. */}
          <div className="max-md:sticky max-md:bottom-[calc(57px+env(safe-area-inset-bottom))] max-md:z-10 max-md:-mx-4 max-md:-mb-4 max-md:rounded-b-lg max-md:border-border max-md:border-t max-md:bg-bg-elev max-md:px-4 max-md:py-2">
            <Button
              type="submit"
              disabled={saving}
              variant="accent"
              className="max-md:w-full"
            >
              {saving ? 'Registrando…' : 'Registrar evolução'}
            </Button>
          </div>
        </SafeForm>
      )}

      <EvolutionList
        evolutions={evolutions}
        professionals={professionals}
        dressings={dressings ?? []}
        error={error}
        isLoading={isLoading}
        showAll={showAll}
        onShowAll={() => setShowAll(true)}
        onRetry={onRetry}
      />
    </div>
  );
}

/** A consulta pedida não pôde ser escolhida: lista que não carregou ou sem ela. */
function RequestedAppointmentNotice({
  failed,
  onRetry,
}: {
  failed: boolean;
  onRetry: () => void;
}) {
  if (failed) {
    return (
      <ErrorAlert
        message="Não foi possível carregar as consultas deste paciente. Tente novamente para registrar a evolução nesta consulta."
        onRetry={onRetry}
      />
    );
  }
  return (
    <Alert variant="info" data-appointment-missing>
      <AlertDescription>
        A consulta não está na lista deste paciente. Registre a evolução pelo
        botão «+ Nova evolução».
      </AlertDescription>
    </Alert>
  );
}

interface EvolutionListProps
  extends Pick<
    EvolutionsSectionProps,
    'evolutions' | 'professionals' | 'error' | 'isLoading' | 'onRetry'
  > {
  dressings: DressingRecordDto[];
  showAll: boolean;
  onShowAll: () => void;
}

function EvolutionList({
  evolutions,
  professionals,
  dressings,
  error,
  isLoading,
  showAll,
  onShowAll,
  onRetry,
}: EvolutionListProps) {
  if (isLoading) return <LoadingIndicator />;
  if (error) return <ErrorAlert message={error} onRetry={onRetry} />;
  if (evolutions.length === 0) {
    return <EmptyState message="Nenhuma evolução registrada." />;
  }
  return (
    <>
      <ul className="flex flex-col gap-3">
        {visibleEvolutions(evolutions, showAll).map((note) => (
          <EvolutionCard
            key={note.id}
            note={note}
            professionalName={
              professionals.find((p) => p.id === note.professionalId)
                ?.fullName ?? null
            }
            dressings={dressings}
          />
        ))}
      </ul>
      {!showAll && evolutions.length > EVOLUTIONS_VISIBLE_DEFAULT && (
        <Button
          type="button"
          onClick={onShowAll}
          variant="link"
          className="h-auto self-start p-0"
        >
          Ver mais ({evolutions.length - EVOLUTIONS_VISIBLE_DEFAULT})
        </Button>
      )}
    </>
  );
}

function EvolutionCard({
  note,
  professionalName,
  dressings,
}: {
  note: EvolutionNoteDto;
  professionalName: string | null;
  dressings: DressingRecordDto[];
}) {
  return (
    <Card as="li" className="p-4">
      <p className="mb-2 font-medium text-ink-3 text-xs">
        {formatDateTime(note.createdAt)}
        {professionalName && <span> · {professionalName}</span>}
      </p>
      <dl className="grid gap-2 text-sm">
        {SOAP_FIELDS.map((field) => (
          <div key={field.key}>
            <dt className="font-semibold text-accent-ink">{field.label}</dt>
            <dd className="whitespace-pre-wrap">
              {note[field.key] || (
                <span className="text-ink-3 italic">— não preenchido —</span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      <DressingSummaries
        summaries={dressingSummariesFor(dressings, note.appointmentId)}
      />
    </Card>
  );
}

function DressingSummaries({ summaries }: { summaries: string[] }) {
  if (summaries.length === 0) return null;
  return (
    <div className="mt-3 border-border border-t pt-2 text-sm">
      <p className="font-semibold text-accent-ink">Curativo da consulta</p>
      <ul>
        {summaries.map((summary, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: resumos sem id próprio, lista fixa da consulta.
          <li key={index}>{summary}</li>
        ))}
      </ul>
    </div>
  );
}

/** Consulta da evolução (#1031): opcional, para não travar a evolução avulsa. */
function EvolutionAppointmentSelect({
  appointments,
  value,
  onChange,
}: {
  appointments: DressingAppointmentOptionDto[];
  value: string;
  onChange: (appointmentId: string) => void;
}) {
  if (appointments.length === 0) return null;
  return (
    <label className="font-medium text-sm">
      Consulta
      <NativeSelect
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={keepAboveFooter}
        className={`mt-1 w-full ${ABOVE_FOOTER}`}
      >
        <option value="">Sem consulta (evolução avulsa)</option>
        {appointments.map((appointment) => (
          <option key={appointment.id} value={appointment.id}>
            {formatDateTime(appointment.startsAt)} · {appointment.procedure}
          </option>
        ))}
      </NativeSelect>
    </label>
  );
}
