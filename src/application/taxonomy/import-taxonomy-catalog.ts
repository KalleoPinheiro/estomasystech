import {
  NursingDiagnosis,
  type NursingDiagnosisProps,
} from '@/domain/taxonomy/nursing-diagnosis';
import {
  NursingIntervention,
  type NursingInterventionProps,
} from '@/domain/taxonomy/nursing-intervention';
import {
  NursingOutcome,
  type NursingOutcomeProps,
} from '@/domain/taxonomy/nursing-outcome';
import {
  TaxonomyLinkage,
  type TaxonomyLinkageProps,
} from '@/domain/taxonomy/taxonomy-linkage';
import type {
  NursingDiagnosisRepository,
  NursingInterventionRepository,
  NursingOutcomeRepository,
  TaxonomyLinkageRepository,
} from '@/domain/taxonomy/taxonomy-repositories';

export interface TaxonomyCatalog {
  diagnoses: NursingDiagnosisProps[];
  outcomes: NursingOutcomeProps[];
  interventions: NursingInterventionProps[];
  linkages: TaxonomyLinkageProps[];
}

export interface ImportTaxonomyCatalogDeps {
  diagnoses: NursingDiagnosisRepository;
  outcomes: NursingOutcomeRepository;
  interventions: NursingInterventionRepository;
  linkages: TaxonomyLinkageRepository;
}

export interface ImportTaxonomyCatalogResult {
  diagnoses: number;
  outcomes: number;
  interventions: number;
  linkages: number;
}

/** Grava só os itens que ainda não existem, um por vez, e devolve quantos entraram. */
async function importMissing<Props>(
  items: Props[],
  exists: (props: Props) => Promise<boolean>,
  save: (props: Props) => Promise<void>,
): Promise<number> {
  let imported = 0;
  for (const props of items) {
    if (await exists(props)) {
      continue;
    }
    await save(props);
    imported += 1;
  }
  return imported;
}

/**
 * Importa um catálogo de taxonomias de enfermagem — idempotente por (code, edition) nos
 * três sistemas, e por (diagnóstico, papel, alvo) nas ligações. Registros já existentes
 * são ignorados silenciosamente (permite reexecutar o importador com segurança).
 */
export async function importTaxonomyCatalog(
  deps: ImportTaxonomyCatalogDeps,
  catalog: TaxonomyCatalog,
): Promise<ImportTaxonomyCatalogResult> {
  const diagnoses = await importMissing(
    catalog.diagnoses,
    async ({ code }) => Boolean(await deps.diagnoses.findByCode(code)),
    (props) => deps.diagnoses.save(NursingDiagnosis.create(props)),
  );
  const outcomes = await importMissing(
    catalog.outcomes,
    async ({ code }) => Boolean(await deps.outcomes.findByCode(code)),
    (props) => deps.outcomes.save(NursingOutcome.create(props)),
  );
  const interventions = await importMissing(
    catalog.interventions,
    async ({ code }) => Boolean(await deps.interventions.findByCode(code)),
    (props) => deps.interventions.save(NursingIntervention.create(props)),
  );
  const linkages = await importMissing(
    catalog.linkages,
    async ({ diagnosisCode, role, targetCode }) => {
      const existing = await deps.linkages.findByDiagnosisCode(
        diagnosisCode,
        role,
      );
      return existing.some((linkage) => linkage.targetCode === targetCode);
    },
    (props) => deps.linkages.save(TaxonomyLinkage.create(props)),
  );

  return { diagnoses, outcomes, interventions, linkages };
}
