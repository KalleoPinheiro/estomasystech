import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { GET as byPatient } from '@/app/api/appointments/by-patient/route';
import { GET as nextSlot } from '@/app/api/appointments/next-slot/route';
import { POST as book } from '@/app/api/appointments/route';
import { POST as createPatient } from '@/app/api/patients/route';
import { POST as searchPatients } from '@/app/api/patients/search/route';
import { POST as createProfessional } from '@/app/api/professionals/route';
import { getRepositories } from '@/infrastructure/container';
import { clinicScope } from '@/lib/auth/tenant-scope';
import {
  CLINIC_A_ID,
  CLINIC_B_ID,
  ensureTestClinics,
} from '../support/clinics';
import { jsonRequest } from '../support/request';
import { adminCookieHeader, cookieHeaderFor } from '../support/session';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

// Quarta-feira distante: sempre futura para o relógio do servidor.
const DAY = '2035-10-24';
const ADMIN = adminCookieHeader(CLINIC_A_ID);

const data = async <T>(response: Response): Promise<T> => {
  const body = (await response.json()) as { data: T; error: string | null };
  if (body.error) throw new Error(body.error);
  return body.data;
};

describe('Feature: busca por paciente e sugestão de horário na Agenda (DEV-269)', () => {
  let anaId: string;
  let brunoId: string;
  let patientId: string;

  const create = async (
    handler: typeof createPatient | typeof createProfessional | typeof book,
    path: string,
    body: Record<string, unknown>,
  ) =>
    (
      await data<{ id: string }>(
        await handler(jsonRequest(path, 'POST', body, ADMIN)),
      )
    ).id;

  afterAll(() => vi.unstubAllEnvs());
  beforeAll(async () => {
    vi.stubEnv('APP_TIMEZONE', 'America/Sao_Paulo');
    await ensureTestClinics();
    const professional = (fullName: string, email: string) =>
      create(createProfessional, '/api/professionals', {
        fullName,
        email,
        phone: '11999990000',
        councilId: null,
        specialty: null,
      });
    anaId = await professional('Ana Sintética', 'ana.sugestao@example.com');
    brunoId = await professional(
      'Bruno Sintético',
      'bruno.sugestao@example.com',
    );
    patientId = await create(createPatient, '/api/patients', {
      fullName: 'Paciente Busca',
      email: 'busca.agenda@example.com',
      phone: '11999990000',
    });
    for (const [hour, professionalId] of [
      ['13', anaId],
      ['15', brunoId],
    ]) {
      await create(book, '/api/appointments', {
        patientId,
        professionalId,
        startsAt: `${DAY}T${hour}:00:00.000Z`,
        endsAt: `${DAY}T${hour}:30:00.000Z`,
        procedure: `Troca das ${hour}`,
        priceCents: 15000,
      });
    }
    const { scheduleAvailability } = await getRepositories(
      clinicScope(CLINIC_A_ID),
    );
    await scheduleAvailability.replaceProfessionalHours(anaId, [
      { weekday: 3, startMinute: 14 * 60, endMinute: 17 * 60 },
    ]);
  });

  const professionalCookie = (professionalId: string | null) =>
    cookieHeaderFor(
      'profissional',
      'profissional@example.com',
      CLINIC_A_ID,
      professionalId,
    );

  describe('GET /api/appointments/by-patient', () => {
    const search = async (headers: Record<string, string>, query?: string) =>
      byPatient(
        jsonRequest(
          `/api/appointments/by-patient${query ?? `?patientId=${patientId}`}`,
          'GET',
          undefined,
          headers,
        ),
      );
    const upcoming = async (headers: Record<string, string>) => {
      const found = await data<{
        upcoming: { procedure: string; patientName: string }[];
        recent: unknown[];
      }>(await search(headers));
      expect(found.recent).toEqual([]);
      return found.upcoming.map((a) => a.procedure);
    };

    it('Dado admin ou atendente, Então todas as consultas do paciente, em ordem', async () => {
      const all = ['Troca das 13', 'Troca das 15'];
      expect(await upcoming(ADMIN)).toEqual(all);
      expect(
        await upcoming(
          cookieHeaderFor('atendente', 'atendente@example.com', CLINIC_A_ID),
        ),
      ).toEqual(all);
    });

    it('Dado o Profissional, Então só a própria agenda; sem vínculo, nada', async () => {
      expect(await upcoming(professionalCookie(brunoId))).toEqual([
        'Troca das 15',
      ]);
      expect(await upcoming(professionalCookie(null))).toEqual([]);
    });

    it('Dada outra empresa, Então listas vazias, sem dizer que o paciente existe', async () => {
      const response = await search(adminCookieHeader(CLINIC_B_ID));
      expect(response.status).toBe(200);
      expect(await data(response)).toEqual({ upcoming: [], recent: [] });
    });

    it('Sem paciente responde 400; sem sessão, 401', async () => {
      expect((await search(ADMIN, '')).status).toBe(400);
      expect((await search({ cookie: '' })).status).toBe(401);
    });
  });

  describe('POST /api/patients/search', () => {
    const search = (headers: Record<string, string>, body: unknown) =>
      searchPatients(
        jsonRequest('/api/patients/search', 'POST', body, headers),
      );

    it('Dado o termo no corpo, Então acha o paciente da própria empresa e nada em outra', async () => {
      const found = await data<{ id: string }[]>(
        await search(ADMIN, { search: 'Paciente Busca' }),
      );
      expect(found.map((p) => p.id)).toEqual([patientId]);
      expect(
        await data(
          await search(adminCookieHeader(CLINIC_B_ID), {
            search: 'Paciente Busca',
          }),
        ),
      ).toEqual([]);
    });

    it('Termo curto responde 400; sem sessão, 401', async () => {
      expect((await search(ADMIN, { search: 'P' })).status).toBe(400);
      expect(
        (await search({ cookie: '' }, { search: 'Paciente Busca' })).status,
      ).toBe(401);
    });
  });

  describe('GET /api/appointments/next-slot', () => {
    const suggest = (headers: Record<string, string>, query: string) =>
      nextSlot(
        jsonRequest(
          `/api/appointments/next-slot?${query}`,
          'GET',
          undefined,
          headers,
        ),
      );
    const startsAt = async (headers: Record<string, string>, query: string) =>
      (await data<{ startsAt: string | null }>(await suggest(headers, query)))
        .startsAt;
    const base = `date=${DAY}&durationMinutes=60`;

    it('Dado o dia, Então a abertura da grade; com profissional, a janela dele', async () => {
      expect(await startsAt(ADMIN, base)).toBe(`${DAY}T11:00:00.000Z`);
      expect(await startsAt(ADMIN, `${base}&professionalId=${anaId}`)).toBe(
        `${DAY}T17:00:00.000Z`,
      );
    });

    it('Dado um domingo, Então só avança para o próximo dia útil quando pedido', async () => {
      const sunday = 'date=2035-10-21&durationMinutes=60';
      expect(await startsAt(ADMIN, sunday)).toBeNull();
      expect(await startsAt(ADMIN, `${sunday}&advance=1`)).toBe(
        '2035-10-22T11:00:00.000Z',
      );
    });

    it('Dado o Profissional, Então vale o horário dele, mesmo pedindo outro; sem vínculo, a grade', async () => {
      const asked = `${base}&professionalId=${brunoId}`;
      expect(await startsAt(professionalCookie(anaId), asked)).toBe(
        `${DAY}T17:00:00.000Z`,
      );
      expect(await startsAt(professionalCookie(null), asked)).toBe(
        `${DAY}T11:00:00.000Z`,
      );
    });

    it.each([
      'durationMinutes=60',
      `date=2035-02-31&durationMinutes=60`,
      `date=${DAY}&durationMinutes=0`,
      `date=${DAY}&durationMinutes=1441`,
      `${base}&advance=sim`,
    ])('Dados parâmetros inválidos (%s), Então 400', async (query) => {
      expect((await suggest(ADMIN, query)).status).toBe(400);
    });

    it('Sem sessão responde 401', async () => {
      expect((await suggest({ cookie: '' }, base)).status).toBe(401);
    });
  });
});
