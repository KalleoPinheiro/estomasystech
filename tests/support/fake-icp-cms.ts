import {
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

function derAlgSha256Rsa(): Uint8Array {
  return derSequence(
    derOid('1.2.840.113549.1.1.11'),
    Uint8Array.from([0x05, 0x00]),
  );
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
  withIntermediate?: boolean;
}): TestIcpIdentity {
  const caKeys = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const interKeys = options.withIntermediate
    ? generateKeyPairSync('rsa', { modulusLength: 2048 })
    : null;
  const signerKeys = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const from = options.validFrom ?? new Date('2025-01-01T00:00:00Z');
  const to = options.validTo ?? new Date('2028-01-01T00:00:00Z');

  const caName = derName([['2.5.4.3', 'AC Teste EstomaSysTech']]);
  const interName = derName([['2.5.4.3', 'AC Intermediaria EstomaSysTech']]);
  const caExts = derNode(
    0xa3,
    derSequence(
      derSequence(
        derOid('2.5.29.19'),
        derNode(0x04, derSequence(derNode(0x01, Uint8Array.from([0xff])))),
      ),
    ),
  );
  const caTbs = derSequence(
    derNode(0xa0, derInt(2)),
    derInt(1001),
    derAlgSha256Rsa(),
    caName,
    derSequence(derUtcTime(from), derUtcTime(to)),
    caName,
    new Uint8Array(caKeys.publicKey.export({ type: 'spki', format: 'der' })),
    caExts,
  );
  const caSig = new Uint8Array(cryptoSign('sha256', caTbs, caKeys.privateKey));
  const caDer = derSequence(
    caTbs,
    derAlgSha256Rsa(),
    derNode(0x03, Uint8Array.from([0x00]), caSig),
  );
  const caCert = new X509Certificate(caDer);

  let intermediateCert: X509Certificate | undefined;
  let issuerName = caName;
  let issuerKey = caKeys.privateKey;
  if (interKeys) {
    const interTbs = derSequence(
      derNode(0xa0, derInt(2)),
      derInt(1501),
      derAlgSha256Rsa(),
      caName,
      derSequence(derUtcTime(from), derUtcTime(to)),
      interName,
      new Uint8Array(
        interKeys.publicKey.export({ type: 'spki', format: 'der' }),
      ),
      caExts,
    );
    const interSig = new Uint8Array(
      cryptoSign('sha256', interTbs, caKeys.privateKey),
    );
    intermediateCert = new X509Certificate(
      derSequence(
        interTbs,
        derAlgSha256Rsa(),
        derNode(0x03, Uint8Array.from([0x00]), interSig),
      ),
    );
    issuerName = interName;
    issuerKey = interKeys.privateKey;
  }

  const subjectRdns: [string, string][] = [['2.5.4.3', options.cn]];
  if (options.serialCpf) {
    subjectRdns.push(['2.5.4.5', options.serialCpf]);
  }
  const exts: Uint8Array[] = [];
  if (options.sanCpf) {
    const otherName = derNode(
      0xa0,
      derOid('2.16.76.1.3.1'),
      derNode(0xa0, derUtf8(`01011990${options.sanCpf}`)),
    );
    exts.push(
      derSequence(derOid('2.5.29.17'), derNode(0x04, derSequence(otherName))),
    );
  }
  const signerParts: Uint8Array[] = [
    derNode(0xa0, derInt(2)),
    derInt(2002),
    derAlgSha256Rsa(),
    issuerName,
    derSequence(derUtcTime(from), derUtcTime(to)),
    derName(subjectRdns),
    new Uint8Array(
      signerKeys.publicKey.export({ type: 'spki', format: 'der' }),
    ),
  ];
  if (exts.length > 0) {
    signerParts.push(derNode(0xa3, derSequence(...exts)));
  }
  const signerTbs = derSequence(...signerParts);
  const signerSig = new Uint8Array(cryptoSign('sha256', signerTbs, issuerKey));
  const signerDer = derSequence(
    signerTbs,
    derAlgSha256Rsa(),
    derNode(0x03, Uint8Array.from([0x00]), signerSig),
  );
  const signerCert = new X509Certificate(signerDer);

  const caB64 =
    Buffer.from(caCert.raw)
      .toString('base64')
      .match(/.{1,64}/g)
      ?.join('\n') ?? '';
  return {
    caCert,
    caPem: `-----BEGIN CERTIFICATE-----\n${caB64}\n-----END CERTIFICATE-----\n`,
    intermediateCert,
    signerCert,
    signerPrivateKey: signerKeys.privateKey,
  };
}

export function buildFakeCmsSignedData(options: {
  digest: Uint8Array;
  signerCert: X509Certificate;
  signerPrivateKey: KeyObject;
  extraCerts?: readonly X509Certificate[];
  hashAlgorithm?: 'sha256' | 'sha512';
  overrideDigest?: Uint8Array;
  wrongIssuerSerial?: number;
}): Uint8Array {
  const alg = options.hashAlgorithm ?? 'sha256';
  const algOid =
    alg === 'sha512' ? '2.16.840.1.101.3.4.2.3' : '2.16.840.1.101.3.4.2.1';
  const digestAlgId = derSequence(
    derOid(algOid),
    Uint8Array.from([0x05, 0x00]),
  );

  const attrContentType = derSequence(
    derOid('1.2.840.113549.1.9.3'),
    derSet(derOid('1.2.840.113549.1.7.1')),
  );
  const attrDigest = derSequence(
    derOid('1.2.840.113549.1.9.4'),
    derSet(derNode(0x04, options.overrideDigest ?? options.digest)),
  );
  const attrsContent = concatBytes(attrContentType, attrDigest);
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
    derAlgSha256Rsa(),
    derNode(0x04, signature),
  );

  const allCerts = [options.signerCert, ...(options.extraCerts ?? [])].map(
    (c) => new Uint8Array(c.raw),
  );
  const signedData = derSequence(
    derInt(1),
    derSet(digestAlgId),
    derSequence(derOid('1.2.840.113549.1.7.1')),
    wrapDerNode(0xa0, concatBytes(...allCerts)),
    derSet(signerInfo),
  );
  void encodeDerLength;
  return derSequence(derOid('1.2.840.113549.1.7.2'), derNode(0xa0, signedData));
}
