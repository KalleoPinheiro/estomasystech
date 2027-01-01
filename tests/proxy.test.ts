import { NextRequest, type NextResponse } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserRole } from '@/lib/auth/session';
import { tokenWithAccount as createSessionToken } from './support/session';

/**
 * Revogação de conta desativada tem teste próprio (proxy-revocation) e exige
 * banco — aqui fica neutra para os cenários de política da borda.
 */
vi.mock('@/lib/auth/staff-revocation', () => ({
  isSessionRevoked: vi.fn().mockResolvedValue(false),
}));

// O limite de /api é contado no Postgres (issue #77) — PGlite na suíte.
process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

const SECRET = 'segredo-do-proxy-em-teste';

const AUTH_ENV_KEYS = [
  'AUTH_SECRET',
  'AUTH_PASSWORD',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'APP_URL',
  'GOOGLE_ALLOWED_EMAILS',
  'API_RATE_LIMIT_MAX',
  'ESTOMASYSTECH_ALLOW_OPEN_MODE',
] as const;

/**
 * O proxy lê API_RATE_LIMIT_MAX na carga do módulo e mantém o estado do rate
 * limiter em memória — cada teste importa o módulo do zero para não herdar
 * contagem nem limite de outro cenário.
 */
async function loadProxy() {
  vi.resetModules();
  return (await import('@/proxy')).proxy;
}

const request = (path: string, cookie?: string, ip = '10.0.0.1'): NextRequest =>
  new NextRequest(`http://localhost${path}`, {
    headers: {
      'x-forwarded-for': ip,
      ...(cookie ? { cookie } : {}),
    },
  });

const sessionCookie = (role: UserRole, subject = 'maria@clinica.com'): string =>
  `estomasystech_session=${createSessionToken(SECRET, Date.now() + 3_600_000, subject, role)}`;

const isNext = (response: NextResponse): boolean =>
  response.headers.get('x-middleware-next') === '1';

const body = async (response: NextResponse) =>
  (await response.json()) as { success: boolean; data: null; error: string };

