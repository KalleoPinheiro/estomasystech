import { describe, expect, it } from 'vitest';
import { ClinicNursingDiagnosis } from '@/domain/taxonomy/clinic-nursing-diagnosis';

describe('Feature: versão da edição do item do catálogo (#1080)', () => {
  it('Dado item novo, Então começa na versão 0', () => {
    expect(
      ClinicNursingDiagnosis.create({ clinicId: 'c1', label: 'Dor aguda' })
        .version,
    ).toBe(0);
  });

  it('Dado estado antigo sem versão, Quando restaurar, Então a versão é 0; com versão, mantém', () => {
    const base = {
      id: 'd1',
      clinicId: 'c1',
      code: null,
      label: 'Dor aguda',
      domain: null,
      class: null,
      edition: null,
      definition: null,
      active: true,
      createdAt: new Date('2026-12-01T00:00:00Z'),
    };
    expect(ClinicNursingDiagnosis.restore(base).version).toBe(0);
    expect(
      ClinicNursingDiagnosis.restore({ ...base, version: 7 }).version,
    ).toBe(7);
    expect(
      ClinicNursingDiagnosis.restore({ ...base, version: 7 }).deactivate()
        .version,
    ).toBe(7);
  });
});
