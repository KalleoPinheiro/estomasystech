import { describe, expect, it } from 'vitest';
import {
  assertCanSignPrescription,
  extractCpfFromSubject,
  resolveExpectedSignerCpf,
  signatureDocumentAlias,
  stripCpfFromCertSubject,
} from '@/domain/clinical/prescription-signature';
import { ForbiddenError, ValidationError } from '@/domain/shared/errors';

describe('Feature: Assinatura digital ICP-Brasil no receituário (domínio)', () => {
  it('permite assinatura apenas pela profissional emissora antes de assinar ou anonimizar', () => {
    expect(() =>
      assertCanSignPrescription({
        actorRole: 'profissional',
        actorSubject: 'user-1',
        issuedBy: 'user-1',
        isAnonymized: false,
        alreadySigned: false,
      }),
    ).not.toThrow();

    expect(() =>
      assertCanSignPrescription({
        actorRole: 'company_admin',
        actorSubject: 'user-1',
        issuedBy: 'user-1',
        isAnonymized: false,
        alreadySigned: false,
      }),
    ).not.toThrow();
  });

  it('recusa atendente, super_admin, outro emissor, anonimizado ou já assinado', () => {
    expect(() =>
      assertCanSignPrescription({
        actorRole: 'atendente',
        actorSubject: 'user-1',
        issuedBy: 'user-1',
        isAnonymized: false,
        alreadySigned: false,
      }),
    ).toThrow(ForbiddenError);

    expect(() =>
      assertCanSignPrescription({
        actorRole: 'super_admin',
        actorSubject: 'user-1',
        issuedBy: 'user-1',
        isAnonymized: false,
        alreadySigned: false,
      }),
    ).toThrow(ForbiddenError);

    expect(() =>
      assertCanSignPrescription({
        actorRole: 'profissional',
        actorSubject: 'user-2',
        issuedBy: 'user-1',
        isAnonymized: false,
        alreadySigned: false,
      }),
    ).toThrow(ForbiddenError);

    expect(() =>
      assertCanSignPrescription({
        actorRole: 'profissional',
        actorSubject: 'user-1',
        issuedBy: 'user-1',
        isAnonymized: true,
        alreadySigned: false,
      }),
    ).toThrow(ValidationError);

    expect(() =>
      assertCanSignPrescription({
        actorRole: 'profissional',
        actorSubject: 'user-1',
        issuedBy: 'user-1',
        isAnonymized: false,
        alreadySigned: true,
      }),
    ).toThrow(ValidationError);
  });

  it('resolve o CPF esperado para autônoma e recusa empresa CNPJ ou autônoma sem CPF', () => {
    expect(
      resolveExpectedSignerCpf({ kind: 'individual', cpf: '529.982.247-25' }),
    ).toBe('52998224725');

    expect(() =>
      resolveExpectedSignerCpf({ kind: 'company', cpf: null }),
    ).toThrow(ValidationError);

    expect(() =>
      resolveExpectedSignerCpf({ kind: 'individual', cpf: null }),
    ).toThrow(ValidationError);
  });

  it('extrai CPF do Subject nos dois formatos ICP-Brasil e rejeita CPF inválido', () => {
    expect(
      extractCpfFromSubject(
        'CN=MARIA ENFERMEIRA\nserialNumber=52998224725\nO=ICP-Brasil',
      ),
    ).toBe('52998224725');

    expect(
      extractCpfFromSubject(
        'C=BR, O=ICP-Brasil, CN=MARIA ENFERMEIRA:52998224725',
      ),
    ).toBe('52998224725');

    expect(
      extractCpfFromSubject('CN=MARIA, serialNumber=CPF:52998224725'),
    ).toBe('52998224725');

    expect(extractCpfFromSubject('CN=MARIA:11111111111')).toBeNull();
    expect(extractCpfFromSubject('CN=MARIA SEM CPF')).toBeNull();
  });

  it('remove o CPF do Subject na retenção de 20 anos preservando nome e atributos', () => {
    expect(
      stripCpfFromCertSubject(
        'C=BR\nO=ICP-Brasil\nCN=MARIA ENFERMEIRA:52998224725\nserialNumber=52998224725',
      ),
    ).toBe('C=BR\nO=ICP-Brasil\nCN=MARIA ENFERMEIRA');

    expect(
      stripCpfFromCertSubject(
        'CN=MARIA ENFERMEIRA:52998224725, serialNumber=52998224725, O=ICP-Brasil',
      ),
    ).toBe('CN=MARIA ENFERMEIRA, O=ICP-Brasil');
  });

  it('gera alias de assinatura sem nome do paciente nem dado clínico', () => {
    expect(signatureDocumentAlias('RCT-12345678')).toBe(
      'Receituario RCT-12345678.pdf',
    );
  });

  it('detalha mensagens de erro e valida bordas estritas de RDN no Subject', () => {
    expect(() =>
      assertCanSignPrescription({
        actorRole: 'atendente',
        actorSubject: 'u1',
        issuedBy: 'u1',
        isAnonymized: false,
        alreadySigned: false,
      }),
    ).toThrow('Apenas profissional');
    expect(() =>
      assertCanSignPrescription({
        actorRole: 'profissional',
        actorSubject: 'u2',
        issuedBy: 'u1',
        isAnonymized: false,
        alreadySigned: false,
      }),
    ).toThrow('Somente a profissional que emitiu');
    expect(() =>
      assertCanSignPrescription({
        actorRole: 'profissional',
        actorSubject: 'u1',
        issuedBy: 'u1',
        isAnonymized: true,
        alreadySigned: false,
      }),
    ).toThrow('anonimizado');
    expect(() =>
      assertCanSignPrescription({
        actorRole: 'profissional',
        actorSubject: 'u1',
        issuedBy: 'u1',
        isAnonymized: false,
        alreadySigned: true,
      }),
    ).toThrow('já possui assinatura');
    expect(() =>
      resolveExpectedSignerCpf({ kind: 'company', cpf: null }),
    ).toThrow('profissional autônoma');
    expect(() =>
      resolveExpectedSignerCpf({ kind: 'individual', cpf: null }),
    ).toThrow('Cadastre o CPF');

    expect(extractCpfFromSubject('CN=MARIA:52998224725x')).toBeNull();
    expect(extractCpfFromSubject('serialNumber=52998224725x')).toBeNull();
    expect(extractCpfFromSubject('XserialNumber=52998224725')).toBeNull();
    expect(extractCpfFromSubject('XCN=MARIA:52998224725')).toBeNull();
    expect(extractCpfFromSubject(' , ')).toBeNull();
    expect(
      stripCpfFromCertSubject(
        'CN=MARIA:52998224725x, OU=serialNumber=12345678909',
      ),
    ).toBe('CN=MARIA:52998224725x, OU=serialNumber=12345678909');
  });
});
