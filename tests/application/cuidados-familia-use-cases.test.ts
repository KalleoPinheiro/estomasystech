import { beforeEach, describe, expect, it } from 'vitest';
import { AddCarePlanDiagnosis } from '@/application/clinical/add-care-plan-diagnosis';
import {
  ImportClinicDiagnoses,
  SetClinicDiagnosisFamilyCare,
} from '@/application/taxonomy/clinic-diagnoses';
import { CarePlan } from '@/domain/clinical/care-plan';
import { NotFoundError, ValidationError } from '@/domain/shared/errors';
import { ClinicNursingDiagnosis } from '@/domain/taxonomy/clinic-nursing-diagnosis';
import { FAMILY_CARE_MAX } from '@/domain/taxonomy/family-care';
import { NursingDiagnosis } from '@/domain/taxonomy/nursing-diagnosis';
import {
  InMemoryCarePlanDiagnosisRepository,
  InMemoryCarePlanRepository,
} from '@/infrastructure/persistence/in-memory/in-memory-care-plan-repositories';
import {
  InMemoryClinicDiagnosisRepository,
  InMemoryNursingDiagnosisRepository,
} from '@/infrastructure/persistence/in-memory/in-memory-taxonomy-repositories';

const CLINIC = 'clinic-a';
const CARE = 'Troque a bolsa quando o adesivo descolar.\nLave as mãos antes.';

