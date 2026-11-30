import type { CarePlanDetailDto } from '@/lib/dto';

/**
 * Cuidados para paciente e família, em linguagem simples, escritos pela clínica e congelados no
 * plano (PRO-RN-55). Só aparece quando algum diagnóstico tem texto.
 */
export function CarePlanFamilyCare({
  diagnoses,
}: {
  diagnoses: CarePlanDetailDto['diagnoses'];
}) {
  const withCare = diagnoses.filter((diagnosis) => diagnosis.familyCare);
  if (withCare.length === 0) return null;
  return (
    <section data-family-care className="mt-4 break-inside-avoid">
      <h3 className="mb-2 font-semibold">Cuidados para você e sua família</h3>
      {withCare.map((diagnosis) => (
        <div key={diagnosis.id} className="mb-2">
          <p className="font-medium">{diagnosis.diagnosisLabel}</p>
          <p className="whitespace-pre-line">{diagnosis.familyCare}</p>
        </div>
      ))}
    </section>
  );
}
