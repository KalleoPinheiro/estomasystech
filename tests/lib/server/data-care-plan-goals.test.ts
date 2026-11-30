import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session } from '@/lib/auth/session';

const repos = vi.hoisted(() => ({
  carePlanGoals: { name: 'goals' },
  carePlans: { name: 'plans' },
  assessments: { name: 'assessments' },
}));
const mocks = vi.hoisted(() => ({
  execute: vi.fn(),
  built: vi.fn(),
  assertAccessible: vi.fn(),
}));

vi.mock('@/infrastructure/container', () => ({
  getRepositories: async () => repos,
}));
vi.mock('@/application/clinical/care-plan-goals', () => ({
  ListCarePlanGoals: class {
    constructor(...args: unknown[]) {
      mocks.built(...args);
    }
    execute = mocks.execute;
  },
}));
vi.mock('@/lib/auth/clinical-resource-scope', () => ({
  assertClinicalResourceAccessible: mocks.assertAccessible,
}));
vi.mock('@/lib/dto', () => ({
  toCarePlanGoalDto: (view: { id: string }) => ({ dto: view.id }),
}));

import { getCarePlanGoalsFor } from '@/lib/server/data/care-plan';

const session = { role: 'profissional', clinicId: 'a' } as unknown as Session;

beforeEach(() => {
  vi.clearAllMocks();
});

describe('Feature: metas do plano lidas no servidor (PRO-RN-56)', () => {
  it('Dado acesso ao plano, Quando ler as metas, Então checa o acesso, lista com a data de hoje e monta os DTOs', async () => {
    mocks.assertAccessible.mockResolvedValue(undefined);
    mocks.execute.mockResolvedValue([{ id: 'g1' }, { id: 'g2' }]);

    const result = await getCarePlanGoalsFor(session, 'plan-1');

    expect(mocks.assertAccessible).toHaveBeenCalledWith(
      session,
      'carePlan',
      'plan-1',
      repos,
    );
    expect(mocks.built).toHaveBeenCalledWith(
      repos.carePlanGoals,
      repos.carePlans,
      repos.assessments,
    );
    expect(mocks.execute).toHaveBeenCalledWith(
      { carePlanId: 'plan-1' },
      expect.any(Date),
    );
    expect(result).toEqual([{ dto: 'g1' }, { dto: 'g2' }]);
  });

  it('Dado plano sem acesso, Quando ler as metas, Então falha antes de listar', async () => {
    mocks.assertAccessible.mockRejectedValue(new Error('não encontrado'));
    await expect(getCarePlanGoalsFor(session, 'plan-1')).rejects.toThrow(
      'não encontrado',
    );
    expect(mocks.execute).not.toHaveBeenCalled();
  });
});
