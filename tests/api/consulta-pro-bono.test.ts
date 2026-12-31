import { beforeAll, describe, expect, it } from 'vitest';
import {
  type CollectionPath,
  collectionRoute,
  itemRoute,
} from '../support/api-routes';
import { ensureTestClinics } from '../support/clinics';
import { linkAllPortalAccounts } from '../support/portal-account';
import { jsonRequest } from '../support/request';
import { adminCookieHeader, cookieHeaderFor } from '../support/session';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

interface Envelope<T> {
  success: boolean;
  data: T;
  error: string | null;
}

interface ProductionRow {
  professionalId: string | null;
  count: number;
  totalCents: number;
  releasedCommissionCents: number | null;
  pendingCommissionCents: number | null;
}

// Mês exclusivo deste arquivo (a base PGlite é compartilhada entre testes).
const PERIOD = '2023-08';
const PRO_BONO_EMAIL = 'pro-bono@example.com';

const post = async <T>(path: CollectionPath, body: unknown): Promise<T> => {
  const route = await collectionRoute(path);
  const response = await route.POST(jsonRequest(`/api${path}`, 'POST', body));
  const parsed = (await response.json()) as Envelope<T>;
  expect(parsed.error).toBeNull();
  return parsed.data;
};

const complete = async (id: string, followUpInDays: number | null = null) => {
  const route = await itemRoute('/appointments');
  const response = await route.PATCH(
    jsonRequest(`/api/appointments/${id}`, 'PATCH', {
      action: 'complete',
      followUpInDays,
    }),
    { params: Promise.resolve({ id }) },
  );
  return {
    status: response.status,
    body: (await response.json()) as Envelope<{ status: string } | null>,
  };
};

const invoicesOf = async (patientId: string) => {
  const route = await import('@/app/api/invoices/route');
  const response = await route.GET(
    jsonRequest(`/api/invoices?patientId=${patientId}`, 'GET'),
  );
  return (
    (await response.json()) as Envelope<
      Array<{ amountCents: number; status: string }>
    >
  ).data;
};

const followUpsOf = async (patientId: string) => {
  const route = await import('@/app/api/follow-ups/route');
  const response = await route.GET(jsonRequest('/api/follow-ups', 'GET'));
  const body = (await response.json()) as Envelope<
    Array<{ patientId: string }>
  >;
  return body.data.filter((item) => item.patientId === patientId);
};

