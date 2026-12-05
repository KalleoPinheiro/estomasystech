import { describe, expect, it } from 'vitest';
import {
  assertPrescriberIsCertificateHolder,
  prescriberMatchesCertificateHolder,
} from '@/domain/clinical/prescription-signature';
import { ForbiddenError } from '@/domain/shared/errors';

/**
 * O nome e o conselho congelados no receituário precisam ser da titular do CPF
 * do certificado (#958, ADR-119): o PDF não nomeia uma e leva a assinatura de outra.
 */
const holder = { name: 'Jeiciele Silva', registry: 'COREN-SP 123456' };

describe('Feature: prescritora impressa = titular do certificado (#958)', () => {
  it('Dado os dois conselhos, Quando compara, Então decide pelo conselho, sem pontuação nem caixa', () => {
    expect(
      prescriberMatchesCertificateHolder(
        { name: 'Outro Nome', registry: 'coren-sp 123.456' },
        holder,
      ),
    ).toBe(true);
    expect(
      prescriberMatchesCertificateHolder(
        { name: 'Jeiciele Silva', registry: 'COREN-SP 999' },
        holder,
      ),
    ).toBe(false);
  });

  it('Dado conselho faltando de um lado, Quando compara, Então decide pelo nome normalizado', () => {
    expect(
      prescriberMatchesCertificateHolder(
        { name: '  jeiciele   SILVA ', registry: null },
        holder,
      ),
    ).toBe(true);
    expect(
      prescriberMatchesCertificateHolder(
        { name: 'Jeiciele Silva', registry: 'COREN-SP 123456' },
        { name: 'Jeiciele Silva', registry: '---' },
      ),
    ).toBe(true);
    expect(
      prescriberMatchesCertificateHolder(
        { name: 'Outra Enfermeira', registry: null },
        holder,
      ),
    ).toBe(false);
    expect(
      prescriberMatchesCertificateHolder(
        { name: '', registry: null },
        { name: '', registry: null },
      ),
    ).toBe(false);
    expect(
      prescriberMatchesCertificateHolder(
        { name: null, registry: null },
        { name: null, registry: null },
      ),
    ).toBe(false);
  });

  it('Dado outra profissional no receituário, Quando confere, Então recusa como proibido', () => {
    expect(() =>
      assertPrescriberIsCertificateHolder(
        { name: 'Jeiciele Silva', registry: 'COREN-SP 123456' },
        holder,
      ),
    ).not.toThrow();
    expect(() =>
      assertPrescriberIsCertificateHolder(
        { name: 'Outra Enfermeira', registry: 'COREN-SP 999' },
        holder,
      ),
    ).toThrow(ForbiddenError);
    expect(() =>
      assertPrescriberIsCertificateHolder(
        { name: 'Outra Enfermeira', registry: 'COREN-SP 999' },
        holder,
      ),
    ).toThrow(
      'O receituário foi emitido em nome de outra profissional; só a titular do CPF cadastrado pode assiná-lo',
    );
  });
});
