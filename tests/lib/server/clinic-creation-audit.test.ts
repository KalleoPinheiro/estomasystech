import { describe, expect, it } from 'vitest';
import type { CreatedClinic } from '@/application/platform/create-clinic';
import { InMemoryAuditEventRepository } from '@/infrastructure/persistence/in-memory/in-memory-audit-event-repository';
import type { Session } from '@/lib/auth/session';
import { clinicCreationAudit } from '@/lib/server/clinic-creation-audit';

const SESSION = {
  role: 'super_admin',
  subject: 'dono@teste.invalid',
  clinicId: null,
} as Session;

const trail = async (professional: { id: string } | null) => {
  const auditEvents = new InMemoryAuditEventRepository();
  await clinicCreationAudit(SESSION)(auditEvents, {
    clinic: { id: 'c-1' },
    admin: { id: 'a-1' },
    professional,
  } as unknown as CreatedClinic);
  return (await auditEvents.findAll())
    .map(
      (e) =>
        `${e.action} ${e.resourceType} ${e.resourceId} ${e.clinicId} ${e.detail}`,
    )
    .sort();
};

describe('Feature: trilha da empresa criada pela plataforma (DEV-274)', () => {
  it('Dada a autônoma, Quando grava, Então registra empresa, conta e cadastro profissional no escopo dela', async () => {
    expect(await trail({ id: 'p-1' })).toEqual([
      'create account a-1 c-1 null',
      'create clinic c-1 c-1 null',
      'create professional p-1 c-1 cadastrado',
    ]);
  });

  it('Dada a clínica, Quando grava, Então registra só empresa e conta', async () => {
    expect(await trail(null)).toEqual([
      'create account a-1 c-1 null',
      'create clinic c-1 c-1 null',
    ]);
  });
});
