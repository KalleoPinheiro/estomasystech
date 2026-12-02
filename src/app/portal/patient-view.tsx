'use client';

import {
  Alert,
  AlertDescription,
  Button,
  Card,
  Hero,
  Icon,
} from '@still-void/ui/react';
import { useToast } from '@still-void/ui/react/client';
import { useState } from 'react';
import { ConfirmAction } from '@/components/confirm-action';
import { EmptyState, ErrorAlert } from '@/components/feedback';
import { StatusBadge } from '@/components/status-badge';
import { unwrapAction } from '@/lib/action-result';
import { apiFetch } from '@/lib/client';
import type {
  DataSubjectRequestDto,
  InvoiceDto,
  PartnerShareConsentDto,
  PortalAppointmentDto,
  PrescriptionSummaryDto,
  WaitlistEntryDto,
} from '@/lib/dto';
import {
  APPOINTMENT_STATUS_LABELS,
  formatCurrency,
  formatDate,
  formatDateTime,
  INVOICE_STATUS_LABELS,
} from '@/lib/format';
import type { PatientPortalData } from '@/lib/server/data/portal';
import { revokeGuardianAccess } from './actions';
import { ChangeAppointment } from './change-appointment';
import { ConditionProgress } from './condition-progress';
import {
  ConsentCard,
  type ConsentStatusDto,
  PatientPhotoUpload,
} from './consent-card';
import { DataRights } from './data-rights';
import { PartnerConsentSection } from './partner-consent-card';
import { MyPrescriptions } from './prescriptions';
import { PrivacyNoticeCard } from './privacy-notice-card';
import { ScheduleReturn } from './schedule-return';
import { usePortalRefresh } from './use-portal-refresh';
import { MyWaitlist } from './waitlist';

/**
 * Tudo que o portal do paciente mostra, lido no servidor (#553, ADR-081): a
 * tela chega pronta no HTML, sem chamada de API na carga. `dataRequests` e
 * `partnerConsent` só existem para quem pode decidir (o responsável de adulto
 * não vê esses blocos).
 */
export interface PatientPortalViewData {
  data: PatientPortalData;
  consent: ConsentStatusDto | null;
  imageConsent: ConsentStatusDto | null;
  waitlist: WaitlistEntryDto[];
  /** Receituários emitidos (#956, ADR-116); ausente = nenhum. */
  prescriptions?: PrescriptionSummaryDto[];
  dataRequests: DataSubjectRequestDto[] | null;
  partnerConsent: PartnerShareConsentDto | null;
}

function partitionAppointments(
  appointments: PortalAppointmentDto[],
  nowMs: number,
) {
  const upcoming = appointments.filter(
    (a) =>
      new Date(a.startsAt).getTime() >= nowMs &&
      (a.status === 'scheduled' || a.status === 'confirmed'),
  );
  // PORT-09: consulta cancelada pela clínica com data ainda futura fica
  // separada — antes só aparecia enterrada em "Histórico", abaixo da
  // evolução clínica, e o paciente podia aparecer presencialmente no dia
  // errado.
  // Cancelamento feito pelo próprio paciente no portal não é alerta: ele já
  // sabe, e a consulta vai para o histórico como cancelada.
  const cancelledUpcoming = appointments.filter(
    (a) =>
      new Date(a.startsAt).getTime() >= nowMs &&
      a.status === 'cancelled' &&
      a.cancelledBy !== 'patient',
  );
  const past = appointments.filter(
    (a) => !upcoming.includes(a) && !cancelledUpcoming.includes(a),
  );
  return { upcoming, cancelledUpcoming, past };
}

/**
 * `onSwitchPatient` só existe para o responsável com mais de um paciente
 * (ADR-027): o aviso "acessando em nome de" fica sempre visível no topo.
 */
