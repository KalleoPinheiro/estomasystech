import { describe, expect, it } from 'vitest';
import {
  keepGuardianAfterMajority,
  listMajorityReviews,
  MAJORITY_NOT_REACHED_MESSAGE,
} from '@/application/guardians/majority-review';
import { UserAccount } from '@/domain/auth/user-account';
import {
  type ConsentPurpose,
  ConsentRecord,
} from '@/domain/consent/consent-record';
import { Guardian } from '@/domain/guardian/guardian';
import { Patient } from '@/domain/patient/patient';
import {
  InMemoryConsentRecordRepository,
  InMemoryPartnerShareConsentRepository,
} from '@/infrastructure/persistence/in-memory/in-memory-clinical-repositories';
import { InMemoryUserAccountRepository } from '@/infrastructure/persistence/in-memory/in-memory-foundation-repositories';
import { InMemoryGuardianRepository } from '@/infrastructure/persistence/in-memory/in-memory-guardian-repository';
import { InMemoryPatientRepository } from '@/infrastructure/persistence/in-memory/in-memory-patient-repository';
import { UNSET_PASSWORD_HASH } from '@/lib/auth/password';

const NOW = new Date('2026-10-18T15:00:00Z');
const ANTES = new Date('2026-08-01T12:00:00Z');
const DEPOIS = new Date('2026-09-01T12:00:00Z');
const MAE = { guardianId: 'resp-1', relationship: 'mae' };

const repos = () => ({
  userAccounts: new InMemoryUserAccountRepository(),
  patients: new InMemoryPatientRepository(),
  guardians: new InMemoryGuardianRepository(),
  consentRecords: new InMemoryConsentRecordRepository(),
  partnerShareConsents: new InMemoryPartnerShareConsentRepository(),
});
type Repos = ReturnType<typeof repos>;

async function salvarAdulto(
  r: Repos,
  fullName: string,
  extra: { guardianId?: string } = {},
) {
  const adulto = Patient.create({
    fullName,
    phone: '11999990000',
    birthDate: new Date('2008-09-01T00:00:00Z'),
    ...extra,
  });
  await r.patients.save(adulto);
  return adulto;
}

let seq = 0;
const termo = (
  patientId: string,
  kind: 'accept' | 'revoke',
  acceptedAt: Date,
  signer: typeof MAE | null,
  purpose: ConsentPurpose = 'treatment',
) =>
  ConsentRecord.restore({
    id: `termo-${seq++}`,
    patientId,
    kind,
    purpose,
    textHash: kind === 'accept' ? 'hash' : '',
    textVersion: kind === 'accept' ? 'v1' : null,
    controllerSnapshot: null,
    ipAddress: null,
    acceptedAt,
    signerGuardianId: signer?.guardianId ?? null,
    signerRelationship: signer?.relationship ?? null,
  });

const nomes = async (r: Repos) =>
  (await listMajorityReviews(r, NOW)).map((item) => item.patient.fullName);

