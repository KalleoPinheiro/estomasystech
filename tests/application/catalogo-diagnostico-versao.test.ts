import { beforeEach, describe, expect, it } from 'vitest';
import {
  CreateClinicDiagnosis,
  SetClinicDiagnosisActive,
  SetClinicDiagnosisFamilyCare,
} from '@/application/taxonomy/clinic-diagnoses';
import { ConflictError, NotFoundError } from '@/domain/shared/errors';
import { CLINIC_DIAGNOSIS_EDIT_CONFLICT_MESSAGE } from '@/domain/taxonomy/clinic-nursing-diagnosis';
import { InMemoryClinicDiagnosisRepository } from '@/infrastructure/persistence/in-memory/in-memory-taxonomy-repositories';

const CLINIC = 'clinic-a';
const CARE = 'Lave a pele ao redor com água morna antes de trocar a bolsa.';

describe('Feature: edição simultânea de um item do catálogo de diagnósticos (#1080)', () => {
  let catalog: InMemoryClinicDiagnosisRepository;

  beforeEach(() => {
    catalog = new InMemoryClinicDiagnosisRepository();
  });

  const createItem = () =>
    new CreateClinicDiagnosis(catalog).execute({
      clinicId: CLINIC,
      label: 'Integridade da pele prejudicada',
    });

  it('Dado item novo, Quando salva os cuidados com a versão aberta, Então grava e sobe a versão', async () => {
    const item = await createItem();
    expect(item.version).toBe(0);

    const saved = await new SetClinicDiagnosisFamilyCare(catalog).execute({
      id: item.id,
      familyCare: CARE,
      expectedVersion: 0,
    });

    expect(saved.version).toBe(1);
    expect(saved.familyCare).toBe(CARE);
    const stored = await catalog.findById(item.id);
    expect(stored?.version).toBe(1);
    expect(stored?.familyCare).toBe(CARE);
    expect(stored?.isActive).toBe(true);
    expect(stored?.createdAt).toEqual(item.createdAt);
  });

  it('Dado duas pessoas com a mesma versão aberta, Quando uma desativa e a outra salva os cuidados, Então a segunda é recusada e o item segue desativado', async () => {
    const item = await createItem();
    await new SetClinicDiagnosisActive(catalog).execute({
      id: item.id,
      active: false,
      expectedVersion: 0,
    });

    const second = new SetClinicDiagnosisFamilyCare(catalog).execute({
      id: item.id,
      familyCare: CARE,
      expectedVersion: 0,
    });

    await expect(second).rejects.toThrow(ConflictError);
    await expect(second).rejects.toThrow(
      CLINIC_DIAGNOSIS_EDIT_CONFLICT_MESSAGE,
    );
    const stored = await catalog.findById(item.id);
    expect(stored?.isActive).toBe(false);
    expect(stored?.familyCare).toBeNull();
    expect(stored?.version).toBe(1);
  });

  it('Dado duas pessoas com a mesma versão aberta, Quando uma salva os cuidados e a outra desativa, Então a segunda é recusada e os cuidados ficam', async () => {
    const item = await createItem();
    await new SetClinicDiagnosisFamilyCare(catalog).execute({
      id: item.id,
      familyCare: CARE,
      expectedVersion: 0,
    });

    await expect(
      new SetClinicDiagnosisActive(catalog).execute({
        id: item.id,
        active: false,
        expectedVersion: 0,
      }),
    ).rejects.toThrow(CLINIC_DIAGNOSIS_EDIT_CONFLICT_MESSAGE);
    const stored = await catalog.findById(item.id);
    expect(stored?.isActive).toBe(true);
    expect(stored?.familyCare).toBe(CARE);
  });

  it('Dado edição sem versão (chamada antiga), Quando salva, Então confere contra a leitura e grava', async () => {
    const item = await createItem();
    const saved = await new SetClinicDiagnosisActive(catalog).execute({
      id: item.id,
      active: false,
    });
    expect(saved.isActive).toBe(false);
    expect(saved.version).toBe(1);

    const again = await new SetClinicDiagnosisActive(catalog).execute({
      id: item.id,
      active: true,
    });
    expect(again.isActive).toBe(true);
    expect(again.version).toBe(2);
  });

  it('Dado outra edição entre a leitura e a gravação, Quando grava, Então é recusada', async () => {
    const item = await createItem();
    const racing: InMemoryClinicDiagnosisRepository = Object.assign(
      Object.create(catalog),
      {
        findById: catalog.findById.bind(catalog),
        updateIfVersion: async () => {
          await new SetClinicDiagnosisFamilyCare(catalog).execute({
            id: item.id,
            familyCare: CARE,
          });
          return catalog.updateIfVersion(
            (await catalog.findById(item.id))?.deactivate() ?? item,
            0,
          );
        },
      },
    );

    await expect(
      new SetClinicDiagnosisActive(racing).execute({
        id: item.id,
        active: false,
      }),
    ).rejects.toThrow(ConflictError);
    const stored = await catalog.findById(item.id);
    expect(stored?.isActive).toBe(true);
    expect(stored?.familyCare).toBe(CARE);
  });

  it('Dado id inexistente, Quando editar, Então NotFoundError', async () => {
    await expect(
      new SetClinicDiagnosisActive(catalog).execute({
        id: 'nao-existe',
        active: false,
        expectedVersion: 0,
      }),
    ).rejects.toThrow(NotFoundError);
    await expect(
      new SetClinicDiagnosisFamilyCare(catalog).execute({
        id: 'nao-existe',
        familyCare: CARE,
      }),
    ).rejects.toThrow(NotFoundError);
  });

  it('Dado versão diferente ou item ausente, Quando o repositório em memória grava, Então devolve nulo', async () => {
    const item = await createItem();
    expect(await catalog.updateIfVersion(item.deactivate(), 5)).toBeNull();
    const missing = new InMemoryClinicDiagnosisRepository();
    expect(await missing.updateIfVersion(item, 0)).toBeNull();
  });
});