export function PatientPortalView({
  data,
  consent,
  imageConsent,
  waitlist,
  prescriptions = [],
  dataRequests,
  partnerConsent,
  nowMs,
  onSwitchPatient,
}: PatientPortalViewData & {
  /** Instante da renderização no servidor: separa consultas futuras e passadas. */
  nowMs: number;
  onSwitchPatient?: () => void;
}) {
  // Fonte única do consentimento na tela: o card de aceite e o envio de foto
  // (COMP3-01) leem o mesmo status, relido no servidor depois de cada aceite.
  // Autorização de imagem (#216): termo à parte; é ela que libera o envio de foto.
  const refresh = usePortalRefresh();
  const actingFor = Boolean(data.actingFor);
  const canDecide = !actingFor || Boolean(consent?.canSign);
  const { upcoming, cancelledUpcoming, past } = partitionAppointments(
    data.appointments,
    nowMs,
  );

  return (
    <div className="flex flex-col gap-6">
      {data.actingFor && (
        <ActingForBanner
          patientName={data.actingFor.fullName}
          onSwitchPatient={onSwitchPatient}
        />
      )}
      <PortalHero actingFor={actingFor} patientName={data.patient.fullName} />

      {data.guardianAccess && (
        <GuardianAccessNotice {...data.guardianAccess} onRevoked={refresh} />
      )}

      <ConsentSection
        actingFor={actingFor}
        patientName={data.patient.fullName}
        consent={consent}
        imageConsent={imageConsent}
        onAccepted={refresh}
      />

      <CancelledAppointmentsAlert appointments={cancelledUpcoming} />

      <UpcomingAppointmentsSection
        upcoming={upcoming}
        nowMs={nowMs}
        changeNoticeHours={data.changeNoticeHours}
        onRefresh={refresh}
      />

      <FollowUpsSection followUps={data.followUps} onRefresh={refresh} />

      <MyWaitlist entries={waitlist} />

      <ClinicalEvolutionSection
        conditions={data.conditions}
        imageConsent={imageConsent}
        actingFor={actingFor}
        onRefresh={refresh}
      />

      <MyPrescriptions prescriptions={prescriptions} />

      <Section title="Histórico de consultas">
        {past.length === 0 ? (
          <EmptyState icon="info" message="Sem consultas anteriores." />
        ) : (
          <AppointmentList appointments={past} />
        )}
      </Section>

      <Section title="Minhas faturas">
        <InvoicesList invoices={data.invoices} />
      </Section>

      {/* O representante do menor também decide aqui (#375); o de adulto, não. */}
      {canDecide && (
        <>
          <PartnerConsentSection
            consent={partnerConsent}
            asRepresentative={actingFor}
          />

          <DataRights
            requests={dataRequests ?? []}
            asRepresentative={actingFor}
          />
        </>
      )}
    </div>
  );
}

function PortalHero({
  actingFor,
  patientName,
}: {
  actingFor: boolean;
  patientName: string;
}) {
  return (
    <Hero
      className="pt-0 pb-2"
      eyebrow={actingFor ? 'Portal do responsável' : 'Portal do paciente'}
      title={actingFor ? patientName : `Olá, ${patientName.split(' ')[0]}!`}
      description={
        actingFor
          ? 'Você acompanha as consultas e a evolução clínica deste paciente.'
          : 'Acompanhe aqui suas consultas e sua evolução clínica.'
      }
    />
  );
}

function ConsentSection({
  actingFor,
  patientName,
  consent,
  imageConsent,
  onAccepted,
}: {
  actingFor: boolean;
  patientName: string;
  consent: ConsentStatusDto | null;
  imageConsent: ConsentStatusDto | null;
  onAccepted: () => void;
}) {
  if (actingFor && !consent?.canSign) {
    return <GuardianConsentNote status={consent} imageStatus={imageConsent} />;
  }
  return (
    <>
      {actingFor ? (
        <MinorRepresentativeNote patientName={patientName} />
      ) : (
        <PrivacyNoticeCard />
      )}
      <ConsentCard
        status={consent}
        onAccepted={onAccepted}
        asRepresentative={actingFor}
      />
      <ConsentCard
        status={imageConsent}
        onAccepted={onAccepted}
        purpose="image"
        asRepresentative={actingFor}
      />
    </>
  );
}

function UpcomingAppointmentsSection({
  upcoming,
  nowMs,
  changeNoticeHours,
  onRefresh,
}: {
  upcoming: PortalAppointmentDto[];
  nowMs: number;
  changeNoticeHours: number;
  onRefresh: () => void;
}) {
  const { toast } = useToast();
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const confirmAppointment = async (appointment: PortalAppointmentDto) => {
    try {
      await apiFetch(
        `/api/portal/patient/appointments/${appointment.id}/confirm`,
        {
          method: 'POST',
        },
      );
      setConfirmError(null);
      toast({ description: 'Presença confirmada', variant: 'success' });
      onRefresh();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Erro ao confirmar presença';
      setConfirmError(message);
      toast({ description: message, variant: 'danger' });
    }
  };

  return (
    <Section title="Próximas consultas">
      {confirmError && <ErrorAlert message={confirmError} />}
      {upcoming.length === 0 ? (
        <EmptyState
          icon="pending"
          message="Nenhuma consulta agendada. Entre em contato com a clínica para agendar."
        />
      ) : (
        <AppointmentList
          appointments={upcoming}
          onConfirm={(appointment) => void confirmAppointment(appointment)}
          renderActions={(appointment) => (
            <ChangeAppointment
              appointment={appointment}
              nowMs={nowMs}
              noticeHours={changeNoticeHours}
              onChanged={onRefresh}
            />
          )}
        />
      )}
    </Section>
  );
}

