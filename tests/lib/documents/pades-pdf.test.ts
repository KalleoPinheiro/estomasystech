import { createHash, generateKeyPairSync } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  decodeOid,
  encodeDerLength,
  extractCertIssuerRaw,
  extractCertSerialBytes,
  extractIcpBrasilCpfFromCertDer,
  readDerNode,
} from '@/lib/documents/asn1';
import {
  computeByteRangeDigest,
  embedCmsInPreparedPdf,
  locateSignaturePlaceholder,
  parseByteRange,
  preparePrescriptionForPades,
  SIGNATURE_PLACEHOLDER_BYTES,
} from '@/lib/documents/pades-pdf';
import { verifyPadesPdf } from '@/lib/documents/pades-verify';
import type { PrescriptionDocument } from '@/lib/documents/prescription-pdf';
import {
  buildFakeCmsSignedData,
  createTestIcpIdentity,
  derNode,
  derOid,
  derSequence,
  derSet,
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
  documentNumber: 'RCT-AABBCCDD',
};

describe('Feature: Motor ASN.1 e PAdES ICP-Brasil para receituário (#958)', () => {
  it('decodifica ASN.1 DER, tamanho longo e rejeita buffers inválidos', () => {
    const longContent = new Uint8Array(300).fill(0x41);
    const wrapped = derNode(0x04, longContent);
    const parsed = readDerNode(wrapped);
    expect(parsed.content.length).toBe(300);
    expect(encodeDerLength(300)).toEqual(Uint8Array.from([0x82, 0x01, 0x2c]));

    expect(() => readDerNode(new Uint8Array(0), 0)).toThrow('fora dos limites');
    expect(() => readDerNode(Uint8Array.from([0x04]), 0)).toThrow(
      'ao ler tamanho',
    );
    expect(() => readDerNode(Uint8Array.from([0x30, 0x80]), 0)).toThrow(
      'tamanho inválido',
    );
    expect(() => readDerNode(Uint8Array.from([0x04, 0x05, 0x01]), 0)).toThrow(
      'além do buffer',
    );
    expect(() => decodeOid(new Uint8Array(0))).toThrow('OID ASN.1 vazio');
    expect(extractIcpBrasilCpfFromCertDer(Uint8Array.from([0xff]))).toBeNull();
  });

  it('extrai CPF do otherName ICP-Brasil e ignora certificado sem SAN ou com CPF inválido', () => {
    const withSan = createTestIcpIdentity({
      cn: 'MARIA SILVA',
      sanCpf: '52998224725',
    });
    expect(extractIcpBrasilCpfFromCertDer(withSan.signerCert.raw)).toBe(
      '52998224725',
    );
    expect(extractIcpBrasilCpfFromCertDer(withSan.caCert.raw)).toBeNull();

    const plainCert = createTestIcpIdentity({ cn: 'SEM CPF' });
    expect(extractIcpBrasilCpfFromCertDer(plainCert.signerCert.raw)).toBeNull();
    expect(
      extractCertSerialBytes(plainCert.signerCert.raw).length,
    ).toBeGreaterThan(0);

    const badSanCpf = createTestIcpIdentity({
      cn: 'CPF INVALIDO',
      sanCpf: '11111111111',
    });
    expect(extractIcpBrasilCpfFromCertDer(badSanCpf.signerCert.raw)).toBeNull();
  });

  it('prepara o PDF, incorpora CMS, verifica integridade/CPF/cadeia e detecta adulteração', async () => {
    const id = createTestIcpIdentity({
      cn: 'MARIA SILVA:52998224725',
      serialCpf: '52998224725',
      sanCpf: '52998224725',
    });
    const signedAt = new Date('2026-12-04T13:00:00Z');
    const prepared = await preparePrescriptionForPades(BASE_DOC, signedAt);

    const cmsDer = buildFakeCmsSignedData({
      digest: prepared.sha256Digest,
      signerCert: id.signerCert,
      signerPrivateKey: id.signerPrivateKey,
      extraCerts: [id.caCert],
    });
    const signedPdf = embedCmsInPreparedPdf(prepared.preparedPdf, cmsDer);

    const verified = verifyPadesPdf({
      pdfBytes: signedPdf,
      expectedSignerCpf: '52998224725',
      now: new Date('2026-06-01T00:00:00Z'),
      trustedCaPems: [id.caPem],
    });
    expect(verified.signerCpf).toBe('52998224725');
    expect(verified.signerCertSubject).toContain('MARIA SILVA');
    expect(verified.signedPdfSha256).toHaveLength(64);

    // Fallback por Subject (sem extensão SAN) e assinatura SHA-512 sem registry.
    const subjectOnly = createTestIcpIdentity({
      cn: 'MARIA SUBJECT:52998224725',
      serialCpf: '52998224725',
    });
    const preparedNoReg = await preparePrescriptionForPades(
      { ...BASE_DOC, signer: { name: 'Maria Silva', registry: null } },
      signedAt,
    );
    const offsets512 = locateSignaturePlaceholder(preparedNoReg.preparedPdf);
    const br512 = parseByteRange(preparedNoReg.preparedPdf, offsets512);
    const sha512 = new Uint8Array(
      createHash('sha512')
        .update(preparedNoReg.preparedPdf.subarray(0, br512[1]))
        .update(
          preparedNoReg.preparedPdf.subarray(br512[2], br512[2] + br512[3]),
        )
        .digest(),
    );
    const cms512 = buildFakeCmsSignedData({
      digest: sha512,
      signerCert: subjectOnly.signerCert,
      signerPrivateKey: subjectOnly.signerPrivateKey,
      hashAlgorithm: 'sha512',
    });
    const signed512 = embedCmsInPreparedPdf(preparedNoReg.preparedPdf, cms512);
    expect(
      verifyPadesPdf({
        pdfBytes: signed512,
        expectedSignerCpf: '52998224725',
        trustedCaPems: [subjectOnly.caPem],
        now: new Date('2026-06-01T00:00:00Z'),
      }).signerCpf,
    ).toBe('52998224725');

    // Adulteração de 1 byte fora de /Contents invalida o digest do PDF.
    const tampered = new Uint8Array(signedPdf);
    tampered[10] ^= 0xff;
    expect(() =>
      verifyPadesPdf({
        pdfBytes: tampered,
        expectedSignerCpf: '52998224725',
        trustedCaPems: [id.caPem],
        now: new Date('2026-06-01T00:00:00Z'),
      }),
    ).toThrow('diverge do messageDigest');
  });

  it('rejeita assinatura criptográfica corrompida, certificado vencido, CPF trocado e CA não confiável', async () => {
    const id = createTestIcpIdentity({
      cn: 'MARIA:52998224725',
      sanCpf: '52998224725',
      validFrom: new Date('2025-01-01T00:00:00Z'),
      validTo: new Date('2026-01-01T00:00:00Z'),
    });
    const otherKeys = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const otherCa = createTestIcpIdentity({ cn: 'OUTRA AC' });
    const prepared = await preparePrescriptionForPades(
      BASE_DOC,
      new Date('2025-06-01T12:00:00Z'),
    );

    const wrongKeyCms = buildFakeCmsSignedData({
      digest: prepared.sha256Digest,
      signerCert: id.signerCert,
      signerPrivateKey: otherKeys.privateKey,
    });
    expect(() =>
      verifyPadesPdf({
        pdfBytes: embedCmsInPreparedPdf(prepared.preparedPdf, wrongKeyCms),
        expectedSignerCpf: '52998224725',
        trustedCaPems: [id.caPem],
        now: new Date('2025-06-01T00:00:00Z'),
      }),
    ).toThrow('Assinatura criptográfica CMS inválida');

    const validCms = buildFakeCmsSignedData({
      digest: prepared.sha256Digest,
      signerCert: id.signerCert,
      signerPrivateKey: id.signerPrivateKey,
    });
    const validPdf = embedCmsInPreparedPdf(prepared.preparedPdf, validCms);

    expect(() =>
      verifyPadesPdf({
        pdfBytes: validPdf,
        expectedSignerCpf: '52998224725',
        trustedCaPems: [id.caPem],
        now: new Date('2027-01-01T00:00:00Z'),
      }),
    ).toThrow('fora da validade');

    expect(() =>
      verifyPadesPdf({
        pdfBytes: validPdf,
        expectedSignerCpf: '98765432100',
        trustedCaPems: [id.caPem],
        now: new Date('2025-06-01T00:00:00Z'),
      }),
    ).toThrow('CPF do certificado ICP-Brasil difere');

    expect(() =>
      verifyPadesPdf({
        pdfBytes: validPdf,
        expectedSignerCpf: '52998224725',
        now: new Date('2025-06-01T00:00:00Z'),
        trustedCaPems: [otherCa.caPem],
      }),
    ).toThrow('Cadeia do certificado não confia');
  });

  it('rejeita placeholders inválidos, CMS maior que o slot e estruturas CMS malformadas', async () => {
    const id = createTestIcpIdentity({
      cn: 'MARIA:52998224725',
      sanCpf: '52998224725',
    });
    const prepared = await preparePrescriptionForPades(
      BASE_DOC,
      new Date('2026-12-04T13:00:00Z'),
    );

    expect(() =>
      locateSignaturePlaceholder(new TextEncoder().encode('%PDF-1.7\n')),
    ).toThrow('Dicionário PAdES');

    expect(() =>
      locateSignaturePlaceholder(
        new TextEncoder().encode(
          '1 0 obj\n<< /FT /Sig /V 2 0 R >>\nendobj\n2 0 obj\n<< /SubFilter /ETSI.CAdES.detached >>\nendobj',
        ),
      ),
    ).toThrow('Marcadores /ByteRange');

    expect(() =>
      embedCmsInPreparedPdf(
        prepared.preparedPdf,
        new Uint8Array(SIGNATURE_PLACEHOLDER_BYTES + 1),
      ),
    ).toThrow('excede o espaço reservado');

    const offsets = locateSignaturePlaceholder(prepared.preparedPdf);
    expect(
      computeByteRangeDigest(
        prepared.preparedPdf,
        parseByteRange(prepared.preparedPdf, offsets),
      ),
    ).toEqual(prepared.sha256Digest);

    const badBrBytes = new Uint8Array(prepared.preparedPdf);
    const badText = Buffer.from(
      '[0 abc 1 2]'.padEnd(offsets.byteRangeEnd - offsets.byteRangeStart, ' '),
      'latin1',
    );
    badText.copy(badBrBytes, offsets.byteRangeStart);
    expect(() => parseByteRange(badBrBytes, offsets)).toThrow(
      '/ByteRange inválido',
    );

    const mismatchedBr = new Uint8Array(prepared.preparedPdf);
    const mismatchText = Buffer.from(
      '[0 1 2 3]'.padEnd(offsets.byteRangeEnd - offsets.byteRangeStart, ' '),
      'latin1',
    );
    mismatchText.copy(mismatchedBr, offsets.byteRangeStart);
    expect(() => parseByteRange(mismatchedBr, offsets)).toThrow(
      'não corresponde ao bloco',
    );

    const notSignedData = derSequence(
      derOid('1.2.840.113549.1.7.1'),
      derNode(0xa0, derSequence()),
    );
    expect(() =>
      verifyPadesPdf({
        pdfBytes: embedCmsInPreparedPdf(prepared.preparedPdf, notSignedData),
        expectedSignerCpf: '52998224725',
        trustedCaPems: [id.caPem],
      }),
    ).toThrow('não é SignedData');

    const noCertsCms = derSequence(
      derOid('1.2.840.113549.1.7.2'),
      derNode(
        0xa0,
        derSequence(
          derNode(0x02, Uint8Array.from([1])),
          derSet(),
          derSequence(),
        ),
      ),
    );
    expect(() =>
      verifyPadesPdf({
        pdfBytes: embedCmsInPreparedPdf(prepared.preparedPdf, noCertsCms),
        expectedSignerCpf: '52998224725',
        trustedCaPems: [id.caPem],
      }),
    ).toThrow('Certificados ausentes');

    const wrongSidCms = buildFakeCmsSignedData({
      digest: prepared.sha256Digest,
      signerCert: id.signerCert,
      signerPrivateKey: id.signerPrivateKey,
      wrongIssuerSerial: 99999,
    });
    expect(() =>
      verifyPadesPdf({
        pdfBytes: embedCmsInPreparedPdf(prepared.preparedPdf, wrongSidCms),
        expectedSignerCpf: '52998224725',
        trustedCaPems: [id.caPem],
      }),
    ).toThrow('não encontrado no bloco CMS');
  });

  it('cobre cadeia com AC intermediária e desvios estruturais ASN.1/CMS', async () => {
    const chainId = createTestIcpIdentity({
      cn: 'MARIA CADEIA:52998224725',
      sanCpf: '52998224725',
      withIntermediate: true,
    });
    const prepared = await preparePrescriptionForPades(
      BASE_DOC,
      new Date('2026-12-04T13:00:00Z'),
    );
    const chainCms = buildFakeCmsSignedData({
      digest: prepared.sha256Digest,
      signerCert: chainId.signerCert,
      signerPrivateKey: chainId.signerPrivateKey,
      extraCerts: chainId.intermediateCert ? [chainId.intermediateCert] : [],
    });
    const verified = verifyPadesPdf({
      pdfBytes: embedCmsInPreparedPdf(prepared.preparedPdf, chainCms),
      expectedSignerCpf: '52998224725',
      now: new Date('2026-06-01T00:00:00Z'),
      trustedCaPems: [chainId.caPem],
    });
    expect(verified.signerCpf).toBe('52998224725');

    // v1 sem [0] version e SAN sem otherName ICP-Brasil válido
    const v1Cert = derSequence(
      derSequence(derNode(0x02, Uint8Array.from([0x07]))),
    );
    expect(extractCertSerialBytes(v1Cert)).toEqual(Uint8Array.from([0x07]));

    const sanNonMatching = derSequence(
      derSequence(
        derNode(0xa0, derNode(0x02, Uint8Array.from([2]))),
        derNode(0x02, Uint8Array.from([1])),
        derSequence(),
        derSequence(),
        derSequence(),
        derSequence(),
        derSequence(),
        derNode(
          0xa3,
          derSequence(
            derSequence(derOid('2.5.29.17')),
            derSequence(
              derOid('2.5.29.17'),
              derNode(
                0x04,
                derSequence(
                  derNode(0x82, new TextEncoder().encode('example.com')),
                  derNode(
                    0xa0,
                    derOid('1.2.3.4'),
                    derNode(0xa0, derNode(0x0c)),
                  ),
                  derNode(0xa0, derNode(0x02, Uint8Array.from([1]))),
                ),
              ),
            ),
          ),
        ),
      ),
    );
    expect(extractIcpBrasilCpfFromCertDer(sanNonMatching)).toBeNull();

    const makeCmsWithSignerInfo = (signerInfo: Uint8Array) =>
      derSequence(
        derOid('1.2.840.113549.1.7.2'),
        derNode(
          0xa0,
          derSequence(
            derNode(0x02, Uint8Array.from([1])),
            derSet(),
            derSequence(),
            derNode(0xa0, chainId.signerCert.raw),
            derSet(signerInfo),
          ),
        ),
      );

    expect(() =>
      verifyPadesPdf({
        pdfBytes: embedCmsInPreparedPdf(
          prepared.preparedPdf,
          derSequence(
            derOid('1.2.840.113549.1.7.2'),
            derNode(
              0xa0,
              derSequence(
                derNode(0x02, Uint8Array.from([1])),
                derSet(),
                derSequence(),
                derNode(0xa0, chainId.signerCert.raw),
                derSet(),
              ),
            ),
          ),
        ),
        expectedSignerCpf: '52998224725',
        trustedCaPems: [chainId.caPem],
      }),
    ).toThrow('SignerInfo ausente');

    const serialSid = derSequence(
      extractCertIssuerRaw(chainId.signerCert.raw),
      derNode(0x02, extractCertSerialBytes(chainId.signerCert.raw)),
    );
    const badDigestCms = makeCmsWithSignerInfo(
      derSequence(
        derNode(0x02, Uint8Array.from([1])),
        serialSid,
        derSequence(derOid('1.3.14.3.2.26')),
      ),
    );
    expect(() =>
      verifyPadesPdf({
        pdfBytes: embedCmsInPreparedPdf(prepared.preparedPdf, badDigestCms),
        expectedSignerCpf: '52998224725',
        trustedCaPems: [chainId.caPem],
      }),
    ).toThrow('Algoritmo de hash não suportado');

    const sha256Alg = derSequence(derOid('2.16.840.1.101.3.4.2.1'));
    const noAttrsCms = makeCmsWithSignerInfo(
      derSequence(derNode(0x02, Uint8Array.from([1])), serialSid, sha256Alg),
    );
    expect(() =>
      verifyPadesPdf({
        pdfBytes: embedCmsInPreparedPdf(prepared.preparedPdf, noAttrsCms),
        expectedSignerCpf: '52998224725',
        trustedCaPems: [chainId.caPem],
      }),
    ).toThrow('Atributos assinados');

    const attrCt = derSequence(
      derOid('1.2.840.113549.1.9.3'),
      derSet(derOid('1.2.840.113549.1.7.1')),
    );
    const noSigCms = makeCmsWithSignerInfo(
      derSequence(
        derNode(0x02, Uint8Array.from([1])),
        serialSid,
        sha256Alg,
        derNode(0xa0, attrCt),
      ),
    );
    expect(() =>
      verifyPadesPdf({
        pdfBytes: embedCmsInPreparedPdf(prepared.preparedPdf, noSigCms),
        expectedSignerCpf: '52998224725',
        trustedCaPems: [chainId.caPem],
      }),
    ).toThrow('Valor da assinatura ausente');

    const noMsgDigestCms = makeCmsWithSignerInfo(
      derSequence(
        derNode(0x02, Uint8Array.from([1])),
        serialSid,
        sha256Alg,
        derNode(0xa0, attrCt),
        derSequence(derOid('1.2.840.113549.1.1.11')),
        derNode(0x04, Uint8Array.from([1, 2, 3])),
      ),
    );
    expect(() =>
      verifyPadesPdf({
        pdfBytes: embedCmsInPreparedPdf(prepared.preparedPdf, noMsgDigestCms),
        expectedSignerCpf: '52998224725',
        trustedCaPems: [chainId.caPem],
      }),
    ).toThrow('Atributo messageDigest ausente');

    expect(() =>
      locateSignaturePlaceholder(
        new TextEncoder().encode(
          '1 0 obj\n<< /FT /Sig /V 2 0 R >>\nendobj\n2 0 obj\n<< /SubFilter /ETSI.CAdES.detached /ByteRange [0 1 2 3] >>\nendobj',
        ),
      ),
    ).toThrow('Marcadores /ByteRange');
  });

  it('cobre omissão de now, sid não-sequência e SAN otherName fora do padrão', async () => {
    const id = createTestIcpIdentity({
      cn: 'MARIA AGORA:52998224725',
      sanCpf: '52998224725',
      validFrom: new Date('2025-01-01T00:00:00Z'),
      validTo: new Date('2030-01-01T00:00:00Z'),
    });
    const prepared = await preparePrescriptionForPades(
      BASE_DOC,
      new Date('2026-12-04T13:00:00Z'),
    );
    const signedPdf = embedCmsInPreparedPdf(
      prepared.preparedPdf,
      buildFakeCmsSignedData({
        digest: prepared.sha256Digest,
        signerCert: id.signerCert,
        signerPrivateKey: id.signerPrivateKey,
      }),
    );
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-04T13:00:00Z'));
    try {
      expect(
        verifyPadesPdf({
          pdfBytes: signedPdf,
          expectedSignerCpf: '52998224725',
          trustedCaPems: [id.caPem],
        }).signerCpf,
      ).toBe('52998224725');
    } finally {
      vi.useRealTimers();
    }

    const sanNonMatchingEntries = derSequence(
      derSequence(
        derNode(0xa0, derNode(0x02, Uint8Array.from([2]))),
        derNode(0x02, Uint8Array.from([1])),
        derSequence(),
        derSequence(),
        derSequence(),
        derSequence(),
        derSequence(),
        derNode(
          0xa3,
          derSequence(
            derSequence(
              derOid('2.5.29.17'),
              derNode(
                0x04,
                derSequence(
                  derNode(0x82, new TextEncoder().encode('example.com')),
                  derNode(
                    0xa0,
                    derOid('1.2.3.4'),
                    derNode(0xa0, derNode(0x0c)),
                  ),
                  derNode(0xa0, derNode(0x02, Uint8Array.from([1]))),
                ),
              ),
            ),
          ),
        ),
      ),
    );
    expect(extractIcpBrasilCpfFromCertDer(sanNonMatchingEntries)).toBeNull();

    const skiSidCms = derSequence(
      derOid('1.2.840.113549.1.7.2'),
      derNode(
        0xa0,
        derSequence(
          derNode(0x02, Uint8Array.from([1])),
          derSet(),
          derSequence(),
          derNode(0xa0, id.signerCert.raw),
          derSet(
            derSequence(
              derNode(0x02, Uint8Array.from([3])),
              derNode(0x80, Uint8Array.from([1, 2, 3])),
            ),
          ),
        ),
      ),
    );
    expect(() =>
      verifyPadesPdf({
        pdfBytes: embedCmsInPreparedPdf(prepared.preparedPdf, skiSidCms),
        expectedSignerCpf: '52998224725',
        trustedCaPems: [id.caPem],
      }),
    ).toThrow('não encontrado no bloco CMS');
  });

  it('rejeita SignedData sem SET final de SignerInfo', async () => {
    const id = createTestIcpIdentity({
      cn: 'MARIA SEM SET:52998224725',
      sanCpf: '52998224725',
    });
    const prepared = await preparePrescriptionForPades(
      BASE_DOC,
      new Date('2026-12-04T13:00:00Z'),
    );
    const cmsNoTrailingSet = derSequence(
      derOid('1.2.840.113549.1.7.2'),
      derNode(
        0xa0,
        derSequence(
          derNode(0x02, Uint8Array.from([1])),
          derSet(),
          derSequence(),
          derNode(0xa0, id.signerCert.raw),
        ),
      ),
    );
    expect(() =>
      verifyPadesPdf({
        pdfBytes: embedCmsInPreparedPdf(prepared.preparedPdf, cmsNoTrailingSet),
        expectedSignerCpf: '52998224725',
        trustedCaPems: [id.caPem],
      }),
    ).toThrow('SignerInfo ausente');
  });
});