describe('Feature: Proxy (camada 1 de autorização, antigo middleware)', () => {
  const saved: Record<string, string | undefined> = {};

  beforeEach(async () => {
    // Contador compartilhado vive no banco: zera entre cenários, como o
    // loadProxy() zera o módulo.
    const { getDb } = await import('@/infrastructure/persistence/drizzle/db');
    const { rateLimitWindows } = await import(
      '@/infrastructure/persistence/drizzle/schema'
    );
    await (await getDb()).delete(rateLimitWindows);
    for (const key of AUTH_ENV_KEYS) {
      saved[key] = process.env[key];
      delete process.env[key];
    }
    process.env.AUTH_SECRET = SECRET;
    process.env.AUTH_PASSWORD = 'senha-mestra-de-teste';
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    for (const key of AUTH_ENV_KEYS) {
      if (saved[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = saved[key];
      }
    }
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  describe('Cenário: rate limit por IP nas rotas de API', () => {
    it('Dado o limite estourado no mesmo IP, Quando chama /api, Então responde 429', async () => {
      process.env.API_RATE_LIMIT_MAX = '2';
      const proxy = await loadProxy();
      const cookie = sessionCookie('company_admin');

      expect((await proxy(request('/api/patients', cookie))).status).not.toBe(
        429,
      );
      expect((await proxy(request('/api/patients', cookie))).status).not.toBe(
        429,
      );
      const blocked = await proxy(request('/api/patients', cookie));

      expect(blocked.status).toBe(429);
      expect((await body(blocked)).error).toMatch(/Limite de requisições/);
    });

    it('Dado outro IP, Quando o primeiro estourou o limite anônimo, Então não é afetado', async () => {
      process.env.API_RATE_LIMIT_MAX = '1';
      const proxy = await loadProxy();

      await proxy(request('/api/patients', undefined, '10.0.0.1'));
      expect(
        (await proxy(request('/api/patients', undefined, '10.0.0.1'))).status,
      ).toBe(429);
      expect(
        (await proxy(request('/api/patients', undefined, '10.0.0.2'))).status,
      ).toBe(401);
    });

    it('C24 contas diferentes no mesmo IP têm baldes separados', async () => {
      process.env.API_RATE_LIMIT_MAX = '1';
      const proxy = await loadProxy();
      const recepcao = sessionCookie('atendente', 'recepcao@clinica.com');
      const consultorio = sessionCookie('profissional', 'dra@clinica.com');

      expect(
        isNext(await proxy(request('/api/appointments', recepcao, '10.0.0.9'))),
      ).toBe(true);
      expect(
        (await proxy(request('/api/appointments', recepcao, '10.0.0.9')))
          .status,
      ).toBe(429);
      expect(
        isNext(
          await proxy(request('/api/appointments', consultorio, '10.0.0.9')),
        ),
      ).toBe(true);
    });

    it('C25 anônimos do mesmo IP dividem o balde', async () => {
      process.env.API_RATE_LIMIT_MAX = '1';
      const proxy = await loadProxy();

      expect(
        (await proxy(request('/api/auth/providers', undefined, '10.0.0.7')))
          .status,
      ).not.toBe(429);
      const blocked = await proxy(
        request('/api/auth/providers', undefined, '10.0.0.7'),
      );

      expect(blocked.status).toBe(429);
    });

    it('Dado o limite estourado, Quando a rota é de página, Então não aplica rate limit', async () => {
      process.env.API_RATE_LIMIT_MAX = '1';
      const proxy = await loadProxy();
      const cookie = sessionCookie('company_admin');

      await proxy(request('/api/patients', cookie));
      expect(isNext(await proxy(request('/agenda', cookie)))).toBe(true);
    });
  });

  describe('Cenário: caminhos públicos', () => {
    it.each([
      '/login',
      '/api/auth/login',
      '/api/reminders/run',
      '/api/retention/run',
    ])('Dado %s sem sessão, Então passa direto', async (path) => {
      const proxy = await loadProxy();

      expect(isNext(await proxy(request(path)))).toBe(true);
    });
  });

  describe('Cenário: segundo fator do super_admin (B2)', () => {
    it.each(['/api/auth/mfa/enroll', '/api/auth/mfa/verify'])(
      'Dado %s, Então as rotas de segundo fator são públicas: passam sem sessão e com qualquer sessão',
      async (path) => {
        const proxy = await loadProxy();

        expect(isNext(await proxy(request(path)))).toBe(true);
        for (const role of [
          'super_admin',
          'company_admin',
          'atendente',
          'profissional',
          'patient',
          'partner',
        ] as const) {
          expect(isNext(await proxy(request(path, sessionCookie(role))))).toBe(
            true,
          );
        }
      },
    );
  });

  describe('Cenário: autenticação não configurada', () => {
    it('Dado produção sem autenticação, Então responde 503 e não deixa passar', async () => {
      delete process.env.AUTH_SECRET;
      delete process.env.AUTH_PASSWORD;
      vi.stubEnv('NODE_ENV', 'production');
      const proxy = await loadProxy();

      const response = await proxy(request('/api/patients'));

      expect(response.status).toBe(503);
      expect((await body(response)).error).toMatch(
        /Autenticação não configurada/,
      );
    });

    it('Dado desenvolvimento sem autenticação e sem o opt-in, Então responde 503 (fail-closed)', async () => {
      delete process.env.AUTH_SECRET;
      delete process.env.AUTH_PASSWORD;
      vi.stubEnv('NODE_ENV', 'development');
      const proxy = await loadProxy();

      expect((await proxy(request('/api/patients'))).status).toBe(503);
      expect((await proxy(request('/agenda'))).status).toBe(503);
    });

    it('Dado ESTOMASYSTECH_ALLOW_OPEN_MODE=true (variável removida, #327), Então segue 503 sem AUTH_SECRET', async () => {
      delete process.env.AUTH_SECRET;
      delete process.env.AUTH_PASSWORD;
      vi.stubEnv('NODE_ENV', 'development');
      process.env.ESTOMASYSTECH_ALLOW_OPEN_MODE = 'true';
      const proxy = await loadProxy();

      expect((await proxy(request('/api/patients'))).status).toBe(503);
      expect((await proxy(request('/agenda'))).status).toBe(503);
    });
  });

  describe('Cenário: requisição sem sessão válida', () => {
    it('Dada rota de API sem cookie, Então responde 401 em JSON', async () => {
      const proxy = await loadProxy();

      const response = await proxy(request('/api/patients'));

      expect(response.status).toBe(401);
      expect((await body(response)).error).toBe('Não autenticado');
    });

    it('Dada rota de API com cookie assinado por outro segredo, Então responde 401', async () => {
      const proxy = await loadProxy();
      const forjado = `estomasystech_session=${createSessionToken('outro-segredo', Date.now() + 3_600_000)}`;

      expect((await proxy(request('/api/patients', forjado))).status).toBe(401);
    });

    it('Dada rota de API com sessão expirada, Então responde 401', async () => {
      const proxy = await loadProxy();
      const expirado = `estomasystech_session=${createSessionToken(SECRET, Date.now() - 1_000)}`;

      expect((await proxy(request('/api/patients', expirado))).status).toBe(
        401,
      );
    });

    it('Dada uma página sem cookie, Então redireciona para /login com a rota em next, sem aviso de expiração (#207)', async () => {
      const proxy = await loadProxy();

      const response = await proxy(request('/agenda'));

      expect(response.status).toBe(307);
      expect(response.headers.get('location')).toBe(
        'http://localhost/login?next=%2Fagenda',
      );
    });

    it('Dada uma página com cookie expirado, Então redireciona para /login com session_expired e a rota com query em next (#207)', async () => {
      const proxy = await loadProxy();
      const expirado = `estomasystech_session=${createSessionToken(SECRET, Date.now() - 1_000)}`;

      const response = await proxy(
        request('/pacientes/p-1?aba=evolucoes', expirado),
      );

      expect(response.status).toBe(307);
      const location = new URL(response.headers.get('location') ?? '');
      expect(location.pathname).toBe('/login');
      expect(location.searchParams.get('error')).toBe('session_expired');
      expect(location.searchParams.get('next')).toBe(
        '/pacientes/p-1?aba=evolucoes',
      );
    });

    it('Dada a raiz sem cookie, Então vai a /login sem next (destino padrão já é /)', async () => {
      const proxy = await loadProxy();

      const response = await proxy(request('/'));

      expect(response.headers.get('location')).toBe('http://localhost/login');
    });

    it('Dada uma página com caminho que normaliza para outro host, Então o next é descartado (open redirect, #207)', async () => {
      const proxy = await loadProxy();

      const response = await proxy(request('/.//evil.example'));

      expect(response.headers.get('location')).toBe('http://localhost/login');
    });
  });

  describe('Cenário: autorização por papel', () => {
    it('Dada sessão admin, Então acessa rota de equipe e portal', async () => {
      const proxy = await loadProxy();
      const cookie = sessionCookie('company_admin');

      expect(isNext(await proxy(request('/api/patients', cookie)))).toBe(true);
      expect(isNext(await proxy(request('/agenda', cookie)))).toBe(true);
      expect(isNext(await proxy(request('/api/portal/me', cookie)))).toBe(true);
    });

    it.each(['patient', 'partner'] as const)(
      'Dada sessão %s numa rota de API da equipe, Então responde 403',
      async (role) => {
        const proxy = await loadProxy();

        const response = await proxy(
          request('/api/patients', sessionCookie(role)),
        );

        expect(response.status).toBe(403);
        expect((await body(response)).error).toBe(
          'Acesso restrito à equipe da clínica',
        );
      },
    );

    it('C40 staff sem acesso à família recebe mensagem de papel', async () => {
      const proxy = await loadProxy();

      const response = await proxy(
        request('/api/invoices', sessionCookie('atendente')),
      );

      expect(response.status).toBe(403);
      expect((await body(response)).error).toBe(
        'Seu papel não tem acesso a este recurso',
      );
    });

    it('Dada sessão de atendente no export LGPD, Então responde 403 na borda (#185)', async () => {
      const proxy = await loadProxy();

      const response = await proxy(
        request('/api/patients/abc/export', sessionCookie('atendente')),
      );

      expect(response.status).toBe(403);
      expect((await body(response)).data).toBeNull();
    });

    it('Dado cookie de sessão vencido ou ausente, Quando POST /api/auth/logout, Então o proxy deixa passar (#718)', async () => {
      const proxy = await loadProxy();

      for (const cookie of [undefined, 'sessao-vencida-ou-invalida']) {
        const response = await proxy(
          request('/api/auth/logout', cookie, '10.0.0.77'),
        );

        expect(isNext(response)).toBe(true);
        expect(response.status).not.toBe(401);
      }
    });

    it('Dada sessão de paciente numa página da equipe, Então redireciona para /portal', async () => {
      const proxy = await loadProxy();

      const response = await proxy(
        request('/agenda', sessionCookie('patient')),
      );

      expect(response.status).toBe(307);
      expect(response.headers.get('location')).toBe('http://localhost/portal');
    });

    it.each(['/portal', '/api/portal/patient', '/api/auth/logout'])(
      'Dada sessão de paciente em %s, Então passa',
      async (path) => {
        const proxy = await loadProxy();

        expect(
          isNext(await proxy(request(path, sessionCookie('patient')))),
        ).toBe(true);
      },
    );
  });

  describe('Cenário: super_admin é operador da plataforma (B1, ADR-007)', () => {
    const requestAs = (
      method: string,
      path: string,
      cookie?: string,
    ): NextRequest =>
      new NextRequest(`http://localhost${path}`, {
        method,
        headers: {
          'x-forwarded-for': '10.0.0.7',
          ...(cookie ? { cookie } : {}),
        },
      });
    const ROLE_DENIED = 'Seu papel não tem acesso a este recurso';

    it('Dado super_admin, Quando chama rotas da clínica, Então super_admin recebe 403 nas rotas da clínica', async () => {
      const cookie = sessionCookie('super_admin', 'dono@estomasystech.app');
      const attempts: Array<[string, string]> = [
        ['GET', '/api/patients'],
        ['GET', '/api/audit'],
        ['PUT', '/api/settings/clinic-info'],
        ['GET', '/api/auth/identity'],
        ['POST', '/api/accounts'],
        ['GET', '/api/patients/p-1/evolutions'],
        ['GET', '/api/my-payouts'],
      ];

      for (const [method, path] of attempts) {
        const proxy = await loadProxy();
        const response = await proxy(requestAs(method, path, cookie));
        expect(response.status, `${method} ${path}`).toBe(403);
        expect((await body(response)).error, `${method} ${path}`).toBe(
          ROLE_DENIED,
        );
      }
    });

    it.each([
      '/',
      '/agenda',
      '/pacientes/p-1',
      '/configuracoes',
      '/documentos/atestado/p-1',
    ])(
      'Dado super_admin, Quando abre %s, Então super_admin é levado a /plataforma',
      async (path) => {
        const proxy = await loadProxy();

        const response = await proxy(
          requestAs(
            'GET',
            path,
            sessionCookie('super_admin', 'dono@estomasystech.app'),
          ),
        );

        expect(response.status).toBe(307);
        expect(response.headers.get('location')).toBe(
          'http://localhost/plataforma',
        );
      },
    );

    it.each(['/plataforma', '/api/platform/clinics/c-1/admins', '/portal'])(
      'Dado super_admin, Quando abre %s, Então passa',
      async (path) => {
        const proxy = await loadProxy();

        const response = await proxy(
          requestAs(
            'GET',
            path,
            sessionCookie('super_admin', 'dono@estomasystech.app'),
          ),
        );

        expect(isNext(response)).toBe(true);
      },
    );

    it.each([
      ['company_admin', ROLE_DENIED],
      ['atendente', ROLE_DENIED],
      ['profissional', ROLE_DENIED],
      ['patient', 'Acesso restrito à equipe da clínica'],
      ['partner', 'Acesso restrito à equipe da clínica'],
    ] as const)(
      'Dado %s, Quando chama /api/platform/**, Então família platform nega a API aos demais papéis',
      async (role, message) => {
        for (const path of [
          '/api/platform/clinics/c-1/admins',
          '/api/platform/taxonomy/import',
        ]) {
          const proxy = await loadProxy();
          const response = await proxy(
            requestAs('POST', path, sessionCookie(role)),
          );
          expect(response.status, path).toBe(403);
          expect((await body(response)).error, path).toBe(message);
        }
      },
    );

    it.each([
      ['company_admin', 'http://localhost/'],
      ['atendente', 'http://localhost/'],
      ['profissional', 'http://localhost/'],
      ['patient', 'http://localhost/portal'],
      ['partner', 'http://localhost/portal'],
    ] as const)(
      'Dado %s, Quando abre /plataforma, Então página /plataforma redireciona os demais papéis para %s',
      async (role, location) => {
        const proxy = await loadProxy();

        const response = await proxy(
          requestAs('GET', '/plataforma', sessionCookie(role)),
        );

        expect(response.status).toBe(307);
        expect(response.headers.get('location')).toBe(location);
      },
    );

    it.each([
      ['company_admin', 'http://localhost/'],
      ['atendente', 'http://localhost/'],
      ['profissional', 'http://localhost/'],
      ['patient', 'http://localhost/portal'],
      ['partner', 'http://localhost/portal'],
    ] as const)(
      'Dado %s, Quando abre /plataforma/taxonomia, Então o proxy nega e leva a %s (C4, #267)',
      async (role, location) => {
        const proxy = await loadProxy();

        const response = await proxy(
          requestAs('GET', '/plataforma/taxonomia', sessionCookie(role)),
        );

        expect(response.status).toBe(307);
        expect(response.headers.get('location')).toBe(location);
      },
    );

    it('Dado sem sessão, Quando abre /plataforma/taxonomia, Então vai a /login (C4, #267)', async () => {
      const page = await (await loadProxy())(
        requestAs('GET', '/plataforma/taxonomia'),
      );

      expect(page.status).toBe(307);
      expect(page.headers.get('location')).toBe(
        'http://localhost/login?next=%2Fplataforma%2Ftaxonomia',
      );
    });

    it('Dada a rota antiga de importação, Quando chamar, Então o proxy decide pela família antes do roteamento', async () => {
      const path = '/api/admin/taxonomy/import';
      const anonymous = await (await loadProxy())(requestAs('POST', path));
      expect(anonymous.status).toBe(401);

      const operator = await (await loadProxy())(
        requestAs(
          'POST',
          path,
          sessionCookie('super_admin', 'dono@estomasystech.app'),
        ),
      );
      expect(operator.status).toBe(403);

      // Admin de Empresa passa pelo proxy e cai no roteamento do Next (404).
      const admin = await (await loadProxy())(
        requestAs('POST', path, sessionCookie('company_admin')),
      );
      expect(isNext(admin)).toBe(true);
    });

    it('Dado sem sessão, Quando abre a plataforma, Então sem sessão, /plataforma vai a /login e a API responde 401', async () => {
      const page = await (await loadProxy())(requestAs('GET', '/plataforma'));
      expect(page.status).toBe(307);
      expect(page.headers.get('location')).toBe(
        'http://localhost/login?next=%2Fplataforma',
      );

      const api = await (await loadProxy())(
        requestAs('POST', '/api/platform/clinics/c-1/admins'),
      );
      expect(api.status).toBe(401);
      expect((await body(api)).error).toBe('Não autenticado');
    });
  });

  describe('Cenário: listas auxiliares e taxonomia por papel (#188, #189)', () => {
    const requestWith = (
      method: string,
      path: string,
      cookie: string,
    ): NextRequest =>
      new NextRequest(`http://localhost${path}`, {
        method,
        headers: { 'x-forwarded-for': '10.0.0.9', cookie },
      });

    it.each(['/api/options/procedures'])(
      'Dado atendente, Quando GET %s, Então passa pelo proxy',
      async (path) => {
        const proxy = await loadProxy();

        const response = await proxy(
          requestWith('GET', path, sessionCookie('atendente')),
        );

        expect(isNext(response)).toBe(true);
      },
    );

    it('Dado atendente, Quando GET /api/options/professionals, Então passa pelo proxy', async () => {
      const proxy = await loadProxy();

      const response = await proxy(
        requestWith(
          'GET',
          '/api/options/professionals',
          sessionCookie('atendente'),
        ),
      );

      expect(isNext(response)).toBe(true);
    });

    it.each(['atendente', 'profissional'] as const)(
      'Dado %s, Quando altera a grade, Então 403 na borda; feriados/ausências e a leitura da grade passam (#215)',
      async (role) => {
        const cookie = sessionCookie(role);
        const proxy = await loadProxy();

        const denied = await proxy(
          requestWith('PUT', '/api/settings/schedule', cookie),
        );
        expect(denied.status).toBe(403);

        for (const [method, path] of [
          ['GET', '/api/schedule-config'],
          ['GET', '/api/settings/schedule/closures'],
          ['POST', '/api/settings/schedule/closures'],
          ['DELETE', '/api/settings/schedule/closures/c-1'],
        ]) {
          const response = await proxy(requestWith(method, path, cookie));
          expect(isNext(response), `${method} ${path}`).toBe(true);
        }
      },
    );

    it('Dado atendente, Quando escreve no cadastro de profissionais e procedimentos, Então responde 403', async () => {
      const cookie = sessionCookie('atendente');
      const attempts: Array<[string, string]> = [
        ['POST', '/api/professionals'],
        ['PATCH', '/api/professionals/prof-1'],
        ['POST', '/api/procedures'],
        ['PATCH', '/api/procedures/proc-1'],
        // A lista completa (comissão, kit) continua administrativa.
        ['GET', '/api/professionals'],
        ['GET', '/api/procedures'],
      ];

      for (const [method, path] of attempts) {
        const proxy = await loadProxy();
        const response = await proxy(requestWith(method, path, cookie));
        expect(response.status, `${method} ${path}`).toBe(403);
        // Equipe sem acesso à família recebe a mensagem de papel (#199).
        expect((await body(response)).error).toBe(
          'Seu papel não tem acesso a este recurso',
        );
      }
    });

    it('Dado profissional, Quando GET /api/options/professionals, Então passa pelo proxy', async () => {
      const proxy = await loadProxy();

      const response = await proxy(
        requestWith(
          'GET',
          '/api/options/professionals',
          sessionCookie('profissional'),
        ),
      );

      expect(isNext(response)).toBe(true);
    });

    it('Dado profissional, Quando busca na taxonomia, Então passa pelo proxy', async () => {
      const paths = [
        '/api/taxonomy/diagnoses?q=pele',
        '/api/taxonomy/outcomes?q=tissular',
        '/api/taxonomy/interventions?q=lesao',
        '/api/taxonomy/diagnoses/00046/linked-terms',
      ];

      for (const path of paths) {
        const proxy = await loadProxy();
        const response = await proxy(
          requestWith('GET', path, sessionCookie('profissional')),
        );
        expect(isNext(response), path).toBe(true);
      }
    });

    it('Dado profissional, Quando importa a taxonomia, Então responde 403', async () => {
      const proxy = await loadProxy();

      const response = await proxy(
        requestWith(
          'POST',
          '/api/platform/taxonomy/import',
          sessionCookie('profissional'),
        ),
      );

      expect(response.status).toBe(403);
    });

    it.each(['/api/professionals', '/api/packages?patientId=p-1'])(
      'Dado profissional, Quando GET %s, Então continua 403',
      async (path) => {
        const proxy = await loadProxy();

        const response = await proxy(
          requestWith('GET', path, sessionCookie('profissional')),
        );

        expect(response.status).toBe(403);
      },
    );

    it('Dado atendente, Quando busca na taxonomia, Então responde 403 (família clínica)', async () => {
      const proxy = await loadProxy();

      const response = await proxy(
        requestWith(
          'GET',
          '/api/taxonomy/diagnoses?q=pele',
          sessionCookie('atendente'),
        ),
      );

      expect(response.status).toBe(403);
    });
  });

  describe('Cenário: CSP estrita com nonce (issue #76)', () => {
    it('Dada requisição autenticada, Quando passa pelo proxy, Então gera CSP com nonce único e sem unsafe-inline em script/style de elemento', async () => {
      const proxy = await loadProxy();
      const cookie = sessionCookie('company_admin');

      const first = await proxy(request('/agenda', cookie));
      const second = await proxy(request('/agenda', cookie));

      const cspFirst = first.headers.get('Content-Security-Policy');
      const cspSecond = second.headers.get('Content-Security-Policy');

      expect(cspFirst).toMatch(
        /script-src 'self' 'nonce-[^']+' 'strict-dynamic'/,
      );
      expect(cspFirst).toMatch(/style-src-elem 'self' 'nonce-[^']+'/);
      expect(cspFirst).not.toMatch(/script-src[^;]*unsafe-inline/);
      expect(cspFirst).not.toMatch(/style-src-elem[^;]*unsafe-inline/);
      expect(cspFirst).not.toEqual(cspSecond);
    });

    it('Dada requisição, Quando passa pelo proxy, Então permite unsafe-inline só no atributo style (CSP-01: Radix seta style inline sem nonce)', async () => {
      const proxy = await loadProxy();
      const response = await proxy(
        request('/agenda', sessionCookie('company_admin')),
      );

      expect(response.headers.get('Content-Security-Policy')).toMatch(
        /style-src-attr 'unsafe-inline'/,
      );
    });

    it('Dado caminho público, Quando passa pelo proxy, Então também recebe CSP com nonce', async () => {
      const proxy = await loadProxy();

      const response = await proxy(request('/login'));

      expect(response.headers.get('Content-Security-Policy')).toMatch(/nonce-/);
    });
  });
});
