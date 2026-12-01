import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * B1 (#214): a decisão de que o super_admin é o operador da plataforma fica
 * registrada no ADR-007 e nos documentos que descrevem os papéis (critérios
 * 23 e 24 da tarefa).
 */
const read = (path: string): string =>
  readFileSync(join(process.cwd(), path), 'utf8');

const ADR = 'docs/adr/007-super-admin-operador-da-plataforma.md';

/** Frases que descreviam o super_admin com acesso a dado de clínica. */
const STALE_CLAIMS = [
  /inclusive dado clínico/i,
  /including clinical data/i,
  /Full access to every Clinic/i,
  /Super Admin too/i,
  /any other role/i,
  /Super Admin access to another Clinic/i,
  /Acesso do Super Admin a dado de outra empresa/i,
  /cross-clinic by definition/i,
];

describe('Feature: Registro da decisão do B1 (ADR-007)', () => {
  it('Dado o ADR-007, Quando ler, Então está aceito, emenda o ADR-003 e cobre os quatro pontos', () => {
    const adr = read(ADR);

    expect(adr).toMatch(/^---\n[\s\S]*?status: frozen\n/);
    expect(adr).toMatch(/\*\*Status:\*\* aceito/);
    expect(adr).toMatch(/\*\*Emenda:\*\* \[ADR-003\]/);
    // Sem acesso clínico nem operacional.
    expect(adr).toContain(
      '`clinical`,\n  `operational`, `administrative` e `professional_self`',
    );
    // Família platform.
    expect(adr).toContain("FAMILY_ALLOWED_ROLES.platform = ['super_admin']");
    // Um único super_admin: matriz + constraint.
    expect(adr).toContain('PROVISIONING_MATRIX');
    expect(adr).toContain('ck_user_accounts_system_role_has_no_clinic');
    // Catálogo como ato de plataforma.
    expect(adr).toContain('POST /api/platform/taxonomy/import');
  });

  it('Dado os documentos de acesso, Quando ler, Então descrevem o super_admin como operador da plataforma', () => {
    const acesso = read('docs/domains/acesso/README.md');
    const context = read('CONTEXT.md');

    expect(acesso).toContain('operador da plataforma');
    expect(acesso).toMatch(
      /\| ACE-RN-10 \| Super Admin só acessa a família `platform`/,
    );
    expect(acesso).toMatch(/\| `super_admin` \| só a plataforma/);
    expect(context).toContain('operador da plataforma');
    expect(context).toMatch(
      /Monthly closing per professional\*\*, one per month, recorded only by Admin de Empresa\. /,
    );
    for (const doc of [acesso, context]) {
      for (const stale of STALE_CLAIMS) {
        expect(doc).not.toMatch(stale);
      }
    }
  });
});

/** B2 (#214): o segundo fator do super_admin fica no ADR-008 e nos docs de acesso. */
describe('Feature: Registro da decisão do B2 (ADR-008)', () => {
  it('Dado o ADR-008 e os documentos de acesso, Quando ler, Então registram o segundo fator (opcional desde o ADR-118), os códigos de recuperação e o recadastro', () => {
    const adr = read('docs/adr/008-segundo-fator-do-super-admin.md');
    const acesso = read('docs/domains/acesso/README.md');
    const context = read('CONTEXT.md');

    expect(adr).toMatch(/^---\n[\s\S]*?status: frozen\n/);
    expect(adr).toMatch(/\*\*Status:\*\* aceito/);
    expect(adr).toContain('RFC 6238');
    expect(adr).toContain('last_used_step');
    expect(adr).toContain('mfaEnrollmentRequired');
    expect(adr).toContain('10 códigos de uso único');
    expect(adr).toContain('recadastro obrigatório');
    // ADR-118 (#1090): o 2FA virou opcional; as regras falam de quem tem fator.
    expect(acesso).toMatch(
      /\| ACE-RN-18 \| Quem tem fator cadastrado entra em duas etapas/,
    );
    expect(acesso).toMatch(/\| ACE-RN-19 \| Cadastro do autenticador no login/);
    expect(acesso).toContain(
      '118-segundo-fator-opcional-para-todos-os-papeis.md',
    );
    expect(acesso).toMatch(
      /\| ACE-RN-20 \| Código de recuperação válido não abre sessão/,
    );
    expect(acesso).toContain('008-segundo-fator-do-super-admin.md');
    expect(context).toContain('**Second factor** (segundo fator)');
    expect(context).toContain('**Recovery code** (código de recuperação)');
    expect(context).toContain('008-segundo-fator-do-super-admin.md');
  });
});

/** B3 (#214): a recuperação de emergência fica no ADR-009, no runbook e nos docs de acesso. */
describe('Feature: Registro da decisão do B3 (ADR-009)', () => {
  it('Dado o ADR-009, o runbook e os documentos de acesso, Quando ler, Então registram a recuperação de emergência', () => {
    const adr = read(
      'docs/adr/009-recuperacao-de-emergencia-do-super-admin.md',
    );
    const runbook = read('docs/engineering/producao.md');
    const acesso = read('docs/domains/acesso/README.md');
    const context = read('CONTEXT.md');

    expect(adr).toMatch(/^---\n[\s\S]*?status: frozen\n/);
    expect(adr).toMatch(/\*\*Status:\*\* aceito/);
    expect(adr).toMatch(/\*\*Emenda:\*\* \[ADR-004\]/);
    expect(adr).toContain('[ADR-005]');
    expect(adr).toContain('npm run admin:recover');

    expect(runbook).toContain(
      '## 10. Recuperação de emergência do Super Admin',
    );
    expect(runbook).toContain(
      'npm run admin:recover -- --novo-email=novo@clinica.com.br',
    );
    expect(runbook).toContain('`--confirmar`');
    expect(runbook).toContain('**1 hora**');
    for (const code of ['| `0` |', '| `2` |', '| `1` |']) {
      expect(runbook).toContain(code);
    }

    expect(acesso).toMatch(/\| ACE-RN-21 \| Super Admin que perdeu tudo/);
    expect(acesso).toContain('009-recuperacao-de-emergencia-do-super-admin.md');
    expect(acesso).not.toContain('bloco B3');
    expect(context).toContain('**Emergency recovery**');
  });
});

describe('Feature: Documentação do cadastro de clínicas (B4)', () => {
  it('Dado acesso e CONTEXT, Quando ler, Então descrevem o cadastro de clínicas, o gate do convite e a gestão de admins', () => {
    const acesso = read('docs/domains/acesso/README.md');
    const context = read('CONTEXT.md');

    expect(acesso).toContain('POST /api/platform/clinics');
    expect(acesso).toContain('uq_clinics_cnpj');
    expect(acesso).toContain(
      'Complete o cadastro da clínica (nome, CNPJ, telefone e e-mail de contato) antes de convidar o admin',
    );
    expect(acesso).toContain('`resend-invite`, `deactivate` ou `reactivate`');
    expect(acesso).toContain('`POST /api/accounts` não aceita `clinicId`');
    expect(acesso).not.toContain('bloco B4');
    expect(context).toContain('contact phone/WhatsApp');
    expect(context).toContain('cadastro incompleto');
    expect(context).toContain('aguardando primeiro acesso');
  });
});

describe('Feature: Documentação da suspensão de clínica (B5)', () => {
  it('Dados acesso, comunicação e CONTEXT, Quando ler, Então descrevem a suspensão de clínica', () => {
    const acesso = read('docs/domains/acesso/README.md');
    const comunicacao = read('docs/domains/comunicacao/README.md');
    const context = read('CONTEXT.md');

    expect(acesso).toContain('POST /api/platform/clinics/[id]/suspend');
    expect(acesso).toContain('`.../reactivate`');
    expect(acesso).toContain(
      'O acesso desta clínica está suspenso. Fale com o responsável pela clínica.',
    );
    expect(acesso).toContain('≤ 60 s');
    expect(acesso).toContain(
      'Clínica suspensa: reative a clínica antes de convidar o admin',
    );
    expect(acesso).not.toContain('suspensão (B5)');
    expect(comunicacao).toMatch(/\| COM-RN-09 \| Clínica suspensa/);
    expect(context).toContain('**Clínica suspensa**');
  });
});

describe('Feature: Documentação da trilha de plataforma (B6)', () => {
  it('Dados acesso, ADR-010 e CONTEXT, Quando ler, Então registram a trilha de plataforma e o repositório escopado', () => {
    const acesso = read('docs/domains/acesso/README.md');
    const adr = read('docs/adr/010-trilha-de-auditoria-de-plataforma.md');
    const context = read('CONTEXT.md');

    expect(acesso).toMatch(/\| ACE-RN-10 \|[^\n]*\/plataforma\/auditoria/);
    expect(acesso).toMatch(
      /\| ACE-RN-31 \| Evento de auditoria sem empresa é \*\*evento de plataforma\*\* \(`clinic_id` nulo\): login com falha/,
    );
    expect(acesso).toContain('GET /api/platform/audit');
    expect(acesso).toContain('aparece nas duas trilhas');
    expect(acesso).toMatch(
      /\| ACE-RN-32 \| O repositório de auditoria é escopado/,
    );
    expect(acesso).not.toContain('trilha de plataforma (B6) pendente');

    expect(adr).toMatch(/^---\n[\s\S]*?status: frozen\n/);
    expect(adr).toMatch(/\*\*Status:\*\* aceito/);
    expect(adr).toContain('0045_audit-platform-events.sql');
    expect(adr).toContain("clinic_id is null or actor_role = 'super_admin'");
    expect(context).toContain('**platform event**');
  });
});
