import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sessionActor } from '@/lib/audit-actor';
import {
  accountSessionToken,
  createSessionToken,
  SESSION_TTL_MS,
  verifySessionToken,
} from '@/lib/auth/session';

const SECRET = 'segredo-de-teste';
const ACCOUNT = {
  id: 'conta-1',
  email: 'ana@clinica.test',
  role: 'atendente' as const,
  clinicId: 'c1',
  professionalId: null,
};

/** Todo `.ts`/`.tsx` de `src`, com o caminho. */
function sources(dir = 'src'): { path: string; text: string }[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name)
      ? [{ path, text: readFileSync(path, 'utf8') }]
      : [];
  });
}

describe('Feature: a sessão leva o id da conta (DEV-262, ADR-112)', () => {
  it('Dado o token de uma conta, Quando verificar, Então traz o id, o e-mail e a validade padrão', () => {
    const before = Date.now();
    const session = verifySessionToken(
      SECRET,
      accountSessionToken(SECRET, ACCOUNT, 4),
    );

    expect(session).toMatchObject({
      accountId: 'conta-1',
      subject: 'ana@clinica.test',
      role: 'atendente',
      clinicId: 'c1',
      professionalId: null,
      sessionVersion: 4,
    });
    expect(session?.expiresAtMs).toBeGreaterThanOrEqual(
      before + SESSION_TTL_MS,
    );
  });

  it.each([undefined, ''])(
    'Dado token sem id da conta (%j, cookie anterior), Quando verificar, Então é recusado e a pessoa entra de novo',
    (accountId) => {
      const token = createSessionToken(
        SECRET,
        Date.now() + 60_000,
        'ana@clinica.test',
        'atendente',
        'c1',
        null,
        0,
        accountId,
      );

      expect(verifySessionToken(SECRET, token)).toBeNull();
    },
  );

  it('O ator da trilha é o id da conta, nunca o e-mail da sessão', () => {
    expect(sessionActor({ role: 'atendente', accountId: 'conta-1' })).toEqual({
      actorRole: 'atendente',
      actorId: 'conta-1',
    });
  });

  it('Nenhum ponto do código grava o e-mail da sessão como ator ou recurso da trilha', () => {
    const offenders = sources().filter(({ text }) =>
      /(actorId|resourceId):[^,\n]*(\.subject|\.email|[eE]mail\b)/.test(text),
    );

    expect(offenders.map(({ path }) => path)).toEqual([]);
  });
});