function FollowUpsSection({
  followUps,
  onRefresh,
}: {
  followUps: PatientPortalData['followUps'];
  onRefresh: () => void;
}) {
  if (followUps.length === 0) return null;
  return (
    <Section title="Retornos recomendados">
      <ul className="flex flex-col gap-2 text-sm">
        {followUps.map((followUp) => (
          <li
            key={followUp.id}
            className="rounded-lg border border-warning-soft bg-warning-soft px-3 py-2"
          >
            {followUp.reason} — até{' '}
            <strong>{formatDate(followUp.dueDate)}</strong>
            <ScheduleReturn
              followUpId={followUp.id}
              onScheduled={onRefresh}
              onWaitlistJoined={onRefresh}
            />
          </li>
        ))}
      </ul>
    </Section>
  );
}

function ClinicalEvolutionSection({
  conditions,
  imageConsent,
  actingFor,
  onRefresh,
}: {
  conditions: PatientPortalData['conditions'];
  imageConsent: ConsentStatusDto | null;
  actingFor: boolean;
  onRefresh: () => void;
}) {
  const consentPending = imageConsent !== null && !imageConsent.accepted;
  const byGuardian = actingFor && !imageConsent?.canSign;

  return (
    <Section title="Minha evolução clínica">
      {conditions.length === 0 ? (
        <EmptyState icon="info" message="Nenhuma condição em acompanhamento." />
      ) : (
        <div className="flex flex-col gap-3">
          {conditions.map((entry) => (
            <div key={entry.condition.id}>
              <ConditionProgress
                {...entry}
                photoUrlBase="/api/portal/patient/photos"
              />
              {entry.condition.status === 'active' && (
                <PatientPhotoUpload
                  conditionId={entry.condition.id}
                  consentPending={consentPending}
                  byGuardian={byGuardian}
                  onSent={onRefresh}
                />
              )}
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h2 className="mb-3 font-semibold text-lg">{title}</h2>
      {children}
    </section>
  );
}

// PORT-09: consulta cancelada pela clínica com data ainda futura fica
// destacada — antes só aparecia enterrada em "Histórico", abaixo da evolução
// clínica, e o paciente podia aparecer presencialmente no dia errado.
function CancelledAppointmentsAlert({
  appointments,
}: {
  appointments: PortalAppointmentDto[];
}) {
  if (appointments.length === 0) return null;
  return (
    <Alert variant="warning">
      <AlertDescription>
        <strong>
          {appointments.length === 1
            ? 'Uma consulta sua foi cancelada pela clínica:'
            : 'Consultas suas foram canceladas pela clínica:'}
        </strong>
        <ul className="mt-1 list-inside list-disc">
          {appointments.map((appointment) => (
            <li key={appointment.id}>
              {formatDateTime(appointment.startsAt)} — {appointment.procedure}
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}

function InvoicesList({ invoices }: { invoices: InvoiceDto[] }) {
  if (invoices.length === 0) {
    return <EmptyState icon="check-circle" message="Nenhuma fatura." />;
  }
  return (
    <>
      <Card>
        <ul className="divide-y divide-border text-sm">
          {invoices.map((invoice) => (
            <li key={invoice.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate">{invoice.description}</p>
                <p className="text-ink-3 text-xs">
                  {formatDate(invoice.issuedAt)}
                </p>
              </div>
              <span className="text-right font-medium">
                {formatCurrency(invoice.netAmountCents ?? invoice.amountCents)}
                {invoice.status === 'pending' && invoice.paidCents > 0 && (
                  <span className="block font-normal text-ink-3 text-xs">
                    pago {formatCurrency(invoice.paidCents)} · falta{' '}
                    {formatCurrency(invoice.balanceCents)}
                  </span>
                )}
              </span>
              <StatusBadge
                status={invoice.status}
                label={INVOICE_STATUS_LABELS[invoice.status] ?? invoice.status}
              />
            </li>
          ))}
        </ul>
      </Card>
      {/* PORT-13: legenda mínima — sem gateway de pagamento no sistema hoje
          (ver Assumptions do spec). */}
      <p className="mt-2 text-ink-3 text-xs">
        Pagamento realizado presencialmente na clínica.
      </p>
    </>
  );
}

interface AppointmentListProps {
  appointments: PortalAppointmentDto[];
  onConfirm?: (appointment: PortalAppointmentDto) => void;
  /** Ações extras abaixo de cada consulta (cancelar/remarcar nas futuras). */
  renderActions?: (appointment: PortalAppointmentDto) => React.ReactNode;
}

function AppointmentList({
  appointments,
  onConfirm,
  renderActions,
}: AppointmentListProps) {
  return (
    <Card>
      <ul className="divide-y divide-border text-sm">
        {appointments.map((appointment) => (
          <li key={appointment.id} className="flex flex-col gap-3 px-4 py-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium" data-appointment-when>
                  {formatDateTime(appointment.startsAt)}
                </p>
                <p className="truncate text-ink-3">{appointment.procedure}</p>
              </div>
              <StatusBadge
                status={appointment.status}
                label={
                  APPOINTMENT_STATUS_LABELS[appointment.status] ??
                  appointment.status
                }
              />
            </div>
            {onConfirm && appointment.status === 'scheduled' && (
              <Button
                type="button"
                size="sm"
                onClick={() => onConfirm(appointment)}
                variant="accent"
                className="self-start"
              >
                Confirmar presença
              </Button>
            )}
            {renderActions?.(appointment)}
          </li>
        ))}
      </ul>
    </Card>
  );
}

/**
 * Evidência permanente de que o acesso é em nome de outra pessoa (ADR-027):
 * aparece em toda tela do responsável, não só na primeira.
 */
function ActingForBanner({
  patientName,
  onSwitchPatient,
}: {
  patientName: string;
  onSwitchPatient?: () => void;
}) {
  return (
    <Alert variant="warning" icon={<Icon name="info" />} role="status">
      <AlertDescription>
        <strong>Acessando em nome de {patientName}.</strong> Cada ação fica
        registrada com o seu nome de responsável.
        {onSwitchPatient && (
          <Button
            variant="ghost"
            size="sm"
            className="ml-2"
            onClick={onSwitchPatient}
          >
            Trocar paciente
          </Button>
        )}
      </AlertDescription>
    </Alert>
  );
}

/**
 * O representante legal assina os termos pelo paciente menor (#372, ADR-032):
 * a tela diz em nome de quem e que o aceite fica registrado como dele.
 */
function MinorRepresentativeNote({ patientName }: { patientName: string }) {
  return (
    <Alert variant="info">
      <AlertDescription>
        {patientName} é menor de idade. Como representante legal, você lê e
        aceita os termos em nome dele; o aceite fica registrado como seu. Aos 18
        anos, a clínica passa o acesso ao próprio paciente.
      </AlertDescription>
    </Alert>
  );
}

/** O responsável de paciente adulto não aceita nem revoga termos: só informa o estado. */
function GuardianConsentNote({
  status,
  imageStatus,
}: {
  status: ConsentStatusDto | null;
  imageStatus: ConsentStatusDto | null;
}) {
  const pending = [status, imageStatus].some((item) => item && !item.accepted);
  if (!pending) return null;
  return (
    <Alert variant="warning">
      <AlertDescription>
        Os termos de consentimento (tratamento e imagem) ainda não foram
        aceitos. Eles são aceitos pelo próprio paciente; fale com a clínica se
        precisar de ajuda.
      </AlertDescription>
    </Alert>
  );
}

/** O titular vê quem pode agir em nome dele, quando foi o último acesso e encerra o acesso (ADR-028). */
function GuardianAccessNotice({
  fullName,
  relationshipLabel,
  lastAccessAt,
  onRevoked,
}: {
  fullName: string;
  relationshipLabel: string;
  lastAccessAt: string | null;
  onRevoked: () => void;
}) {
  const { toast } = useToast();
  const revoke = async () => {
    try {
      await unwrapAction(revokeGuardianAccess({}));
      toast({
        description: 'Acesso do responsável encerrado',
        variant: 'success',
      });
      onRevoked();
    } catch (err) {
      toast({
        description:
          err instanceof Error ? err.message : 'Erro ao encerrar o acesso',
        variant: 'danger',
      });
    }
  };
  return (
    <Alert variant="info" icon={<Icon name="info" />}>
      <AlertDescription>
        <strong>
          {fullName} ({relationshipLabel})
        </strong>{' '}
        pode acessar este portal em seu nome.{' '}
        {lastAccessAt
          ? `Último acesso em ${formatDateTime(lastAccessAt)}.`
          : 'Ainda não houve acesso.'}{' '}
        <ConfirmAction
          trigger={<Button variant="outline">Encerrar acesso</Button>}
          title="Encerrar o acesso do responsável?"
          description={`${fullName} deixa de acessar este portal em seu nome agora. A clínica pode conceder o acesso de novo se você pedir.`}
          confirmLabel="Encerrar acesso"
          variant="danger"
          onConfirm={revoke}
        />
      </AlertDescription>
    </Alert>
  );
}
