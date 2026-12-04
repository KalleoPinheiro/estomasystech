import {
  createHash,
  verify as cryptoVerify,
  timingSafeEqual,
  X509Certificate,
} from 'node:crypto';
import { extractCpfFromSubject } from '@/domain/clinical/prescription-signature';
import {
  decodeOid,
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
 * Verificador criptográfico de PDF PAdES (`ETSI.CAdES.detached` / CMS SignedData)
 * executado no servidor antes de aceitar e armazenar a prova (#958, ADR-119).
 */

const OID_SIGNED_DATA = '1.2.840.113549.1.7.2';
const OID_MESSAGE_DIGEST = '1.2.840.113549.1.9.4';
const HASH_ALG_BY_OID: Readonly<Record<string, 'sha256' | 'sha512'>> = {
  '2.16.840.1.101.3.4.2.1': 'sha256',
  '2.16.840.1.101.3.4.2.3': 'sha512',
};

export interface VerifyPadesInput {
  pdfBytes: Uint8Array;
  expectedSignerCpf: string;
  now?: Date;
  trustedCaPems?: readonly string[];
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

function trimDerPaddingZeros(hex: string): Uint8Array {
  return new Uint8Array(Buffer.from(hex.replace(/^0+(..)/, '$1'), 'hex'));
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
  const derHeader = readDerNode(fullBytes, 0);
  return { cmsDer: derHeader.raw, byteRangeDigest };
}

function selectSignerCert(
  certs: X509Certificate[],
  sidNode: { tag: number; content: Uint8Array },
): X509Certificate {
  if (sidNode.tag === 0x30) {
    const [, serialNode] = readDerChildren(sidNode.content);
    const wanted = trimDerPaddingZeros(
      Buffer.from(serialNode.content).toString('hex'),
    );
    const match = certs.find((cert) =>
      bytesEqual(
        trimDerPaddingZeros(
          Buffer.from(extractCertSerialBytes(cert.raw)).toString('hex'),
        ),
        wanted,
      ),
    );
    if (match) return match;
  }
  throw new Error('Certificado do signatário não encontrado no bloco CMS');
}

function readMessageDigest(signedAttrsContent: Uint8Array): Uint8Array {
  for (const attr of readDerChildren(signedAttrsContent)) {
    const [oidNode, valuesSet] = readDerChildren(attr.content);
    if (decodeOid(oidNode.content) === OID_MESSAGE_DIGEST) {
      const valueNode = readDerChildren(valuesSet.content)[0];
      return valueNode.content;
    }
  }
  throw new Error('Atributo messageDigest ausente na assinatura CMS');
}

function parseCmsSignedData(cmsDer: Uint8Array): ParsedCms {
  const contentInfo = readDerNode(cmsDer);
  const [contentType, signedDataWrapper] = readDerChildren(contentInfo.content);
  if (decodeOid(contentType.content) !== OID_SIGNED_DATA) {
    throw new Error('Bloco CMS não é SignedData');
  }
  const signedData = readDerNode(signedDataWrapper.content);
  const children = readDerChildren(signedData.content);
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

  const siFields = readDerChildren(signerInfo.content);
  const signerCert = selectSignerCert(certs, siFields[1]);
  const digestOidNode = readDerChildren(siFields[2].content)[0];
  const hashAlgorithm = HASH_ALG_BY_OID[decodeOid(digestOidNode.content)];
  if (!hashAlgorithm) {
    throw new Error('Algoritmo de hash não suportado na assinatura CMS');
  }
  const signedAttrsNode = siFields[3];
  if (signedAttrsNode?.tag !== 0xa0) {
    throw new Error('Atributos assinados (signedAttrs) ausentes no CMS');
  }
  const signatureNode = siFields.find(
    (node, index) => index > 3 && node.tag === 0x04,
  );
  if (!signatureNode) {
    throw new Error('Valor da assinatura ausente no SignerInfo CMS');
  }

  return {
    certs,
    signerCert,
    hashAlgorithm,
    messageDigest: readMessageDigest(signedAttrsNode.content),
    verifyPayload: wrapDerNode(0x31, signedAttrsNode.content),
    signature: signatureNode.content,
  };
}

function assertChainTrusted(
  leaf: X509Certificate,
  embeddedCerts: readonly X509Certificate[],
  trustedCaPems: readonly string[],
): void {
  const roots = trustedCaPems.map((pem) => new X509Certificate(pem));
  const pool = [...embeddedCerts, ...roots];
  let current = leaf;
  for (let depth = 0; depth < 6; depth += 1) {
    const trustedRoot = roots.find(
      (root) => current.checkIssued(root) && current.verify(root.publicKey),
    );
    if (trustedRoot) return;
    const issuer = pool.find(
      (candidate) =>
        candidate.serialNumber !== current.serialNumber &&
        current.checkIssued(candidate) &&
        current.verify(candidate.publicKey),
    );
    if (!issuer) break;
    current = issuer;
  }
  throw new Error(
    'Cadeia do certificado não confia nas ACs ICP-Brasil configuradas',
  );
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

/** Verifica integridade PAdES, assinatura CMS, vigência, CPF da signatária e cadeia CA. */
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
  if (
    now.getTime() < new Date(parsed.signerCert.validFrom).getTime() ||
    now.getTime() > new Date(parsed.signerCert.validTo).getTime()
  ) {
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

  if (input.trustedCaPems && input.trustedCaPems.length > 0) {
    assertChainTrusted(parsed.signerCert, parsed.certs, input.trustedCaPems);
  }

  return {
    signedPdfSha256: createHash('sha256').update(input.pdfBytes).digest('hex'),
    signerCertSubject: parsed.signerCert.subject,
    signerCertSerial: parsed.signerCert.serialNumber,
    signerCertIssuer: parsed.signerCert.issuer,
    signerCpf,
  };
}