describe('Feature: consulta pro bono conclui sem fatura (DEV-257)', () => {
  let proBonoPatientId: string;
  let paidPatientId: string;
  let percentageId: string;
  let fixedId: string;

  const schedule = async (
    patientId: string,
    professionalId: string,
    day: string,
    priceCents: number,
  ) =>
    (
      await post<{ id: string }>('/appointments', {
        patientId,
        professionalId,
        procedure: 'Curativo pro bono',
        priceCents,
        startsAt: `${PERIOD}-${day}T12:00:00.000Z`,
        endsAt: `${PERIOD}-${day}T13:00:00.000Z`,
      })
    ).id;

  beforeAll(async () => {
    await ensureTestClinics();
    const patient = (fullName: string, email: string) =>
      post<{ id: string }>('/patients', {
        fullName,
        email,
        phone: '11999990000',
      });
    proBonoPatientId = (await patient('Paciente Pro Bono', PRO_BONO_EMAIL)).id;
    paidPatientId = (await patient('Paciente Pagante', 'pagante@example.com'))
      .id;
    percentageId = (
      await post<{ id: string }>('/professionals', {
        fullName: 'Profissional Percentual',
        commissionPct: 40,
      })
    ).id;
    fixedId = (
      await post<{ id: string }>('/professionals', {
        fullName: 'Profissional Valor Fixo',
        commissionType: 'fixed',
        commissionFixedCents: 5000,
      })
    ).id;
  });

  it('Dado consulta de valor zero, Quando concluir, Então fica concluída, programa o retorno e não gera fatura', async () => {
    const id = await schedule(proBonoPatientId, percentageId, '07', 0);

    const { status, body } = await complete(id, 15);

    expect(body.error).toBeNull();
    expect(status).toBe(200);
    expect(body.data?.status).toBe('completed');
    expect(await invoicesOf(proBonoPatientId)).toEqual([]);
    expect(await followUpsOf(proBonoPatientId)).toHaveLength(1);
  });

  it('Dado consulta de valor zero já concluída, Quando concluir de novo, Então segue sem fatura e sem retorno duplicado', async () => {
    const id = await schedule(proBonoPatientId, fixedId, '08', 0);
    await complete(id, 15);
    const followUpsBefore = (await followUpsOf(proBonoPatientId)).length;

    const again = await complete(id, 15);

    expect(again.status).toBe(200);
    expect(await invoicesOf(proBonoPatientId)).toEqual([]);
    expect(await followUpsOf(proBonoPatientId)).toHaveLength(followUpsBefore);
  });

  it('Dado consulta com valor, Quando concluir, Então a fatura pendente continua sendo gerada', async () => {
    const id = await schedule(paidPatientId, percentageId, '09', 15000);

    expect((await complete(id)).status).toBe(200);

    expect(await invoicesOf(paidPatientId)).toMatchObject([
      { amountCents: 15000, status: 'pending' },
    ]);
  });

  it('Dado o mês com pro bono e consulta paga, Quando abrir o relatório, Então conta a sessão pro bono com receita zero', async () => {
    const route = await import('@/app/api/reports/route');
    const response = await route.GET(
      jsonRequest(`/api/reports?month=${PERIOD}`, 'GET'),
    );
    const { data } = (await response.json()) as Envelope<{
      byStatus: { completed: number };
      revenueByProcedure: Array<{
        procedure: string;
        count: number;
        totalCents: number;
      }>;
      productionByProfessional: ProductionRow[];
    }>;

    expect(response.status).toBe(200);
    expect(data.byStatus.completed).toBe(3);
    expect(
      data.revenueByProcedure.find((r) => r.procedure === 'Curativo pro bono'),
    ).toMatchObject({ count: 3, totalCents: 15000 });
    const rowOf = (id: string) =>
      data.productionByProfessional.find((r) => r.professionalId === id);
    // Percentual: a pro bono vale zero; a paga (R$ 150) aguarda o recebimento
    // ou já foi liberada pelo prazo de inadimplência.
    const percentage = rowOf(percentageId);
    expect(percentage).toMatchObject({ count: 2, totalCents: 15000 });
    expect(
      (percentage?.releasedCommissionCents ?? 0) +
        (percentage?.pendingCommissionCents ?? 0),
    ).toBe(6000);
    // Valor fixo: a sessão conta, mas a cortesia não gera repasse (FIN-RN-05).
    expect(rowOf(fixedId)).toMatchObject({
      count: 1,
      totalCents: 0,
      releasedCommissionCents: 0,
      pendingCommissionCents: 0,
    });
  });

  it('Dado sessão pro bono no mês, Quando abrir os repasses e o resumo de faturas, Então o valor fixo não tem nada a receber', async () => {
    const payouts = await import('@/app/api/commission-payouts/route');
    const summary = await import('@/app/api/invoices/summary/route');

    const payoutsResponse = await payouts.GET(
      jsonRequest(
        `/api/commission-payouts?month=${PERIOD}`,
        'GET',
        undefined,
        adminCookieHeader(),
      ),
    );
    const { data } = (await payoutsResponse.json()) as Envelope<{
      rows: Array<{ professionalId: string; payableCents: number }>;
    }>;
    const summaryResponse = await summary.GET(
      jsonRequest('/api/invoices/summary', 'GET'),
    );

    expect(payoutsResponse.status).toBe(200);
    expect(
      data.rows.find((r) => r.professionalId === fixedId)?.payableCents,
    ).toBe(0);
    expect(summaryResponse.status).toBe(200);
  });

  // Decisão do dono (2026-12-31): o plano consome a sessão também na pro bono.
  it('Dado plano de acompanhamento com saldo, Quando concluir consulta de valor zero do procedimento, Então consome uma sessão do plano e não gera fatura da consulta', async () => {
    const patient = await post<{ id: string }>('/patients', {
      fullName: 'Paciente do Plano',
      email: 'plano-pro-bono@example.com',
      phone: '11999990000',
    });
    const procedure = await post<{ id: string }>('/procedures', {
      name: 'Curativo do plano pro bono',
      priceCents: 15000,
      durationMinutes: 60,
    });
    await post('/packages', {
      patientId: patient.id,
      procedureId: procedure.id,
      totalSessions: 5,
      priceCents: 50000,
    });
    const invoicesBefore = await invoicesOf(patient.id);
    const appointment = await post<{ id: string }>('/appointments', {
      patientId: patient.id,
      professionalId: fixedId,
      procedureId: procedure.id,
      procedure: 'Curativo do plano pro bono',
      priceCents: 0,
      // Outro mês: não entra na contagem do relatório deste arquivo.
      startsAt: '2023-09-12T12:00:00.000Z',
      endsAt: '2023-09-12T13:00:00.000Z',
    });

    expect((await complete(appointment.id)).status).toBe(200);
    // Repetir a conclusão não consome outra sessão.
    expect((await complete(appointment.id)).status).toBe(200);

    const packages = await import('@/app/api/packages/route');
    const response = await packages.GET(
      jsonRequest(`/api/packages?patientId=${patient.id}`, 'GET'),
    );
    const { data } = (await response.json()) as Envelope<
      Array<{ totalSessions: number; usedSessions: number }>
    >;
    expect(data).toMatchObject([{ totalSessions: 5, usedSessions: 1 }]);
    expect(await invoicesOf(patient.id)).toEqual(invoicesBefore);
  });

  it('Dado paciente só com consultas pro bono, Quando abrir o portal, Então vê as consultas e nenhuma fatura', async () => {
    await linkAllPortalAccounts();
    const route = await import('@/app/api/portal/patient/route');
    const response = await route.GET(
      jsonRequest(
        '/api/portal/patient',
        'GET',
        undefined,
        cookieHeaderFor('patient', PRO_BONO_EMAIL),
      ),
    );
    const { data } = (await response.json()) as Envelope<{
      invoices: unknown[];
    }>;

    expect(response.status).toBe(200);
    expect(data.invoices).toEqual([]);
  });
});
