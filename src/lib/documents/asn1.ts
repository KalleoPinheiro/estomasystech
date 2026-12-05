import { isValidCpf } from '@/domain/shared/cpf';

/**
 * Leitor e compositor mínimo de ASN.1 DER para certificados X.509 e CMS
 * (`SignedData` / DOC-ICP-04) (#958, ADR-119). Zero dependência externa.
 */

export interface DerNode {
  tag: number;
  content: Uint8Array;
  raw: Uint8Array;
}

const OID_SUBJECT_ALT_NAME = '2.5.29.17';
const OID_ICP_BRASIL_PF_DATA = '2.16.76.1.3.1';
const MAX_DER_LENGTH = 0xffff_ffff;
const TEXT_DECODER = new TextDecoder('utf-8');

function readLength(
  data: Uint8Array,
  lenOffset: number,
): { length: number; contentStart: number } {
  if (lenOffset >= data.length) {
    throw new Error('ASN.1 DER truncado ao ler tamanho');
  }
  const first = data[lenOffset];
  if (first < 0x80) {
    return { length: first, contentStart: lenOffset + 1 };
  }
  const numBytes = first & 0x7f;
  if (numBytes === 0 || numBytes > 4 || lenOffset + numBytes >= data.length) {
    throw new Error('ASN.1 DER com tamanho inválido');
  }
  let length = 0;
  for (let i = 1; i <= numBytes; i += 1) {
    length = length * 256 + data[lenOffset + i];
  }
  return { length, contentStart: lenOffset + 1 + numBytes };
}

/** Lê um elemento ASN.1 DER completo na posição `offset`. */
export function readDerNode(data: Uint8Array, offset = 0): DerNode {
  if (!Number.isInteger(offset) || offset < 0 || offset >= data.length) {
    throw new Error('ASN.1 DER fora dos limites');
  }
  const tag = data[offset];
  const { length, contentStart } = readLength(data, offset + 1);
  const end = contentStart + length;
  if (end > data.length) {
    throw new Error('ASN.1 DER truncado além do buffer');
  }
  return {
    tag,
    content: data.subarray(contentStart, end),
    raw: data.subarray(offset, end),
  };
}

/** Lê todos os filhos contíguos dentro de `content`. */
export function readDerChildren(content: Uint8Array): DerNode[] {
  const children: DerNode[] = [];
  let offset = 0;
  while (offset < content.length) {
    const node = readDerNode(content, offset);
    children.push(node);
    offset += node.raw.length;
  }
  return children;
}

/** Decodifica o conteúdo binário de um OBJECT IDENTIFIER (`0x06`) conforme X.690. */
export function decodeOid(bytes: Uint8Array): string {
  if (bytes.length === 0) {
    throw new Error('OID ASN.1 vazio');
  }
  if ((bytes[bytes.length - 1] & 0x80) !== 0) {
    throw new Error('OID ASN.1 truncado');
  }
  const subIds: number[] = [];
  let value = 0;
  for (const byte of bytes) {
    value = value * 128 + (byte & 0x7f);
    if ((byte & 0x80) === 0) {
      subIds.push(value);
      value = 0;
    }
  }
  const first = subIds[0];
  const prefix =
    first < 80 ? [Math.floor(first / 40), first % 40] : [2, first - 80];
  return [...prefix, ...subIds.slice(1)].join('.');
}

/** Codifica um tamanho DER inteiro não-negativo até 32 bits sem sinal. */
export function encodeDerLength(length: number): Uint8Array {
  if (!Number.isInteger(length) || length < 0 || length > MAX_DER_LENGTH) {
    throw new Error('Tamanho DER fora do intervalo suportado');
  }
  if (length < 0x80) return Uint8Array.from([length]);
  const bytes: number[] = [];
  let remaining = length;
  while (remaining > 0) {
    bytes.unshift(remaining % 256);
    remaining = Math.floor(remaining / 256);
  }
  return Uint8Array.from([0x80 | bytes.length, ...bytes]);
}

/** Envolve `content` com a `tag` DER informada e tamanho exato. */
export function wrapDerNode(tag: number, content: Uint8Array): Uint8Array {
  const len = encodeDerLength(content.length);
  const out = new Uint8Array(1 + len.length + content.length);
  out[0] = tag;
  out.set(len, 1);
  out.set(content, 1 + len.length);
  return out;
}

function cpfFromOtherName(otherName: DerNode): string | null {
  const parts = readDerChildren(otherName.content);
  if (parts.length < 2 || parts[0].tag !== 0x06) return null;
  if (decodeOid(parts[0].content) !== OID_ICP_BRASIL_PF_DATA) return null;
  const inner = readDerNode(parts[1].content);
  // DOC-ICP-04: 8 primeiros caracteres DDMMAAAA + 11 dígitos do CPF.
  const cpf = TEXT_DECODER.decode(inner.content).slice(8, 19);
  return isValidCpf(cpf) ? cpf : null;
}

function findSanExtension(certDer: Uint8Array): DerNode | null {
  const root = readDerNode(certDer);
  const tbs = readDerChildren(root.content)[0];
  const extWrapper = readDerChildren(tbs.content).find((n) => n.tag === 0xa3);
  if (!extWrapper) return null;
  const extSeq = readDerNode(extWrapper.content);
  for (const ext of readDerChildren(extSeq.content)) {
    const fields = readDerChildren(ext.content);
    if (
      fields[0]?.tag === 0x06 &&
      decodeOid(fields[0].content) === OID_SUBJECT_ALT_NAME
    ) {
      return fields.find((f) => f.tag === 0x04) ?? null;
    }
  }
  return null;
}

/**
 * Extrai o CPF da extensão SubjectAltName ICP-Brasil (OID `2.16.76.1.3.1`, DOC-ICP-04)
 * a partir dos bytes DER de um certificado X.509 v3.
 */
export function extractIcpBrasilCpfFromCertDer(
  certDer: Uint8Array,
): string | null {
  try {
    const sanOctets = findSanExtension(certDer);
    if (!sanOctets) return null;
    const generalNames = readDerNode(sanOctets.content);
    for (const entry of readDerChildren(generalNames.content)) {
      if (entry.tag !== 0xa0) continue;
      const cpf = cpfFromOtherName(entry);
      if (cpf) return cpf;
    }
    return null;
  } catch {
    return null;
  }
}

/** Lê os bytes brutos do `serialNumber` (`0x02`) dentro de um certificado X.509 DER. */
export function extractCertSerialBytes(certDer: Uint8Array): Uint8Array {
  const tbs = readDerChildren(readDerNode(certDer).content)[0];
  const children = readDerChildren(tbs.content);
  const index = children[0]?.tag === 0xa0 ? 1 : 0;
  return children[index].content;
}

/** Lê os bytes DER completos do `issuer` (`Name`) dentro de um certificado X.509. */
export function extractCertIssuerRaw(certDer: Uint8Array): Uint8Array {
  const tbs = readDerChildren(readDerNode(certDer).content)[0];
  const children = readDerChildren(tbs.content);
  const issuerIndex = children[0]?.tag === 0xa0 ? 3 : 2;
  return children[issuerIndex].raw;
}
