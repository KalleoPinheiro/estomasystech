import type { NextRequest } from 'next/server';
import {
  CancelAppointmentByStaff,
  MarkNoShow,
} from '@/application/appointments/cancel-appointment-by-staff';
import {
  ACTIONS_REMOVING_EVENT,
  ChangeAppointmentStatus,
} from '@/application/appointments/change-appointment-status';
import { CompleteAppointment } from '@/application/appointments/complete-appointment';
import { RescheduleAppointment } from '@/application/appointments/reschedule-appointment';
import { DispenseProcedureKit } from '@/application/inventory/dispense-procedure-kit';
import { RegisterStockMovement } from '@/application/inventory/register-stock-movement';
import { offerCancelledSlot } from '@/application/scheduling/offer-waitlist-slot';
import { findWaitlistMatches } from '@/application/scheduling/waitlist';
import { localDateKey } from '@/domain/scheduling/schedule-availability';
import { cancellationPolicyOf } from '@/domain/scheduling/schedule-config';
import { getRepositories } from '@/infrastructure/container';
import { handleRequest } from '@/lib/api-response';
import { appointmentActionSchema } from '@/lib/appointment-schemas';
import { requireStaffSession } from '@/lib/auth/require-session';
import {
  sessionScope,
  writeClinicId,
  writeScope,
} from '@/lib/auth/tenant-scope';
import { scheduleCalendarSync } from '@/lib/calendar-sync';
import { toAppointmentDto } from '@/lib/dto';
import { logError } from '@/lib/log-error';
import { authorizeAppointmentAct } from '@/lib/server/appointment-authorization';

type RouteContext = { params: Promise<{ id: string }> };
type Services = Awaited<ReturnType<typeof getRepositories>>;
type AppointmentAction = ReturnType<typeof appointmentActionSchema.parse>;

export async function GET(request: NextRequest, context: RouteContext) {
  const guard = requireStaffSession(request);
  if (!guard.ok) return guard.response;

  return handleRequest(async () => {
    const { id } = await context.params;
    const { appointments, patients } = await getRepositories(
      sessionScope(guard.session),
    );
    const appointment = await appointments.findById(id);
    if (!appointment) {
      return null;
    }
    const patient = await patients.findById(appointment.patientId);
    return toAppointmentDto(appointment, patient?.fullName);
  });
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const guard = requireStaffSession(request);
  if (!guard.ok) return guard.response;

  return handleRequest(async () => {
    const { id } = await context.params;
    const body = appointmentActionSchema.parse(await request.json());
    await authorizeAppointmentAct(guard.session, writeScope(guard.session), id);
    const services = await getRepositories(writeScope(guard.session));

    if (body.action === 'complete') {
      return completeAppointment(services, id, body.followUpInDays ?? null);
    }
    if (body.action === 'reschedule') {
      return rescheduleAppointment(services, id, body);
    }
    if (body.action === 'confirm') {
      return confirmAppointment(services.appointments, id);
    }
    return cancelOrMarkNoShow(services, guard.session, id, body);
  });
}

async function completeAppointment(
  services: Services,
  id: string,
  followUpInDays: number | null,
) {
  // Unidade de trabalho (CONS2-01): consulta, fatura e consumo de pacote
  // persistem juntos ou nada persiste. O kit permanece fora — best-effort
  // por contrato (PRD O2.4, "nunca bloqueia a conclusão").
  const completed = await services.transactions.run((tx) =>
    new CompleteAppointment(
      tx.appointments,
      tx.invoices,
      tx.followUps,
      tx.sessionPackages,
    ).execute({ id, followUpInDays }),
  );
  // Kit do procedimento: baixa automática, nunca bloqueia a conclusão.
  let kitWarnings: string[] = [];
  if (completed.procedureId) {
    const dispense = new DispenseProcedureKit(
      services.procedureKits,
      services.supplies,
      services.stockMovements,
      new RegisterStockMovement(
        services.supplies,
        services.stockMovements,
        services.appointments,
        services.supplyBatches,
      ),
    );
    const result = await dispense.execute({
      appointmentId: completed.id,
      procedureId: completed.procedureId,
    });
    kitWarnings = result.warnings;
  }
  return { ...toAppointmentDto(completed), kitWarnings };
}

async function rescheduleAppointment(
  services: Services,
  id: string,
  body: Extract<AppointmentAction, { action: 'reschedule' }>,
) {
  const rescheduled = await new RescheduleAppointment(
    services.appointments,
    services.scheduleConfig,
    services.scheduleAvailability,
    services.professionals,
  ).execute({
    id,
    startsAt: new Date(body.startsAt),
    endsAt: new Date(body.endsAt),
  });
  scheduleCalendarSync(services, (sync) => sync.rescheduled(rescheduled.id));
  return toAppointmentDto(rescheduled);
}

async function confirmAppointment(
  appointments: Services['appointments'],
  id: string,
) {
  const confirmed = await new ChangeAppointmentStatus(appointments).execute({
    id,
    action: 'confirm',
  });
  return toAppointmentDto(confirmed);
}

async function cancelOrMarkNoShow(
  services: Services,
  session: { clinicId: string | null },
  id: string,
  body: Extract<AppointmentAction, { action: 'cancel' | 'no_show' }>,
) {
  // Cancelamento e falta: consulta e taxa (quando cobrada) juntas ou nada.
  const policy = cancellationPolicyOf(await services.scheduleConfig.get());
  const { appointment: changed, feeInvoice } = await services.transactions.run(
    (tx) =>
      body.action === 'cancel'
        ? new CancelAppointmentByStaff(
            tx.appointments,
            tx.invoices,
            policy,
          ).execute({
            id,
            requestedBy: body.requestedBy,
            reason: body.reason,
            chargeLateFee: body.chargeLateFee,
          })
        : new MarkNoShow(tx.appointments, tx.invoices, policy).execute({
            id,
            chargeLateFee: body.chargeLateFee,
          }),
  );
  const eventId = changed.googleEventId;
  if (eventId && ACTIONS_REMOVING_EVENT.includes(body.action)) {
    scheduleCalendarSync(services, (sync) => sync.removed(eventId));
  }
  // Horário vago: quem da lista de espera aceita esse dia (a recepção oferece).
  const waitlistMatches =
    body.action === 'cancel'
      ? await offerFreedSlot(services, session, changed)
      : 0;
  return {
    ...toAppointmentDto(changed),
    feeInvoiceId: feeInvoice?.id ?? null,
    waitlistMatches,
  };
}

/** Quem aceita o dia e o e-mail da oferta. Falha do e-mail não desfaz o cancelamento. */
async function offerFreedSlot(
  services: Awaited<ReturnType<typeof getRepositories>>,
  session: { clinicId: string | null },
  changed: {
    id: string;
    professionalId: string | null;
    slot: { start: Date };
  },
): Promise<number> {
  const matches = (
    await findWaitlistMatches(
      services.waitlist,
      localDateKey(changed.slot.start),
      changed.professionalId,
    )
  ).length;
  await offerCancelledSlot(services, writeClinicId(session), changed.id).catch(
    (error: unknown) =>
      logError('Agenda: oferta da lista de espera falhou', error),
  );
  return matches;
}
