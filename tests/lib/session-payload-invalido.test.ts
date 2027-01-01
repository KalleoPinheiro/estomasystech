import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { USER_ROLES, verifySessionToken } from '@/lib/auth/session';

const SECRET = 'segredo-de-teste';
const NOW = 1_800_000_000_000;

const VALID = {
  exp: NOW + 60_000,
  sub: 'ana@x.com',
  aid: 'conta-ana',
  role: 'atendente',
  clinicId: 'c1',
  professionalId: 'p1',
  sv: 3,
};

/** Assinatura sempre correta: o que está em teste é a leitura do conteúdo. */
function verifyRaw(text: string) {
  const payload = Buffer.from(text).toString('base64url');
  const signature = createHmac('sha256', SECRET).update(payload).digest('hex');
  return verifySessionToken(SECRET, `${payload}.${signature}`, NOW);
}

const verify = (changes: Record<string, unknown>) =>
  verifyRaw(JSON.stringify({ ...VALID, ...changes }));

describe('Feature: conteúdo do token de sessão falha fechado (#815)', () => {
  it('Dado conteúdo válido, Quando ler, Então devolve todos os campos', () => {
    expect(verify({})).toEqual({
      expiresAtMs: NOW + 60_000,
      subject: 'ana@x.com',
      accountId: 'conta-ana',
      role: 'atendente',
      clinicId: 'c1',
      professionalId: 'p1',
      sessionVersion: 3,
    });
  });

  it.each(USER_ROLES)('Dado o papel %s, Quando ler, Então aceita', (role) => {
    expect(verify({ role })?.role).toBe(role);
  });

  it.each([
    ['nulos', { clinicId: null, professionalId: null, sv: null }],
    [
      'ausentes',
      { clinicId: undefined, professionalId: undefined, sv: undefined },
    ],
  ])(
    'Dado campos opcionais %s, Quando ler, Então viram nulo e versão 0',
    (_label, changes) => {
      expect(verify(changes)).toMatchObject({
        clinicId: null,
        professionalId: null,
        sessionVersion: 0,
      });
    },
  );

  it.each([
    ['exp ausente', { exp: undefined }],
    ['exp em texto', { exp: String(NOW + 60_000) }],
    ['exp nulo', { exp: null }],
    ['exp vencido', { exp: NOW - 1 }],
    ['exp igual a agora', { exp: NOW }],
    ['sub ausente', { sub: undefined }],
    ['sub numérico', { sub: 1 }],
    ['papel ausente', { role: undefined }],
    ['papel desconhecido', { role: 'root' }],
    ['papel com outra caixa', { role: 'Atendente' }],
    ['papel em lista', { role: ['super_admin'] }],
    ['clinicId numérico', { clinicId: 1 }],
    ['clinicId falso', { clinicId: false }],
    ['clinicId objeto', { clinicId: {} }],
    ['professionalId numérico', { professionalId: 0 }],
    ['professionalId lista', { professionalId: ['p1'] }],
    ['sv negativo', { sv: -1 }],
    ['sv fracionário', { sv: 0.5 }],
    ['sv em texto', { sv: '0' }],
    ['sv falso', { sv: false }],
    ['sv acima do inteiro seguro', { sv: 2 ** 53 }],
  ])('Dado %s, Quando ler, Então recusa a sessão', (_label, changes) => {
    expect(verify(changes)).toBeNull();
  });

  it.each(['null', '1', '"texto"', '[]', '{}', '', '{"exp":'])(
    'Dado conteúdo assinado %j, Quando ler, Então recusa sem lançar erro',
    (text) => {
      expect(verifyRaw(text)).toBeNull();
    },
  );
});
