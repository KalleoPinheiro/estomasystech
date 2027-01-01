import type { APIRequestContext } from "@playwright/test";
import { type AppointmentDto, apiGet, apiPut, createAppointment, createPatient, createProfessional } from "./api";

interface ScheduleSettings {
  weekdays: number[];
  startHour: number;
  endHour: number;
  minGapMinutes: number;
}

/** Dia civil de hoje no fuso da clínica (`YYYY-MM-DD`). */
export const todayInClinic = (): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

/**
 * Consulta de hoje, 00:00–00:30, com profissional próprio (ou a de `professionalId`). «Hoje» pode ser fim de semana ou noite:
 * abre a grade só para criar a massa e a devolve. Quem chama cancela a consulta no fim, para ela não
 * virar «consulta sem desfecho» nas outras specs.
 */
export async function createTodayAppointment(
  request: APIRequestContext,
  { fullName, procedure, professionalId }: { fullName: string; procedure: string; professionalId?: string },
): Promise<AppointmentDto> {
  const { config: original } = await apiGet<{ config: ScheduleSettings }>(request, "/api/settings/schedule");
  await apiPut(request, "/api/settings/schedule", {
    ...original,
    weekdays: [0, 1, 2, 3, 4, 5, 6],
    startHour: 0,
    endHour: 24,
  });
  try {
    const attendedBy = professionalId ?? (await createProfessional(request)).id;
    const patient = await createPatient(request, { fullName });
    const today = todayInClinic();
    return await createAppointment(request, {
      patientId: patient.id,
      professionalId: attendedBy,
      startsAt: `${today}T00:00:00-03:00`,
      endsAt: `${today}T00:30:00-03:00`,
      procedure,
      priceCents: 10000,
    });
  } finally {
    await apiPut(request, "/api/settings/schedule", original);
  }
}
