import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Clinic } from '@/domain/clinic/clinic';
import type { AppDb } from '@/infrastructure/persistence/drizzle/db';
import { DrizzleClinicRepository } from '@/infrastructure/persistence/drizzle/drizzle-clinic-repository';
import * as schema from '@/infrastructure/persistence/drizzle/schema';
import { createPgliteFromTemplate } from '../support/pglite-template';

const CLINIC = 'legacy-clinic';

let db: PgliteDatabase<typeof schema>;
let clinics: DrizzleClinicRepository;

beforeAll(async () => {
  db = drizzle(await createPgliteFromTemplate(), { schema });
  clinics = new DrizzleClinicRepository(db as unknown as AppDb);
});

describe('Feature: Persistência do timbre (#965)', () => {
  it('Dada clínica de antes da migração, Quando ler, Então não tem timbre', async () => {
    const clinic = (await clinics.findById(CLINIC)) as Clinic;
    expect(clinic.letterhead).toEqual({ color: null, footer: null });
  });

  it('Dado timbre gravado, Quando ler, Então volta igual; o cadastro e o tema não mudam', async () => {
    const clinic = (await clinics.findById(CLINIC)) as Clinic;
    await clinics.saveLetterhead(
      clinic.withLetterhead({ color: '#1f6f8b', footer: 'Tel. 11 0000' }),
    );

    const reloaded = (await clinics.findById(CLINIC)) as Clinic;
    expect(reloaded.letterhead).toEqual({
      color: '#1f6f8b',
      footer: 'Tel. 11 0000',
    });
    expect(reloaded.name).toBe(clinic.name);
    expect(reloaded.theme).toEqual(clinic.theme);
  });

  it('Dado o timbre gravado, Quando o cadastro for atualizado, Então o timbre não é regravado', async () => {
    const clinic = (await clinics.findById(CLINIC)) as Clinic;
    await clinics.update(clinic.withLetterhead({ color: null, footer: null }));

    const reloaded = (await clinics.findById(CLINIC)) as Clinic;
    expect(reloaded.letterhead.color).toBe('#1f6f8b');
  });
});
