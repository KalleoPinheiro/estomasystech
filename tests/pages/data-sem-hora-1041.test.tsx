// @vitest-environment jsdom

import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithToast } from '@/../tests/support/render-with-toast';
import { ExpiryBanner } from '@/app/(staff)/materiais/expiry-banner';
import { ConditionsSection } from '@/app/(staff)/pacientes/[id]/conditions-section';
import type { ConditionDto } from '@/lib/dto';
import { formatDate } from '@/lib/format';
import { homonymPatientIds, listPatientName } from '@/lib/patient-name';

vi.mock(
  '@/app/(staff)/pacientes/[id]/actions/prontuario',
  async () => (await import('../support/ficha-actions-via-fetch')).prontuario,
);

/**
 * Data sem hora (#1041): o formulário manda `AAAA-MM-DD`, que vira meia-noite
 * UTC. Em São Paulo (UTC-3) esse instante ainda é o dia anterior, então
 * `formatDate` mostraria 31/07 para quem digitou 01/08. Estas telas usam
 * `formatCivilDate` (ADR-073), que lê o dia gravado sem fuso.
 */
const MEIA_NOITE_UTC = '2026-08-01T00:00:00.000Z';

beforeEach(() => {
  vi.stubEnv('APP_TIMEZONE', 'America/Sao_Paulo');
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('Feature: data sem hora não volta um dia (#1041)', () => {
  it('Dado o fuso da clínica em São Paulo, Então formatDate desloca a meia-noite UTC (o erro que estas telas evitam)', () => {
    expect(formatDate(MEIA_NOITE_UTC)).toBe('31/07/2026');
  });

  it('Dado condição com início digitado 01/08, Quando listar, Então mostra desde 01/08/2026', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ success: true, data: [], error: null }),
            { status: 200 },
          ),
      ),
    );
    const condition: ConditionDto = {
      id: 'cond-1',
      patientId: 'pac-1',
      kind: 'wound',
      title: 'Úlcera perna E',
      stomaType: null,
      startedAt: MEIA_NOITE_UTC,
      notes: null,
      status: 'active',
      createdAt: '2026-08-02T15:00:00.000Z',
    };
    renderWithToast(
      <ConditionsSection
        patientId="pac-1"
        conditions={[condition]}
        error={null}
        isLoading={false}
        onChanged={() => undefined}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByText(/desde 01\/08\/2026/)).toBeTruthy();
    expect(screen.queryByText(/31\/07\/2026/)).toBeNull();
  });

  it('Dado homônimos nascidos em 01/08, Quando montar o rótulo, Então mostra nasc. 01/08/2026', () => {
    const a = {
      patientId: 'a',
      patientName: 'Maria Souza Lima',
      patientBirthDate: MEIA_NOITE_UTC,
    };
    const b = { ...a, patientId: 'b', patientName: 'Maria Santos Lima' };
    const homonyms = homonymPatientIds([a, b]);
    expect(listPatientName(a, homonyms)).toBe(
      'Maria S. Lima · nasc. 01/08/2026',
    );
  });

  it('Dado lote com validade 01/08, Quando avisar o vencimento, Então mostra 01/08/2026', () => {
    render(
      <ExpiryBanner
        batches={[
          {
            batchId: 'l1',
            supplyId: 's1',
            supplyName: 'Alginato',
            label: null,
            expiresAt: MEIA_NOITE_UTC,
            remaining: 3,
            isExpired: false,
          },
        ]}
      />,
    );
    expect(screen.getByText(/Alginato — 01\/08\/2026/)).toBeTruthy();
  });

  it('Dado o código, Então nenhuma data sem hora passa por formatDate', () => {
    const DATE_ONLY =
      /formatDate\([^)]*(startedAt|birthDate|BirthDate|b\.expiresAt)\b/;
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) return walk(full);
        return /\.(ts|tsx)$/.test(name) ? [full] : [];
      });
    const offenders = ['src/app', 'src/lib', 'src/components']
      .flatMap(walk)
      .filter((file) => DATE_ONLY.test(readFileSync(file, 'utf8')));
    expect(offenders).toEqual([]);
  });
});
