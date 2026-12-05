import { beforeAll, describe, expect, it } from 'vitest';
import {
  embedCmsInPreparedPdf,
  type PreparedPadesPdf,
  preparePrescriptionForPades,
} from '@/lib/documents/pades-pdf';
import { verifyPadesPdf } from '@/lib/documents/pades-verify';
import type { PrescriptionDocument } from '@/lib/documents/prescription-pdf';
import {
  buildFakeCmsSignedData,
  createTestIcpIdentity,
  derNode,
  derOid,
  derSequence,
  type TestIcpIdentity,
} from '../../support/fake-icp-cms';

/**
 * Atributos assinados do CMS (RFC 5652 § 5.3, RFC 5035) e busca de cadeia
 * (#958, achados do CodeRabbit no PR 1118).
 */

const DOC: PrescriptionDocument = {
  issuer: {
    name: 'Enf. Maria Silva',
    document: { label: 'CPF', value: '529.982.247-25' },
    registry: 'COREN-SP 123456',
    address: 'Rua das Flores, 100',
  },
  city: 'São Paulo',
  patientName: 'Paciente Teste',
  items: [{ label: 'Curativo hidrocoloide', frequency: 'A cada 48h' }],
  freeText: 'Manter região limpa e seca.',
  signer: { name: 'Maria Silva', registry: 'COREN-SP 123456' },
  issuedOn: '04/12/2026',
  documentNumber: 'RCT-ATTR01',
};
const CPF = '52998224725';
const NOW = new Date('2026-06-01T12:00:00Z');

type CmsOptions = Omit<
  Parameters<typeof buildFakeCmsSignedData>[0],
  'digest' | 'signerCert' | 'signerPrivateKey'
>;

describe('Feature: atributos assinados e cadeia do PAdES ICP-Brasil (#958)', () => {
  let id: TestIcpIdentity;
  let prepared: PreparedPadesPdf;

  beforeAll(async () => {
    id = createTestIcpIdentity({ cn: `MARIA ATTR:${CPF}`, sanCpf: CPF });
    prepared = await preparePrescriptionForPades(DOC, NOW);
  });

  const verifyWith = (options: CmsOptions, trustedCaPems = [id.caPem]) =>
    verifyPadesPdf({
      pdfBytes: embedCmsInPreparedPdf(
        prepared.preparedPdf,
        buildFakeCmsSignedData({
          digest: prepared.sha256Digest,
          signerCert: id.signerCert,
          signerPrivateKey: id.signerPrivateKey,
          ...options,
        }),
      ),
      expectedSignerCpf: CPF,
      trustedCaPems,
      now: NOW,
    });

  describe('ESSCertIDv2 (signingCertificateV2)', () => {
    it.each(['sha256', 'sha512'] as const)(
      'Dado hashAlgorithm %s declarado com o hash certo, Então aceita',
      (certHashAlgorithm) => {
        expect(verifyWith({ certHashAlgorithm }).signerCpf).toBe(CPF);
      },
    );

    it('Dado hashAlgorithm declarado fora da lista, Então recusa', () => {
      expect(() => verifyWith({ certHashAlgorithm: 'unsupported' })).toThrow(
        'signingCertificateV2 ausente ou incompatível',
      );
    });
  });

  describe('content-type', () => {
    it('Dado CMS sem o atributo, Então recusa', () => {
      expect(() => verifyWith({ contentTypeOid: null })).toThrow(
        'Atributo content-type ausente',
      );
    });

    it('Dado OID diferente do eContentType, Então recusa', () => {
      expect(() =>
        verifyWith({ contentTypeOid: '1.2.840.113549.1.9.16.1.4' }),
      ).toThrow('content-type diverge do eContentType');
    });

    it('Dado valor que não é OID, Então recusa', () => {
      expect(() =>
        verifyWith({ rawContentTypeValue: derNode(0x04, Uint8Array.of(1)) }),
      ).toThrow('content-type diverge do eContentType');
    });

    it('Dado encapContentInfo sem OID, Então recusa', () => {
      expect(() => verifyWith({ rawEncapContentInfo: derSequence() })).toThrow(
        'content-type diverge do eContentType',
      );
    });

    it('Dado encapContentInfo com outro tipo, Então recusa', () => {
      expect(() =>
        verifyWith({
          rawEncapContentInfo: derSequence(derOid('1.2.840.113549.1.9.16.1.4')),
        }),
      ).toThrow('content-type diverge do eContentType');
    });
  });

  describe('messageDigest', () => {
    it('Dado o atributo repetido, Então recusa', () => {
      expect(() => verifyWith({ duplicateMessageDigest: true })).toThrow(
        'Atributo assinado repetido',
      );
    });

    it('Dado o atributo com dois valores, Então recusa', () => {
      expect(() => verifyWith({ multiValueMessageDigest: true })).toThrow(
        'messageDigest precisa de exatamente um valor',
      );
    });
  });

  describe('cadeia', () => {
    it('Dada AC autoemitida embutida fora das raízes, Então recusa sem laço infinito', () => {
      const outra = createTestIcpIdentity({ cn: 'OUTRA AC' });
      expect(() =>
        verifyWith({ extraCerts: [id.caCert] }, [outra.caPem]),
      ).toThrow('Cadeia do certificado não confia');
    });

    it('Dada a AC-raiz também embutida no CMS, Então aceita', () => {
      expect(verifyWith({ extraCerts: [id.caCert] }).signerCpf).toBe(CPF);
    });
  });
});
