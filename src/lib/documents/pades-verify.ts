import {
  createHash,
  verify as cryptoVerify,
  timingSafeEqual,
  X509Certificate,
} from 'node:crypto';
import { extractCpfFromSubject } from '@/domain/clinical/prescription-signature';
import {
  decodeOid,
  extractCertIssuerRaw,
  extractCertSerialBytes,
  extractIcpBrasilCpfFromCertDer,
  readDerChildren,
  readDerNode,
  wrapDerNode,
} from './asn1';
import {
  computeByteRangeDigest,
  locateSignaturePlaceholder,
  parseByteRange,
} from './pades-pdf';

/**
 * Verificador criptográfico de PDF PAdES (`ETSI.CAdES.detached` / DOC-ICP-15
 * AD-RB) executado no servidor antes de aceitar e armazenar a prova (#958, ADR-119).
 */

const OID_SIGNED_DATA = '1.2.840.113549.1.7.2';
const OID_CONTENT_TYPE = '1.2.840.113549.1.9.3';
const OID_MESSAGE_DIGEST = '1.2.840.113549.1.9.4';
const OID_SIGNING_CERT_V2 = '1.2.840.113549.1.9.16.2.47';
const OID_SIG_POLICY_ID = '1.2.840.113549.1.9.16.2.15';

const HASH_ALG_BY_OID: Readonly<Record<string, 'sha256' | 'sha512'>> = {
  '2.16.840.1.101.3.4.2.1': 'sha256',
  '2.16.840.1.101.3.4.2.3': 'sha512',
};

const SIG_ALGS_BY_HASH: Readonly<
  Record<'sha256' | 'sha512', ReadonlySet<string>>
> = {
  sha256: new Set([
    '1.2.840.113549.1.1.11',
    '1.2.840.10045.4.3.2',
    '1.2.840.113549.1.1.1',
  ]),
  sha512: new Set([
    '1.2.840.113549.1.1.13',
    '1.2.840.10045.4.3.4',
    '1.2.840.113549.1.1.1',
  ]),
};

const MAX_CHAIN_DEPTH = 6;

const ICP_BRASIL_POLICY_PREFIXES = [
  '2.16.76.1.7.1.11.',
  '2.16.76.1.7.1.12.',
  '2.16.76.1.7.1.14.',
];

export interface VerifyPadesInput {
  pdfBytes: Uint8Array;
  expectedSignerCpf: string;
  trustedCaPems: readonly string[];
  now?: Date;
}

export interface VerifiedPadesResult {
  signedPdfSha256: string;
  signerCertSubject: string;
  signerCertSerial: string;
  signerCertIssuer: string;
  signerCpf: string;
}

interface ParsedCms {
  certs: X509Certificate[];
  signerCert: X509Certificate;
  hashAlgorithm: 'sha256' | 'sha512';
  messageDigest: Uint8Array;
  verifyPayload: Uint8Array;
  signature: Uint8Array;
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && timingSafeEqual(a, b);
}

function canonicalDerIntBytes(bytes: Uint8Array): Uint8Array {
  return bytes.length > 1 && bytes[0] === 0x00 ? bytes.subarray(1) : bytes;
}

function isCertValidAt(cert: X509Certificate, instant: Date): boolean {
  const time = instant.getTime();
  return (
    time >= new Date(cert.validFrom).getTime() &&
    time <= new Date(cert.validTo).getTime()
  );
}

function extractCmsDerFromPdf(pdfBytes: Uint8Array): {
  cmsDer: Uint8Array;
  byteRangeDigest: Uint8Array;
} {
  const offsets = locateSignaturePlaceholder(pdfBytes);
  const byteRange = parseByteRange(pdfBytes, offsets);
  const byteRangeDigest = computeByteRangeDigest(pdfBytes, byteRange);
  const rawHex = Buffer.from(
    pdfBytes.subarray(offsets.contentsHexStart, offsets.contentsHexEnd),
  ).toString('latin1');
  const fullBytes = Buffer.from(rawHex, 'hex');
  return { cmsDer: readDerNode(fullBytes, 0).raw, byteRangeDigest };
}

