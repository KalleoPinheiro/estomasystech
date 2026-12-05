import {
  createHash,
  sign as cryptoSign,
  generateKeyPairSync,
  type KeyObject,
  X509Certificate,
} from 'node:crypto';
import {
  encodeDerLength,
  extractCertSerialBytes,
  readDerChildren,
  readDerNode,
  wrapDerNode,
} from '@/lib/documents/asn1';

const TEXT_ENCODER = new TextEncoder();

function concatBytes(...chunks: readonly Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

export function derNode(
  tag: number,
  ...parts: readonly Uint8Array[]
): Uint8Array {
  return wrapDerNode(tag, concatBytes(...parts));
}

export function derSequence(...parts: readonly Uint8Array[]): Uint8Array {
  return derNode(0x30, ...parts);
}

export function derSet(...parts: readonly Uint8Array[]): Uint8Array {
  return derNode(0x31, ...parts);
}

export function derOid(oid: string): Uint8Array {
  const arcs = oid.split('.').map(Number);
  const bytes: number[] = [arcs[0] * 40 + arcs[1]];
  for (let i = 2; i < arcs.length; i += 1) {
    let val = arcs[i];
    const encoded: number[] = [val & 0x7f];
    val >>= 7;
    while (val > 0) {
      encoded.unshift((val & 0x7f) | 0x80);
      val >>= 7;
    }
    bytes.push(...encoded);
  }
  return derNode(0x06, Uint8Array.from(bytes));
}

function derInt(value: number): Uint8Array {
  const bytes: number[] = [];
  let v = value;
  do {
    bytes.unshift(v & 0xff);
    v >>= 8;
  } while (v > 0);
  if (bytes[0] >= 0x80) bytes.unshift(0x00);
  return derNode(0x02, Uint8Array.from(bytes));
}

function derUtcTime(date: Date): Uint8Array {
  const pad = (n: number) => String(n).padStart(2, '0');
  const yy = pad(date.getUTCFullYear() % 100);
  const mm = pad(date.getUTCMonth() + 1);
  const dd = pad(date.getUTCDate());
  const hh = pad(date.getUTCHours());
  const mi = pad(date.getUTCMinutes());
  const ss = pad(date.getUTCSeconds());
  return derNode(0x17, TEXT_ENCODER.encode(`${yy}${mm}${dd}${hh}${mi}${ss}Z`));
}

function derUtf8(value: string): Uint8Array {
  return derNode(0x0c, TEXT_ENCODER.encode(value));
}

function derName(attributes: readonly [string, string][]): Uint8Array {
  return derSequence(
    ...attributes.map(([oid, value]) =>
      derSet(derSequence(derOid(oid), derUtf8(value))),
    ),
  );
}

function derAlgId(oid: string): Uint8Array {
  return derSequence(derOid(oid), Uint8Array.from([0x05, 0x00]));
}

function signDerCert(tbs: Uint8Array, issuerKey: KeyObject): X509Certificate {
  const sig = new Uint8Array(cryptoSign('sha256', tbs, issuerKey));
  return new X509Certificate(
    derSequence(
      tbs,
      derAlgId('1.2.840.113549.1.1.11'),
      derNode(0x03, Uint8Array.from([0x00]), sig),
    ),
  );
}

function caExtensionsDer(): Uint8Array {
  return derNode(
    0xa3,
    derSequence(
      derSequence(
        derOid('2.5.29.19'),
        derNode(0x04, derSequence(derNode(0x01, Uint8Array.from([0xff])))),
      ),
    ),
  );
}

function pemFromCert(cert: X509Certificate): string {
  const b64 =
    Buffer.from(cert.raw)
      .toString('base64')
      .match(/.{1,64}/g)
      ?.join('\n') ?? '';
  return `-----BEGIN CERTIFICATE-----\n${b64}\n-----END CERTIFICATE-----\n`;
}

export interface TestIcpIdentity {
  caCert: X509Certificate;
  caPem: string;
  intermediateCert?: X509Certificate;
  signerCert: X509Certificate;
  signerPrivateKey: KeyObject;
}

export function createTestIcpIdentity(options: {
  cn: string;
  serialCpf?: string;
  sanCpf?: string;
  validFrom?: Date;
  validTo?: Date;
  caValidTo?: Date;
  intermediateValidTo?: Date;
  caNameOverride?: string;
  serialNumber?: number;
  withIntermediate?: boolean;
}): TestIcpIdentity {
  const caKeys = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const interKeys = options.withIntermediate
    ? generateKeyPairSync('rsa', { modulusLength: 2048 })
    : null;
  const signerKeys = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const from = options.validFrom ?? new Date('2025-01-01T00:00:00Z');
  const to = options.validTo ?? new Date('2028-01-01T00:00:00Z');

  const caName = derName([
    ['2.5.4.3', options.caNameOverride ?? 'AC Teste EstomaSysTech'],
  ]);
  const caCert = signDerCert(
    derSequence(
      derNode(0xa0, derInt(2)),
      derInt(1001),
      derAlgId('1.2.840.113549.1.1.11'),
      caName,
      derSequence(derUtcTime(from), derUtcTime(options.caValidTo ?? to)),
      caName,
      new Uint8Array(caKeys.publicKey.export({ type: 'spki', format: 'der' })),
      caExtensionsDer(),
    ),
    caKeys.privateKey,
  );

  let intermediateCert: X509Certificate | undefined;
  let issuerName = caName;
  let issuerKey = caKeys.privateKey;
  if (interKeys) {
    const interName = derName([['2.5.4.3', 'AC Intermediaria EstomaSysTech']]);
    intermediateCert = signDerCert(
      derSequence(
        derNode(0xa0, derInt(2)),
        derInt(1501),
        derAlgId('1.2.840.113549.1.1.11'),
        caName,
        derSequence(
          derUtcTime(from),
          derUtcTime(options.intermediateValidTo ?? to),
        ),
        interName,
        new Uint8Array(
          interKeys.publicKey.export({ type: 'spki', format: 'der' }),
        ),
        caExtensionsDer(),
      ),
      caKeys.privateKey,
    );
    issuerName = interName;
    issuerKey = interKeys.privateKey;
  }

  const subjectRdns: [string, string][] = [['2.5.4.3', options.cn]];
  if (options.serialCpf) subjectRdns.push(['2.5.4.5', options.serialCpf]);
  const signerParts: Uint8Array[] = [
    derNode(0xa0, derInt(2)),
    derInt(options.serialNumber ?? 2002),
    derAlgId('1.2.840.113549.1.1.11'),
    issuerName,
    derSequence(derUtcTime(from), derUtcTime(to)),
    derName(subjectRdns),
    new Uint8Array(
      signerKeys.publicKey.export({ type: 'spki', format: 'der' }),
    ),
  ];
  if (options.sanCpf) {
    const otherName = derNode(
      0xa0,
      derOid('2.16.76.1.3.1'),
      derNode(0xa0, derUtf8(`01011990${options.sanCpf}`)),
    );
    signerParts.push(
      derNode(
        0xa3,
        derSequence(
          derSequence(
            derOid('2.5.29.17'),
            derNode(0x04, derSequence(otherName)),
          ),
        ),
      ),
    );
  }
  const signerCert = signDerCert(derSequence(...signerParts), issuerKey);

  return {
    caCert,
    caPem: pemFromCert(caCert),
    intermediateCert,
    signerCert,
    signerPrivateKey: signerKeys.privateKey,
  };
}

const CERT_HASH_ALG_OIDS = {
  sha256: '2.16.840.1.101.3.4.2.1',
  sha512: '2.16.840.1.101.3.4.2.3',
  unsupported: '1.3.14.3.2.26',
} as const;

export function buildFakeCmsSignedData(options: {
  digest: Uint8Array;
  signerCert: X509Certificate;
  signerPrivateKey: KeyObject;
  extraCerts?: readonly X509Certificate[];
  hashAlgorithm?: 'sha256' | 'sha512';
  overrideDigest?: Uint8Array;
  overrideSigAlgOid?: string;
  omitSigningCertV2?: boolean;
  malformedSigningCertV2?: boolean | 'no-hash';
  overrideCertHash?: Uint8Array;
  omitSigPolicy?: boolean;
  malformedSigPolicy?: boolean;
  sigPolicyOid?: string;
  wrongIssuerSerial?: number;
  /** `signer-last` grava o certificado da signatária depois dos `extraCerts`. */
  certsOrder?: 'signer-first' | 'signer-last';
  /** `null` omite o atributo content-type; string troca o OID declarado. */
  contentTypeOid?: string | null;
  /** Valor bruto do atributo content-type (ex.: tag que não é OID). */
  rawContentTypeValue?: Uint8Array;
  /** `encapContentInfo` bruto do SignedData. */
  rawEncapContentInfo?: Uint8Array;
  duplicateMessageDigest?: boolean;
  multiValueMessageDigest?: boolean;
  /** Declara `hashAlgorithm` no ESSCertIDv2 (ausente = padrão SHA-256). */
  certHashAlgorithm?: 'sha256' | 'sha512' | 'unsupported';
}): Uint8Array {
  const alg = options.hashAlgorithm ?? 'sha256';
  const digestAlgOid =
    alg === 'sha512' ? '2.16.840.1.101.3.4.2.3' : '2.16.840.1.101.3.4.2.1';
  const defaultSigOid =
    alg === 'sha512' ? '1.2.840.113549.1.1.13' : '1.2.840.113549.1.1.11';
  const digestAlgId = derAlgId(digestAlgOid);

  const digestValue = derNode(0x04, options.overrideDigest ?? options.digest);
  const messageDigestAttr = derSequence(
    derOid('1.2.840.113549.1.9.4'),
    options.multiValueMessageDigest
      ? derSet(digestValue, derNode(0x04, new Uint8Array(32)))
      : derSet(digestValue),
  );
  const attrs: Uint8Array[] = [messageDigestAttr];
  if (options.duplicateMessageDigest) attrs.push(messageDigestAttr);
  if (options.contentTypeOid !== null) {
    attrs.push(
      derSequence(
        derOid('1.2.840.113549.1.9.3'),
        derSet(
          options.rawContentTypeValue ??
            derOid(options.contentTypeOid ?? '1.2.840.113549.1.7.1'),
        ),
      ),
    );
  }
  if (!options.omitSigningCertV2) {
    const certHashAlg =
      options.certHashAlgorithm === 'sha512' ? 'sha512' : 'sha256';
    const certHash =
      options.overrideCertHash ??
      new Uint8Array(
        createHash(certHashAlg).update(options.signerCert.raw).digest(),
      );
    const declaredAlg = options.certHashAlgorithm
      ? [derAlgId(CERT_HASH_ALG_OIDS[options.certHashAlgorithm])]
      : [];
    let certV2Val: Uint8Array;
    if (options.malformedSigningCertV2 === 'no-hash') {
      certV2Val = derSet(
        derSequence(
          derSequence(derSequence(derAlgId('2.16.840.1.101.3.4.2.1'))),
        ),
      );
    } else if (options.malformedSigningCertV2) {
      certV2Val = derSet();
    } else {
      certV2Val = derSet(
        derSequence(
          derSequence(derSequence(...declaredAlg, derNode(0x04, certHash))),
        ),
      );
    }
    attrs.push(derSequence(derOid('1.2.840.113549.1.9.16.2.47'), certV2Val));
  }
  if (!options.omitSigPolicy) {
    const policyVal = options.malformedSigPolicy
      ? derSet()
      : derSet(
          derSequence(derOid(options.sigPolicyOid ?? '2.16.76.1.7.1.11.1.4')),
        );
    attrs.push(derSequence(derOid('1.2.840.113549.1.9.16.2.15'), policyVal));
  }

  // DER: SET OF ordenado pelos bytes codificados (X.690 11.6).
  const attrsContent = concatBytes(...[...attrs].sort(compareBytes));
  const signature = new Uint8Array(
    cryptoSign(alg, derNode(0x31, attrsContent), options.signerPrivateKey),
  );

  const tbs = readDerChildren(readDerNode(options.signerCert.raw).content)[0];
  const tbsChildren = readDerChildren(tbs.content);
  const issuerRaw = tbsChildren[3].raw;
  const serialRaw =
    options.wrongIssuerSerial !== undefined
      ? derInt(options.wrongIssuerSerial)
      : wrapDerNode(0x02, extractCertSerialBytes(options.signerCert.raw));

  const signerInfo = derSequence(
    derInt(1),
    derSequence(issuerRaw, serialRaw),
    digestAlgId,
    derNode(0xa0, attrsContent),
    derAlgId(options.overrideSigAlgOid ?? defaultSigOid),
    derNode(0x04, signature),
  );

  const extra = options.extraCerts ?? [];
  const ordered =
    options.certsOrder === 'signer-last'
      ? [...extra, options.signerCert]
      : [options.signerCert, ...extra];
  const allCerts = ordered.map((c) => new Uint8Array(c.raw));
  const signedData = derSequence(
    derInt(1),
    derSet(digestAlgId),
    options.rawEncapContentInfo ?? derSequence(derOid('1.2.840.113549.1.7.1')),
    wrapDerNode(0xa0, concatBytes(...allCerts)),
    derSet(signerInfo),
  );
  void encodeDerLength;
  return derSequence(derOid('1.2.840.113549.1.7.2'), derNode(0xa0, signedData));
}

function compareBytes(a: Uint8Array, b: Uint8Array): number {
  const length = Math.min(a.length, b.length);
  for (let i = 0; i < length; i += 1) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return a.length - b.length;
}
