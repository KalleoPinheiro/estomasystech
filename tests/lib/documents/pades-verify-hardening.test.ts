import { createHash } from 'node:crypto';
import { PDFPage } from 'pdf-lib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  decodeOid,
  encodeDerLength,
  extractCertIssuerRaw,
  readDerNode,
} from '@/lib/documents/asn1';
import {
  embedCmsInPreparedPdf,
  locateSignaturePlaceholder,
  preparePrescriptionForPades,
} from '@/lib/documents/pades-pdf';
import { verifyPadesPdf } from '@/lib/documents/pades-verify';
import {
  type PrescriptionDocument,
  renderPrescriptionPdf,
} from '@/lib/documents/prescription-pdf';
import {
  buildFakeCmsSignedData,
  createTestIcpIdentity,
  derNode,
  derOid,
  derSequence,
} from '../../support/fake-icp-cms';

const BASE_DOC: PrescriptionDocument = {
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
  documentNumber: 'RCT-HARD01',
};

describe('Feature: Endurecimento ASN.1 e PAdES ICP-Brasil (#958)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('valida limites de offset, OID 2.999, OID truncado, tamanho DER 32-bit e issuer v1/v3', () => {
    const sample = Uint8Array.from([0x04, 0x01, 0xaa]);
    expect(() => readDerNode(sample, -1)).toThrow('fora dos limites');
    expect(() => readDerNode(sample, 1.5)).toThrow('fora dos limites');

    expect(decodeOid(Uint8Array.from([0x88, 0x37]))).toBe('2.999');
    expect(() => decodeOid(Uint8Array.from([0x2a, 0x81]))).toThrow(
      'OID ASN.1 truncado',
    );

    expect(encodeDerLength(2 ** 31)).toEqual(
      Uint8Array.from([0x84, 0x80, 0x00, 0x00, 0x00]),
    );
    expect(() => encodeDerLength(-1)).toThrow('fora do intervalo');
    expect(() => encodeDerLength(0x1_0000_0000)).toThrow('fora do intervalo');
    expect(() => encodeDerLength(1.5)).toThrow('fora do intervalo');

    const v3 = createTestIcpIdentity({ cn: 'V3:52998224725' }).signerCert.raw;
    expect(extractCertIssuerRaw(v3).length).toBeGreaterThan(2);

    const v1Issuer = derSequence(derOid('2.5.4.3'));
    const v1Cert = derSequence(
      derSequence(derNode(0x02, Uint8Array.from([1])), derSequence(), v1Issuer),
    );
    expect(extractCertIssuerRaw(v1Cert)).toEqual(v1Issuer);
  });

  it('localiza /ByteRange e /Contents antes de /SubFilter via /V e rejeita /V quebrado', () => {
    const reorderedPdf = new TextEncoder().encode(
      [
        '1 0 obj\n<< /Type /Annot /FT /Sig /V 2 0 R >>\nendobj',
        '2 0 obj\n<< /ByteRange [0 99 100 5] /Contents <0000> /SubFilter /ETSI.CAdES.detached >>\nendobj',
      ].join('\n'),
    );
    const offsets = locateSignaturePlaceholder(reorderedPdf);
    expect(
      Buffer.from(
        reorderedPdf.subarray(offsets.byteRangeStart, offsets.byteRangeEnd),
      ).toString('latin1'),
    ).toBe('[0 99 100 5]');

    const missingTarget = new TextEncoder().encode(
      '1 0 obj\n<< /FT /Sig /V 99 0 R >>\nendobj',
    );
    expect(() => locateSignaturePlaceholder(missingTarget)).toThrow(
      'Objeto /Sig referenciado por /V',
    );

    const truncatedTarget = new TextEncoder().encode(
      '1 0 obj\n<< /FT /Sig /V 2 0 R >>\nendobj\n2 0 obj\n<< /SubFilter /ETSI.CAdES.detached',
    );
    expect(() => locateSignaturePlaceholder(truncatedTarget)).toThrow(
      'truncado sem endobj',
    );

    const notAdRb = new TextEncoder().encode(
      '9 0 obj\n<< sem endobj\n1 0 obj\n<< /FT /Sig /V 2 0 R >>\nendobj\n2 0 obj\n<< /SubFilter /adbe.pkcs7.detached >>\nendobj',
    );
    expect(() => locateSignaturePlaceholder(notAdRb)).toThrow(
      'Dicionário PAdES (/ETSI.CAdES.detached)',
    );
  });

  it('omite aviso de assinatura digital na renderização comum e usa fuso explícito no PAdES', async () => {
    const drawn: string[] = [];
    const origDrawText = PDFPage.prototype.drawText;
    vi.spyOn(PDFPage.prototype, 'drawText').mockImplementation(function (
      this: PDFPage,
      text,
      opts,
    ) {
      drawn.push(String(text));
      return origDrawText.call(this, text, opts);
    });

    await renderPrescriptionPdf(BASE_DOC);
    expect(
      drawn.some((line) => line.includes('Documento assinado digitalmente')),
    ).toBe(false);

    drawn.length = 0;
    await preparePrescriptionForPades(
      BASE_DOC,
      new Date('2026-12-04T15:30:00Z'),
      'America/Sao_Paulo',
    );
    expect(
      drawn.some((line) =>
        line.includes('Data da assinatura: 04/12/2026 12:30'),
      ),
    ).toBe(true);
  });

  it('exige âncoras confiáveis e rejeita AC intermediária ou raiz vencida', async () => {
    const valid = createTestIcpIdentity({
      cn: 'MARIA:52998224725',
      sanCpf: '52998224725',
      validFrom: new Date('2025-01-01T00:00:00Z'),
      validTo: new Date('2028-01-01T00:00:00Z'),
    });
    const prepared = await preparePrescriptionForPades(
      BASE_DOC,
      new Date('2026-06-01T12:00:00Z'),
    );
    const validPdf = embedCmsInPreparedPdf(
      prepared.preparedPdf,
      buildFakeCmsSignedData({
        digest: prepared.sha256Digest,
        signerCert: valid.signerCert,
        signerPrivateKey: valid.signerPrivateKey,
      }),
    );

    expect(() =>
      verifyPadesPdf({
        pdfBytes: validPdf,
        expectedSignerCpf: '52998224725',
        trustedCaPems: [],
        now: new Date('2026-06-01T12:00:00Z'),
      }),
    ).toThrow('Âncoras de confiança ICP-Brasil são obrigatórias');

    const expiredInter = createTestIcpIdentity({
      cn: 'MARIA:52998224725',
      sanCpf: '52998224725',
      withIntermediate: true,
      validFrom: new Date('2025-01-01T00:00:00Z'),
      intermediateValidTo: new Date('2025-12-31T00:00:00Z'),
      validTo: new Date('2028-01-01T00:00:00Z'),
    });
    const interPdf = embedCmsInPreparedPdf(
      prepared.preparedPdf,
      buildFakeCmsSignedData({
        digest: prepared.sha256Digest,
        signerCert: expiredInter.signerCert,
        signerPrivateKey: expiredInter.signerPrivateKey,
        extraCerts: expiredInter.intermediateCert
          ? [expiredInter.intermediateCert]
          : [],
      }),
    );
    expect(() =>
      verifyPadesPdf({
        pdfBytes: interPdf,
        expectedSignerCpf: '52998224725',
        trustedCaPems: [expiredInter.caPem],
        now: new Date('2026-06-01T12:00:00Z'),
      }),
    ).toThrow('Cadeia do certificado não confia');

    const expiredRoot = createTestIcpIdentity({
      cn: 'MARIA:52998224725',
      sanCpf: '52998224725',
      validFrom: new Date('2025-01-01T00:00:00Z'),
      caValidTo: new Date('2025-12-31T00:00:00Z'),
      validTo: new Date('2028-01-01T00:00:00Z'),
    });
    const rootPdf = embedCmsInPreparedPdf(
      prepared.preparedPdf,
      buildFakeCmsSignedData({
        digest: prepared.sha256Digest,
        signerCert: expiredRoot.signerCert,
        signerPrivateKey: expiredRoot.signerPrivateKey,
      }),
    );
    expect(() =>
      verifyPadesPdf({
        pdfBytes: rootPdf,
        expectedSignerCpf: '52998224725',
        trustedCaPems: [expiredRoot.caPem],
        now: new Date('2026-06-01T12:00:00Z'),
      }),
    ).toThrow('Cadeia do certificado não confia');
  });

  it('desambigua emissor+serial e valida signatureAlgorithm, signingCertificateV2 e sigPolicyId', async () => {
    const idA = createTestIcpIdentity({
      cn: 'MARIA A:52998224725',
      sanCpf: '52998224725',
      caNameOverride: 'AC Alfa',
      serialNumber: 4242,
    });
    const idB = createTestIcpIdentity({
      cn: 'MARIA B:52998224725',
      sanCpf: '52998224725',
      caNameOverride: 'AC Beta',
      serialNumber: 4242,
    });
    const prepared = await preparePrescriptionForPades(
      BASE_DOC,
      new Date('2026-06-01T12:00:00Z'),
    );

    const collisionPdf = embedCmsInPreparedPdf(
      prepared.preparedPdf,
      buildFakeCmsSignedData({
        digest: prepared.sha256Digest,
        signerCert: idB.signerCert,
        signerPrivateKey: idB.signerPrivateKey,
        extraCerts: [idA.signerCert],
        // MARIA A primeiro: um seletor só por serial pegaria a errada.
        certsOrder: 'signer-last',
      }),
    );
    expect(
      verifyPadesPdf({
        pdfBytes: collisionPdf,
        expectedSignerCpf: '52998224725',
        trustedCaPems: [idB.caPem],
        now: new Date('2026-06-01T12:00:00Z'),
      }).signerCertSubject,
    ).toContain('MARIA B');

    const badSigAlg = embedCmsInPreparedPdf(
      prepared.preparedPdf,
      buildFakeCmsSignedData({
        digest: prepared.sha256Digest,
        signerCert: idA.signerCert,
        signerPrivateKey: idA.signerPrivateKey,
        overrideSigAlgOid: '1.2.840.113549.1.1.13',
      }),
    );
    expect(() =>
      verifyPadesPdf({
        pdfBytes: badSigAlg,
        expectedSignerCpf: '52998224725',
        trustedCaPems: [idA.caPem],
        now: new Date('2026-06-01T12:00:00Z'),
      }),
    ).toThrow('Algoritmo de assinatura incompatível');

    const noCertV2 = embedCmsInPreparedPdf(
      prepared.preparedPdf,
      buildFakeCmsSignedData({
        digest: prepared.sha256Digest,
        signerCert: idA.signerCert,
        signerPrivateKey: idA.signerPrivateKey,
        omitSigningCertV2: true,
      }),
    );
    expect(() =>
      verifyPadesPdf({
        pdfBytes: noCertV2,
        expectedSignerCpf: '52998224725',
        trustedCaPems: [idA.caPem],
        now: new Date('2026-06-01T12:00:00Z'),
      }),
    ).toThrow('signingCertificateV2 ausente ou incompatível');

    const wrongCertV2 = embedCmsInPreparedPdf(
      prepared.preparedPdf,
      buildFakeCmsSignedData({
        digest: prepared.sha256Digest,
        signerCert: idA.signerCert,
        signerPrivateKey: idA.signerPrivateKey,
        overrideCertHash: new Uint8Array(
          createHash('sha256').update(idB.signerCert.raw).digest(),
        ),
      }),
    );
    expect(() =>
      verifyPadesPdf({
        pdfBytes: wrongCertV2,
        expectedSignerCpf: '52998224725',
        trustedCaPems: [idA.caPem],
        now: new Date('2026-06-01T12:00:00Z'),
      }),
    ).toThrow('signingCertificateV2 ausente ou incompatível');

    const badPolicy = embedCmsInPreparedPdf(
      prepared.preparedPdf,
      buildFakeCmsSignedData({
        digest: prepared.sha256Digest,
        signerCert: idA.signerCert,
        signerPrivateKey: idA.signerPrivateKey,
        sigPolicyOid: '1.2.3.4.5',
      }),
    );
    expect(() =>
      verifyPadesPdf({
        pdfBytes: badPolicy,
        expectedSignerCpf: '52998224725',
        trustedCaPems: [idA.caPem],
        now: new Date('2026-06-01T12:00:00Z'),
      }),
    ).toThrow('Política de assinatura ICP-Brasil');
  });

  it('cobre /FT /Sig sem /V, objeto sem endobj e atributos AD-RB estruturalmente malformados', async () => {
    expect(() =>
      locateSignaturePlaceholder(
        new TextEncoder().encode('1 0 obj\n<< /FT /Sig sem endobj'),
      ),
    ).toThrow('Dicionário PAdES (/FT /Sig com /V)');

    expect(() =>
      locateSignaturePlaceholder(
        new TextEncoder().encode('1 0 obj\n<< /FT /Sig >>\nendobj'),
      ),
    ).toThrow('Dicionário PAdES (/FT /Sig com /V)');

    const id = createTestIcpIdentity({
      cn: 'MARIA MALFORMED:52998224725',
      sanCpf: '52998224725',
    });
    const prepared = await preparePrescriptionForPades(
      BASE_DOC,
      new Date('2026-06-01T12:00:00Z'),
    );

    const malformedCertV2 = embedCmsInPreparedPdf(
      prepared.preparedPdf,
      buildFakeCmsSignedData({
        digest: prepared.sha256Digest,
        signerCert: id.signerCert,
        signerPrivateKey: id.signerPrivateKey,
        malformedSigningCertV2: true,
      }),
    );
    expect(() =>
      verifyPadesPdf({
        pdfBytes: malformedCertV2,
        expectedSignerCpf: '52998224725',
        trustedCaPems: [id.caPem],
        now: new Date('2026-06-01T12:00:00Z'),
      }),
    ).toThrow('signingCertificateV2 ausente ou incompatível');

    const malformedPolicy = embedCmsInPreparedPdf(
      prepared.preparedPdf,
      buildFakeCmsSignedData({
        digest: prepared.sha256Digest,
        signerCert: id.signerCert,
        signerPrivateKey: id.signerPrivateKey,
        malformedSigPolicy: true,
      }),
    );
    expect(() =>
      verifyPadesPdf({
        pdfBytes: malformedPolicy,
        expectedSignerCpf: '52998224725',
        trustedCaPems: [id.caPem],
        now: new Date('2026-06-01T12:00:00Z'),
      }),
    ).toThrow('Política de assinatura ICP-Brasil');
  });

  it('cobre serial DER com byte 0x00, obj sem fechamento e ESSCertIDv2 sem octet hash', async () => {
    expect(() =>
      locateSignaturePlaceholder(
        new TextEncoder().encode('1 0 obj\n<< /FT /Sig sem fechamento'),
      ),
    ).toThrow('Dicionário PAdES (/FT /Sig com /V)');

    const highSerialId = createTestIcpIdentity({
      cn: 'MARIA SERIAL ALTO:52998224725',
      sanCpf: '52998224725',
      serialNumber: 0x8001,
    });
    const prepared = await preparePrescriptionForPades(
      BASE_DOC,
      new Date('2026-06-01T12:00:00Z'),
    );
    const signed = embedCmsInPreparedPdf(
      prepared.preparedPdf,
      buildFakeCmsSignedData({
        digest: prepared.sha256Digest,
        signerCert: highSerialId.signerCert,
        signerPrivateKey: highSerialId.signerPrivateKey,
      }),
    );
    expect(
      verifyPadesPdf({
        pdfBytes: signed,
        expectedSignerCpf: '52998224725',
        trustedCaPems: [highSerialId.caPem],
        now: new Date('2026-06-01T12:00:00Z'),
      }).signerCpf,
    ).toBe('52998224725');

    const noHashCertV2 = embedCmsInPreparedPdf(
      prepared.preparedPdf,
      buildFakeCmsSignedData({
        digest: prepared.sha256Digest,
        signerCert: highSerialId.signerCert,
        signerPrivateKey: highSerialId.signerPrivateKey,
        malformedSigningCertV2: 'no-hash',
      }),
    );
    expect(() =>
      verifyPadesPdf({
        pdfBytes: noHashCertV2,
        expectedSignerCpf: '52998224725',
        trustedCaPems: [highSerialId.caPem],
        now: new Date('2026-06-01T12:00:00Z'),
      }),
    ).toThrow('signingCertificateV2 ausente ou incompatível');
  });
});