function selectSignerCert(
  certs: X509Certificate[],
  sidNode: { tag: number; content: Uint8Array },
): X509Certificate {
  if (sidNode.tag === 0x30) {
    const [issuerNode, serialNode] = readDerChildren(sidNode.content);
    const wantedSerial = canonicalDerIntBytes(serialNode.content);
    const match = certs.find(
      (cert) =>
        bytesEqual(extractCertIssuerRaw(cert.raw), issuerNode.raw) &&
        bytesEqual(
          canonicalDerIntBytes(extractCertSerialBytes(cert.raw)),
          wantedSerial,
        ),
    );
    if (match) return match;
  }
  throw new Error('Certificado do signatário não encontrado no bloco CMS');
}

/**
 * ESSCertIDv2 (RFC 5035): `hashAlgorithm` é opcional e vale SHA-256 quando
 * ausente; declarado e fora da lista suportada, o atributo é recusado.
 */
function essCertIdHashAlgorithm(
  fields: readonly { tag: number; content: Uint8Array }[],
): 'sha256' | 'sha512' | undefined {
  const algNode = fields[0];
  if (algNode?.tag !== 0x30) return 'sha256';
  return HASH_ALG_BY_OID[
    decodeOid(readDerChildren(algNode.content)[0].content)
  ];
}

function validateEssSigningCertV2(
  valuesSetContent: Uint8Array,
  signerCertDer: Uint8Array,
): boolean {
  try {
    const signingCertSeq = readDerChildren(valuesSetContent)[0];
    const certsSeq = readDerChildren(signingCertSeq.content)[0];
    const essCertId = readDerChildren(certsSeq.content)[0];
    const fields = readDerChildren(essCertId.content);
    const hashAlgorithm = essCertIdHashAlgorithm(fields);
    const certHashNode = fields.find((n) => n.tag === 0x04);
    if (!hashAlgorithm || !certHashNode) return false;
    const expected = new Uint8Array(
      createHash(hashAlgorithm).update(signerCertDer).digest(),
    );
    return bytesEqual(certHashNode.content, expected);
  } catch {
    return false;
  }
}

function isSupportedIcpPolicy(valuesSetContent: Uint8Array): boolean {
  try {
    const policySeq = readDerChildren(valuesSetContent)[0];
    const policyOidNode = readDerChildren(policySeq.content)[0];
    const oid = decodeOid(policyOidNode.content);
    return ICP_BRASIL_POLICY_PREFIXES.some((prefix) => oid.startsWith(prefix));
  } catch {
    return false;
  }
}

/** Indexa os atributos assinados por OID; atributo repetido é recusado. */
function indexSignedAttributes(
  signedAttrsContent: Uint8Array,
): Map<string, Uint8Array> {
  const byOid = new Map<string, Uint8Array>();
  for (const attr of readDerChildren(signedAttrsContent)) {
    const [oidNode, valuesSet] = readDerChildren(attr.content);
    const oid = decodeOid(oidNode.content);
    if (byOid.has(oid)) {
      throw new Error('Atributo assinado repetido na assinatura CMS');
    }
    byOid.set(oid, valuesSet.content);
  }
  return byOid;
}

/** RFC 5652 § 5.3/§ 11: `messageDigest` e `content-type` têm um único valor. */
function singleAttributeValue(
  attrs: ReadonlyMap<string, Uint8Array>,
  oid: string,
  name: string,
): { tag: number; content: Uint8Array } {
  const valuesContent = attrs.get(oid);
  if (!valuesContent) {
    throw new Error(`Atributo ${name} ausente na assinatura CMS`);
  }
  const values = readDerChildren(valuesContent);
  if (values.length !== 1) {
    throw new Error(`Atributo ${name} precisa de exatamente um valor no CMS`);
  }
  return values[0];
}

/** OID do `eContentType` do `encapContentInfo`, ou `null` se malformado. */
function encapContentTypeOid(encapContentInfo: {
  content: Uint8Array;
}): string | null {
  const oidNode = readDerChildren(encapContentInfo.content)[0];
  return oidNode?.tag === 0x06 ? decodeOid(oidNode.content) : null;
}