describe('Feature: cuidados para paciente e família (PRO-RN-55)', () => {
  let clinicCatalog: InMemoryClinicDiagnosisRepository;

  beforeEach(() => {
    clinicCatalog = new InMemoryClinicDiagnosisRepository();
  });

  describe('Cenário: a clínica escreve os cuidados no catálogo', () => {
    it('Dado item do catálogo, Quando salvar os cuidados, Então o item passa a sugeri-los', async () => {
      const entry = ClinicNursingDiagnosis.create({
        clinicId: CLINIC,
        label: 'Dor aguda',
      });
      await clinicCatalog.save(entry);

      const updated = await new SetClinicDiagnosisFamilyCare(
        clinicCatalog,
      ).execute({ id: entry.id, familyCare: `  ${CARE}  ` });

      expect(updated.familyCare).toBe(CARE);
      expect((await clinicCatalog.findById(entry.id))?.familyCare).toBe(CARE);
    });

    it('Dado item com cuidados, Quando salvar texto em branco, Então o item fica sem cuidados', async () => {
      const entry = ClinicNursingDiagnosis.create({
        clinicId: CLINIC,
        label: 'Dor aguda',
        familyCare: CARE,
      });
      await clinicCatalog.save(entry);

      const updated = await new SetClinicDiagnosisFamilyCare(
        clinicCatalog,
      ).execute({ id: entry.id, familyCare: '   ' });

      expect(updated.familyCare).toBeNull();
    });

    it('Dado id inexistente, Quando salvar os cuidados, Então responde não encontrado', async () => {
      await expect(
        new SetClinicDiagnosisFamilyCare(clinicCatalog).execute({
          id: 'nope',
          familyCare: CARE,
        }),
      ).rejects.toThrow(NotFoundError);
    });

    it('Dado texto acima do limite, Quando salvar, Então recusa', async () => {
      const entry = ClinicNursingDiagnosis.create({
        clinicId: CLINIC,
        label: 'Dor aguda',
      });
      await clinicCatalog.save(entry);

      await expect(
        new SetClinicDiagnosisFamilyCare(clinicCatalog).execute({
          id: entry.id,
          familyCare: 'x'.repeat(FAMILY_CARE_MAX + 1),
        }),
      ).rejects.toThrow(ValidationError);
    });

    it('Dado CSV com a coluna cuidados, Quando importar, Então cada item traz os seus cuidados', async () => {
      const result = await new ImportClinicDiagnoses(clinicCatalog).execute({
        clinicId: CLINIC,
        csv: 'titulo;cuidados\nDor aguda;Use o analgésico na hora certa\nAnsiedade;\n',
      });

      const byLabel = new Map(
        result.created.map((item) => [item.label, item.familyCare]),
      );
      expect(byLabel.get('Dor aguda')).toBe('Use o analgésico na hora certa');
      expect(byLabel.get('Ansiedade')).toBeNull();
    });
  });

  describe('Cenário: o diagnóstico entra no plano', () => {
    let diagnoses: InMemoryCarePlanDiagnosisRepository;
    let carePlans: InMemoryCarePlanRepository;
    let catalog: InMemoryNursingDiagnosisRepository;
    let plan: CarePlan;
    const pes = {
      type: 'real' as const,
      relatedFactors: 'Umidade',
      definingCharacteristics: 'Ruptura da epiderme',
    };

    beforeEach(async () => {
      diagnoses = new InMemoryCarePlanDiagnosisRepository();
      carePlans = new InMemoryCarePlanRepository();
      catalog = new InMemoryNursingDiagnosisRepository();
      plan = CarePlan.create({ patientId: 'patient-1' });
      await carePlans.save(plan);
      await catalog.save(
        NursingDiagnosis.create({
          code: '00046',
          label: 'Integridade da pele prejudicada',
          domain: 'Segurança/proteção',
          class: 'Lesão física',
          edition: 'NANDA-I 2021-2023',
        }),
      );
    });

    const useCase = () =>
      new AddCarePlanDiagnosis(diagnoses, carePlans, catalog, clinicCatalog);

    const catalogEntry = async () => {
      const entry = ClinicNursingDiagnosis.create({
        clinicId: CLINIC,
        label: 'Lesão por pressão no adulto',
        familyCare: CARE,
      });
      await clinicCatalog.save(entry);
      return entry;
    };

    it('Dado item da clínica com cuidados, Quando prescrever sem texto próprio, Então copia os cuidados do catálogo', async () => {
      const entry = await catalogEntry();

      const diagnosis = await useCase().execute({
        carePlanId: plan.id,
        clinicDiagnosisId: entry.id,
        ...pes,
      });

      expect(diagnosis.familyCare).toBe(CARE);
    });

    it('Dado item da clínica com cuidados, Quando a profissional ajusta o texto, Então o plano guarda o ajuste e o catálogo não muda', async () => {
      const entry = await catalogEntry();

      const diagnosis = await useCase().execute({
        carePlanId: plan.id,
        clinicDiagnosisId: entry.id,
        familyCare: 'Texto só deste paciente',
        ...pes,
      });

      expect(diagnosis.familyCare).toBe('Texto só deste paciente');
      expect((await clinicCatalog.findById(entry.id))?.familyCare).toBe(CARE);
    });

    it('Dado item da clínica com cuidados, Quando a profissional apaga o texto, Então o plano fica sem cuidados', async () => {
      const entry = await catalogEntry();

      const diagnosis = await useCase().execute({
        carePlanId: plan.id,
        clinicDiagnosisId: entry.id,
        familyCare: null,
        ...pes,
      });

      expect(diagnosis.familyCare).toBeNull();
    });

    it('Dado plano já com os cuidados copiados, Quando a clínica muda o catálogo, Então o plano continua com o texto congelado', async () => {
      const entry = await catalogEntry();
      const diagnosis = await useCase().execute({
        carePlanId: plan.id,
        clinicDiagnosisId: entry.id,
        ...pes,
      });

      await new SetClinicDiagnosisFamilyCare(clinicCatalog).execute({
        id: entry.id,
        familyCare: 'Texto novo do catálogo',
      });

      const [saved] = await diagnoses.findByCarePlanId(plan.id);
      expect(saved?.id).toBe(diagnosis.id);
      expect(saved?.familyCare).toBe(CARE);
    });

    it('Dado diagnóstico do catálogo global, Quando prescrever, Então só há cuidados se a profissional escrever', async () => {
      const semTexto = await useCase().execute({
        carePlanId: plan.id,
        diagnosisCode: '00046',
        ...pes,
      });
      const comTexto = await useCase().execute({
        carePlanId: plan.id,
        diagnosisCode: '00046',
        familyCare: 'Hidrate a pele duas vezes ao dia',
        ...pes,
      });

      expect(semTexto.familyCare).toBeNull();
      expect(comTexto.familyCare).toBe('Hidrate a pele duas vezes ao dia');
    });

    it('Dado diagnóstico digitado à mão, Quando prescrever com cuidados, Então o plano guarda o texto', async () => {
      const semTexto = await useCase().execute({
        carePlanId: plan.id,
        diagnosisLabel: 'Medo de trocar a bolsa',
        ...pes,
      });
      const comTexto = await useCase().execute({
        carePlanId: plan.id,
        diagnosisLabel: 'Medo de trocar a bolsa',
        familyCare: 'Peça ajuda na primeira troca',
        ...pes,
      });

      expect(semTexto.familyCare).toBeNull();
      expect(comTexto.familyCare).toBe('Peça ajuda na primeira troca');
    });
  });
});
