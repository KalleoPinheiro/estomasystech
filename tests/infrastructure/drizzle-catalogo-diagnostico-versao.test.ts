import { drizzle } from 'drizzle-orm/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { ClinicNursingDiagnosis } from '@/domain/taxonomy/clinic-nursing-diagnosis';
import type { AppDb } from '@/infrastructure/persistence/drizzle/db';
import { DrizzleClinicDiagnosisRepository } from '@/infrastructure/persistence/drizzle/drizzle-clinic-diagnosis-repository';
import * as schema from '@/infrastructure/persistence/drizzle/schema';
import { createPgliteFromTemplate } from '../support/pglite-template';

const CLINIC = 'legacy-clinic';

describe('Feature: trava otimista na edição do catálogo de diagnósticos (#1080)', () => {
  let db: AppDb;
  let repo: DrizzleClinicDiagnosisRepository;

  beforeAll(async () => {
    const client = await createPgliteFromTemplate();
    db = drizzle(client, { schema }) as unknown as AppDb;
    repo = new DrizzleClinicDiagnosisRepository(db, CLINIC);
  });

  it('grava com a versão certa, sobe a versão e recusa a versão velha', async () => {
    const item = ClinicNursingDiagnosis.create({
      clinicId: CLINIC,
      code: '00046',
      label: 'Integridade da pele prejudicada',
    });
    await repo.save(item);
    expect((await repo.findById(item.id))?.version).toBe(0);

    const saved = await repo.updateIfVersion(item.deactivate(), 0);
    expect(saved?.version).toBe(1);
    expect(saved?.isActive).toBe(false);
    expect(saved?.code).toBe('00046');

    const stale = await repo.updateIfVersion(
      item.withFamilyCare('Por cima'),
      0,
    );
    expect(stale).toBeNull();
    const stored = await repo.findById(item.id);
    expect(stored?.isActive).toBe(false);
    expect(stored?.familyCare).toBeNull();
    expect(stored?.version).toBe(1);
  });

  it('cadastro de novo pelo save não mexe na versão gravada', async () => {
    const item = ClinicNursingDiagnosis.create({
      clinicId: CLINIC,
      label: 'Dor aguda',
    });
    await repo.save(item);
    await repo.updateIfVersion(item.withFamilyCare('Repouse.'), 0);
    await repo.save(item.withFamilyCare('Outro'));
    expect((await repo.findById(item.id))?.version).toBe(1);
  });

  it('não edita item de outra empresa', async () => {
    const item = ClinicNursingDiagnosis.create({
      clinicId: CLINIC,
      label: 'Risco de infecção',
    });
    await repo.save(item);
    const other = new DrizzleClinicDiagnosisRepository(db, 'outra-clinica');
    await expect(other.updateIfVersion(item.deactivate(), 0)).rejects.toThrow(
      'Diagnóstico de outra empresa',
    );
  });

  it('papel de sistema não edita', async () => {
    const system = new DrizzleClinicDiagnosisRepository(db, null);
    await expect(
      system.updateIfVersion(
        ClinicNursingDiagnosis.create({ clinicId: CLINIC, label: 'A' }),
        0,
      ),
    ).rejects.toThrow('Papel de sistema não pode salvar diagnóstico');
  });
});
