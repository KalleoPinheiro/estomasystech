import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session } from '@/lib/auth/session';

const repos = vi.hoisted(() => ({
  labExams: {
    findByPatientId: vi.fn(),
  },
  auditEvents: { save: vi.fn() },
  professionalPatientLinks: { name: 'links' },
}));

const mocks = vi.hoisted(() => ({
  getRepositories: vi.fn(async () => repos),
  assertAccessible: vi.fn(),
  recordAudit: vi.fn(),
}));

vi.mock('@/infrastructure/container', () => ({
  getRepositories: mocks.getRepositories,
}));
vi.mock('@/lib/auth/professional-patient-scope', () => ({
  assertPatientAccessibleToProfessional: mocks.assertAccessible,
}));
vi.mock('@/lib/audit', () => ({
  recordAudit: mocks.recordAudit,
}));
vi.mock('@/lib/dto', () => ({
  toLabExamDto: (exam: { id: string }) => ({ dto: exam.id }),
}));

import { listPatientLabExams } from '@/lib/server/data/lab-exams';

const session = {
  role: 'profissional',
  clinicId: 'clinic-a',
  subject: 'prof@clinica.com',
} as unknown as Session;

beforeEach(() => {
  vi.clearAllMocks();
});

describe('Feature: leitura server-first dos exames laboratoriais (PRO-RN-61)', () => {
  it('Dado acesso válido ao paciente, Quando listar exames no servidor, Então valida vínculo, consulta escopo da sessão, audita e devolve DTOs', async () => {
    mocks.assertAccessible.mockResolvedValue(undefined);
    repos.labExams.findByPatientId.mockResolvedValue([
      { id: 'ex-1' },
      { id: 'ex-2' },
    ]);

    const result = await listPatientLabExams(session, 'pac-1');

    expect(mocks.getRepositories).toHaveBeenCalledWith(
      expect.objectContaining({ clinicId: 'clinic-a' }),
    );
    expect(mocks.assertAccessible).toHaveBeenCalledWith(
      session,
      'pac-1',
      repos.professionalPatientLinks,
    );
    expect(repos.labExams.findByPatientId).toHaveBeenCalledWith('pac-1');
    expect(mocks.recordAudit).toHaveBeenCalledWith(repos.auditEvents, session, {
      action: 'read',
      resourceType: 'lab_exam',
      resourceId: 'pac-1',
      patientId: 'pac-1',
    });
    expect(result).toEqual([{ dto: 'ex-1' }, { dto: 'ex-2' }]);
  });

  it('Dado profissional sem vínculo com o paciente, Quando listar exames no servidor, Então falha antes de ler ou auditar', async () => {
    mocks.assertAccessible.mockRejectedValue(new Error('sem vínculo'));

    await expect(listPatientLabExams(session, 'pac-1')).rejects.toThrow(
      'sem vínculo',
    );
    expect(repos.labExams.findByPatientId).not.toHaveBeenCalled();
    expect(mocks.recordAudit).not.toHaveBeenCalled();
  });
});