function readAdRbSignedAttributes(
  signedAttrsContent: Uint8Array,
  signerCertDer: Uint8Array,
  encapContentInfo: { content: Uint8Array },
): Uint8Array {
  const attrs = indexSignedAttributes(signedAttrsContent);
  const messageDigest = singleAttributeValue(
    attrs,
    OID_MESSAGE_DIGEST,
    'messageDigest',
  );
  const contentType = singleAttributeValue(
    attrs,
    OID_CONTENT_TYPE,
    'content-type',
  );
  const signedType =
    contentType.tag === 0x06 ? decodeOid(contentType.content) : null;
  if (!signedType || signedType !== encapContentTypeOid(encapContentInfo)) {
    throw new Error('Atributo content-type diverge do eContentType do CMS');
  }
  const certV2 = attrs.get(OID_SIGNING_CERT_V2);
  if (!certV2 || !validateEssSigningCertV2(certV2, signerCertDer)) {
    throw new Error('Atributo signingCertificateV2 ausente ou incompatível');
  }
  const policy = attrs.get(OID_SIG_POLICY_ID);
  if (!policy || !isSupportedIcpPolicy(policy)) {
    throw new Error(
      'Política de assinatura ICP-Brasil ausente ou não suportada',
    );
  }
  return messageDigest.content;
}

function extractSignerInfoNode(signedDataContent: Uint8Array): {
  certs: X509Certificate[];
  signerInfo: { content: Uint8Array };
  encapContentInfo: { content: Uint8Array };
} {
  const children = readDerChildren(signedDataContent);
  const certsNode = children.find((n) => n.tag === 0xa0);
  if (!certsNode) {
    throw new Error('Certificados ausentes no SignedData CMS');
  }
  const certs = readDerChildren(certsNode.content).map(
    (c) => new X509Certificate(c.raw),
  );
  const last = children[children.length - 1];
  const signerInfosSet = last.tag === 0x31 ? last : undefined;
  const signerInfo = signerInfosSet
    ? readDerChildren(signerInfosSet.content)[0]
    : undefined;
  if (!signerInfo) {
    throw new Error('SignerInfo ausente no SignedData CMS');
  }
  // SignedData: version digestAlgorithms encapContentInfo [0]certs ... signerInfos
  return { certs, signerInfo, encapContentInfo: children[2] };
}

function parseCmsSignedData(cmsDer: Uint8Array): ParsedCms {
  const contentInfo = readDerNode(cmsDer);
  const [contentType, signedDataWrapper] = readDerChildren(contentInfo.content);
  if (decodeOid(contentType.content) !== OID_SIGNED_DATA) {
    throw new Error('Bloco CMS não é SignedData');
  }
  const signedData = readDerNode(signedDataWrapper.content);
  const { certs, signerInfo, encapContentInfo } = extractSignerInfoNode(
    signedData.content,
  );
  const siFields = readDerChildren(signerInfo.content);
  const signerCert = selectSignerCert(certs, siFields[1]);
  const digestOid = decodeOid(readDerChildren(siFields[2].content)[0].content);
  const hashAlgorithm = HASH_ALG_BY_OID[digestOid];
  if (!hashAlgorithm) {
    throw new Error('Algoritmo de hash não suportado na assinatura CMS');
  }
  const signedAttrsNode = siFields[3];
  if (signedAttrsNode?.tag !== 0xa0) {
    throw new Error('Atributos assinados (signedAttrs) ausentes no CMS');
  }
  const signatureNode = siFields[5];
  if (signatureNode?.tag !== 0x04) {
    throw new Error('Valor da assinatura ausente no SignerInfo CMS');
  }
  const sigAlgNode = siFields[4];
  const sigAlgOid = decodeOid(readDerChildren(sigAlgNode.content)[0].content);
  if (!SIG_ALGS_BY_HASH[hashAlgorithm].has(sigAlgOid)) {
    throw new Error('Algoritmo de assinatura incompatível com o hash CMS');
  }

  return {
    certs,
    signerCert,
    hashAlgorithm,
    messageDigest: readAdRbSignedAttributes(
      signedAttrsNode.content,
      signerCert.raw,
      encapContentInfo,
    ),
    verifyPayload: wrapDerNode(0x31, signedAttrsNode.content),
    signature: signatureNode.content,
  };
}