describe('Feature: qual aceite do representante vale no aviso de maioridade (#375)', () => {
  it.each([
    ['revogação antiga gravada antes', ['revoke', 'accept'] as const],
    ['revogação antiga gravada depois', ['accept', 'revoke'] as const],
  ])(
    'Dado aceite mais novo que a revogação (%s), Quando listar, Então o aceite do representante conta',
    async (_nome, ordem) => {
      const r = repos();
      const ana = await salvarAdulto(r, 'Ana Adulta');
      for (const kind of ordem) {
        await r.consentRecords.save(
          kind === 'accept'
            ? termo(ana.id, 'accept', DEPOIS, MAE)
            : termo(ana.id, 'revoke', ANTES, null),
        );
      }

      expect(await nomes(r)).toEqual(['Ana Adulta']);
    },
  );

  it('Dada revogação só do termo de tratamento, Quando listar, Então o aceite de imagem do representante ainda conta', async () => {
    const r = repos();
    const ana = await salvarAdulto(r, 'Ana Adulta');
    await r.consentRecords.save(termo(ana.id, 'accept', ANTES, MAE, 'image'));
    await r.consentRecords.save(termo(ana.id, 'revoke', DEPOIS, null));

    expect(await nomes(r)).toEqual(['Ana Adulta']);
  });

  it('Dado tratamento aceito em nome próprio e imagem pelo representante, Quando listar, Então o aviso continua por causa da imagem', async () => {
    const r = repos();
    const ana = await salvarAdulto(r, 'Ana Adulta');
    await r.consentRecords.save(termo(ana.id, 'accept', DEPOIS, null));
    await r.consentRecords.save(termo(ana.id, 'accept', ANTES, MAE, 'image'));

    const [item] = await listMajorityReviews(r, NOW);

    expect(item).toMatchObject({
      guardianRelationship: 'mae',
      awaitingTransfer: false,
    });
  });

  it('Dada revogação feita pelo próprio representante, Quando listar, Então não há aviso', async () => {
    const r = repos();
    const ana = await salvarAdulto(r, 'Ana Adulta');
    await r.consentRecords.save(termo(ana.id, 'accept', ANTES, MAE));
    await r.consentRecords.save(termo(ana.id, 'revoke', DEPOIS, MAE));

    expect(await nomes(r)).toEqual([]);
  });

  it('Dado paciente inativo com aceite do representante, Quando listar, Então ele fica fora', async () => {
    const r = repos();
    const ana = await salvarAdulto(r, 'Ana Adulta');
    await r.patients.save(ana.deactivate());
    await r.consentRecords.save(termo(ana.id, 'accept', ANTES, MAE));

    expect(await nomes(r)).toEqual([]);
  });

  it('Dados dois pacientes gravados fora de ordem, Quando listar, Então saem em ordem alfabética', async () => {
    const r = repos();
    for (const nome of ['Zilda Adulta', 'Ana Adulta', 'Marta Adulta']) {
      const paciente = await salvarAdulto(r, nome);
      await r.consentRecords.save(termo(paciente.id, 'accept', ANTES, MAE));
    }

    expect(await nomes(r)).toEqual([
      'Ana Adulta',
      'Marta Adulta',
      'Zilda Adulta',
    ]);
  });

  it('Dado aceite de um representante e outro responsável atual aguardando transferência, Quando listar, Então aparece uma vez, com quem assinou', async () => {
    const r = repos();
    const [mae, tio] = [
      Guardian.create({
        fullName: 'Paula Mãe',
        relationship: 'mae',
        phone: '11999990000',
      }),
      Guardian.create({
        fullName: 'Téo Cônjuge',
        relationship: 'conjuge',
        phone: '11999990001',
      }),
    ];
    await r.guardians.save(mae);
    await r.guardians.save(tio);
    await r.userAccounts.save(
      UserAccount.create({
        email: 'teo@x.com',
        passwordHash: UNSET_PASSWORD_HASH,
        role: 'guardian',
        clinicId: 'c-1',
        guardianId: tio.id,
      }),
    );
    const ana = await salvarAdulto(r, 'Ana Adulta', { guardianId: tio.id });
    await r.consentRecords.save(
      termo(ana.id, 'accept', ANTES, { ...MAE, guardianId: mae.id }),
    );

    const itens = await listMajorityReviews(r, NOW);

    expect(itens).toHaveLength(1);
    expect(itens[0]).toMatchObject({
      guardianName: 'Paula Mãe',
      guardianRelationship: 'mae',
      awaitingTransfer: true,
    });
  });
});

describe('Feature: manter o acesso com o responsável (#372)', () => {
  it('Dado paciente inexistente, Quando manter, Então avisa que o paciente não foi encontrado', async () => {
    await expect(
      keepGuardianAfterMajority(repos(), 'nao-existe', async () => {}, NOW),
    ).rejects.toThrow(/Paciente/);
  });

  it('A recusa para menor explica que o acesso segue com o representante', () => {
    expect(MAJORITY_NOT_REACHED_MESSAGE).toContain('menor de idade');
  });
});