/**
 * Busca em profundidade: qualquer emissor elegível (AC, vigente, assinou o
 * elo atual) pode levar à raiz configurada; um beco sem saída não reprova uma
 * cadeia válida. A profundidade limita laços (AC autoemitida fora das raízes).
 */
function reachesTrustedRoot(
  current: X509Certificate,
  pool: readonly X509Certificate[],
  roots: readonly X509Certificate[],
  now: Date,
  depth: number,
): boolean {
  const issued = (candidate: X509Certificate) =>
    candidate.ca &&
    isCertValidAt(candidate, now) &&
    current.checkIssued(candidate) &&
    current.verify(candidate.publicKey);
  if (roots.some(issued)) return true;
  if (depth >= MAX_CHAIN_DEPTH) return false;
  return pool.some(
    (candidate) =>
      issued(candidate) &&
      reachesTrustedRoot(candidate, pool, roots, now, depth + 1),
  );
}

function assertChainTrusted(
  leaf: X509Certificate,
  embeddedCerts: readonly X509Certificate[],
  trustedCaPems: readonly string[],
  now: Date,
): void {
  if (trustedCaPems.length === 0) {
    throw new Error('Âncoras de confiança ICP-Brasil são obrigatórias');
  }
  const roots = trustedCaPems.map((pem) => new X509Certificate(pem));
  if (!reachesTrustedRoot(leaf, [...embeddedCerts, ...roots], roots, now, 0)) {
    throw new Error(
      'Cadeia do certificado não confia nas ACs ICP-Brasil configuradas',
    );
  }
}

function resolveVerifiedDigest(
  algorithm: 'sha256' | 'sha512',
  pdfBytes: Uint8Array,
  byteRangeDigest: Uint8Array,
): Uint8Array {
  if (algorithm === 'sha256') return byteRangeDigest;
  const offsets = locateSignaturePlaceholder(pdfBytes);
  const [b0, b1, b2, b3] = parseByteRange(pdfBytes, offsets);
  const hash = createHash('sha512');
  hash.update(pdfBytes.subarray(b0, b0 + b1));
  hash.update(pdfBytes.subarray(b2, b2 + b3));
  return new Uint8Array(hash.digest());
}

/**
 * Verifica integridade PAdES AD-RB (digest `/ByteRange`, CMS `messageDigest`,
 * `signingCertificateV2`, política ICP-Brasil, assinatura criptográfica, vigência,
 * CPF e cadeia até ACs confiáveis) (#958, ADR-119).
 */
export function verifyPadesPdf(input: VerifyPadesInput): VerifiedPadesResult {
  const { cmsDer, byteRangeDigest } = extractCmsDerFromPdf(input.pdfBytes);
  const parsed = parseCmsSignedData(cmsDer);
  const expectedDigest = resolveVerifiedDigest(
    parsed.hashAlgorithm,
    input.pdfBytes,
    byteRangeDigest,
  );
  if (!bytesEqual(parsed.messageDigest, expectedDigest)) {
    throw new Error('Hash do PDF diverge do messageDigest assinado no CMS');
  }
  const ok = cryptoVerify(
    parsed.hashAlgorithm,
    parsed.verifyPayload,
    parsed.signerCert.publicKey,
    parsed.signature,
  );
  if (!ok) {
    throw new Error(
      'Assinatura criptográfica CMS inválida para este certificado',
    );
  }

  const now = input.now ?? new Date();
  if (!isCertValidAt(parsed.signerCert, now)) {
    throw new Error(
      'Certificado ICP-Brasil fora da validade no momento da assinatura',
    );
  }

  const signerCpf =
    extractIcpBrasilCpfFromCertDer(parsed.signerCert.raw) ??
    extractCpfFromSubject(parsed.signerCert.subject);
  if (signerCpf !== input.expectedSignerCpf) {
    throw new Error(
      'CPF do certificado ICP-Brasil difere da profissional prescritora',
    );
  }

  assertChainTrusted(parsed.signerCert, parsed.certs, input.trustedCaPems, now);

  return {
    signedPdfSha256: createHash('sha256').update(input.pdfBytes).digest('hex'),
    signerCertSubject: parsed.signerCert.subject,
    signerCertSerial: parsed.signerCert.serialNumber,
    signerCertIssuer: parsed.signerCert.issuer,
    signerCpf,
  };
}
