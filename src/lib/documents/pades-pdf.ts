import { createHash } from 'node:crypto';
import { PDFHexString, PDFName, PDFNumber, PDFString } from 'pdf-lib';
import {
  buildPrescriptionPdfDocument,
  type PrescriptionDocument,
} from './prescription-pdf';

/**
 * Preparação e consolidação de PDF em PAdES (`ETSI.CAdES.detached`, DOC-ICP-15
 * AD-RB) no servidor sem envio do documento a terceiros (#958, ADR-119).
 */

export const SIGNATURE_PLACEHOLDER_BYTES = 16384;
const BYTE_RANGE_PLACEHOLDER = 9_999_999_999;

export interface PreparedPadesPdf {
  preparedPdf: Uint8Array;
  sha256Digest: Uint8Array;
  sha256Base64: string;
}

export interface PadesOffsets {
  byteRangeStart: number;
  byteRangeEnd: number;
  contentsHexStart: number;
  contentsHexEnd: number;
}

/** Calcula o digest SHA-256 exato sobre os dois trechos fora de `/Contents <...>`. */
export function computeByteRangeDigest(
  pdfBytes: Uint8Array,
  byteRange: readonly [number, number, number, number],
): Uint8Array {
  const hash = createHash('sha256');
  hash.update(pdfBytes.subarray(byteRange[0], byteRange[0] + byteRange[1]));
  hash.update(pdfBytes.subarray(byteRange[2], byteRange[2] + byteRange[3]));
  return new Uint8Array(hash.digest());
}

/** Localiza no PDF linearizado as posições exatas de `/ByteRange [...]` e `/Contents <...>`. */
export function locateSignaturePlaceholder(pdfBytes: Uint8Array): PadesOffsets {
  const latin = Buffer.from(pdfBytes).toString('latin1');
  const marker = '/ETSI.CAdES.detached';
  const markerIdx = latin.indexOf(marker);
  if (markerIdx < 0) {
    throw new Error('Dicionário PAdES (/ETSI.CAdES.detached) não encontrado');
  }
  const regionEnd = latin.indexOf('endobj', markerIdx);
  const region = latin.slice(
    markerIdx,
    regionEnd > markerIdx ? regionEnd : undefined,
  );
  const brMatch = /\/ByteRange\s*(\[[^\]]+\])/.exec(region);
  const ctMatch = /\/Contents\s*<([0-9a-fA-F]+)>/.exec(region);
  if (!brMatch || !ctMatch) {
    throw new Error('Marcadores /ByteRange ou /Contents ausentes no PDF');
  }
  const byteRangeStart = markerIdx + brMatch.index + brMatch[0].indexOf('[');
  const byteRangeEnd = byteRangeStart + brMatch[1].length;
  const contentsHexStart =
    markerIdx + ctMatch.index + ctMatch[0].indexOf('<') + 1;
  const contentsHexEnd = contentsHexStart + ctMatch[1].length;
  return { byteRangeStart, byteRangeEnd, contentsHexStart, contentsHexEnd };
}

/** Lê os 4 inteiros do `/ByteRange` já preenchido no PDF final. */
export function parseByteRange(
  pdfBytes: Uint8Array,
  offsets: PadesOffsets,
): [number, number, number, number] {
  const raw = Buffer.from(
    pdfBytes.subarray(offsets.byteRangeStart, offsets.byteRangeEnd),
  ).toString('latin1');
  const nums = raw
    .replaceAll('[', '')
    .replaceAll(']', '')
    .trim()
    .split(/\s+/)
    .map(Number);
  if (nums.length !== 4 || nums.some((n) => !Number.isInteger(n) || n < 0)) {
    throw new Error('/ByteRange inválido no PDF assinado');
  }
  const [b0, b1, b2, b3] = nums;
  if (
    b0 !== 0 ||
    b1 !== offsets.contentsHexStart - 1 ||
    b2 !== offsets.contentsHexEnd + 1 ||
    b2 + b3 !== pdfBytes.length
  ) {
    throw new Error('/ByteRange não corresponde ao bloco /Contents do PDF');
  }
  return [b0, b1, b2, b3];
}

/**
 * Monta o PDF do receituário com aviso visual ICP-Brasil, campo de assinatura
 * AcroForm (`SigFlags: 3`) e placeholder `/Contents`, já com `/ByteRange` fixo.
 */
export async function preparePrescriptionForPades(
  doc: PrescriptionDocument,
  signedAt: Date,
  signedAtLabel: string,
): Promise<PreparedPadesPdf> {
  const pdf = await buildPrescriptionPdfDocument({
    ...doc,
    signatureNotice: {
      signerName: doc.signer.name,
      registry: doc.signer.registry,
      signedAtLabel,
    },
  });

  const sigDict = pdf.context.obj({
    Type: 'Sig',
    Filter: 'Adobe.PPKLite',
    SubFilter: 'ETSI.CAdES.detached',
    ByteRange: [
      PDFNumber.of(0),
      PDFNumber.of(BYTE_RANGE_PLACEHOLDER),
      PDFNumber.of(BYTE_RANGE_PLACEHOLDER),
      PDFNumber.of(BYTE_RANGE_PLACEHOLDER),
    ],
    Contents: PDFHexString.of('0'.repeat(SIGNATURE_PLACEHOLDER_BYTES * 2)),
    Reason: PDFString.of('Assinatura digital ICP-Brasil (EstomaSysTech)'),
    M: PDFString.fromDate(signedAt),
  });
  const sigRef = pdf.context.register(sigDict);

  const page = pdf.getPage(0);
  const widgetRef = pdf.context.register(
    pdf.context.obj({
      Type: 'Annot',
      Subtype: 'Widget',
      FT: 'Sig',
      Rect: [0, 0, 0, 0],
      V: sigRef,
      T: PDFString.of('AssinaturaICPBrasil'),
      F: 4,
      P: page.ref,
    }),
  );

  page.node.set(PDFName.of('Annots'), pdf.context.obj([widgetRef]));
  pdf.catalog.set(
    PDFName.of('AcroForm'),
    pdf.context.obj({
      Fields: [widgetRef],
      SigFlags: 3,
    }),
  );

  // `useObjectStreams: false` preserva `/ByteRange` e `/Contents` em ASCII no PDF.
  const bytes = await pdf.save({ useObjectStreams: false });
  const preparedPdf = new Uint8Array(bytes);
  const offsets = locateSignaturePlaceholder(preparedPdf);
  const slotLength = offsets.byteRangeEnd - offsets.byteRangeStart;
  const byteRange: [number, number, number, number] = [
    0,
    offsets.contentsHexStart - 1,
    offsets.contentsHexEnd + 1,
    preparedPdf.length - (offsets.contentsHexEnd + 1),
  ];
  const formatted = `[${byteRange.join(' ')}]`;
  const padded = `[${byteRange.join(' ')}${' '.repeat(slotLength - formatted.length)}]`;
  Buffer.from(padded, 'latin1').copy(preparedPdf, offsets.byteRangeStart);

  const sha256Digest = computeByteRangeDigest(preparedPdf, byteRange);
  return {
    preparedPdf,
    sha256Digest,
    sha256Base64: Buffer.from(sha256Digest).toString('base64'),
  };
}

/** Grava a assinatura CMS/PKCS#7 DER no espaço `/Contents <...>` sem deslocar offsets. */
export function embedCmsInPreparedPdf(
  preparedPdf: Uint8Array,
  cmsDer: Uint8Array,
): Uint8Array {
  const offsets = locateSignaturePlaceholder(preparedPdf);
  const slotHexLen = offsets.contentsHexEnd - offsets.contentsHexStart;
  const cmsHex = Buffer.from(cmsDer).toString('hex');
  if (cmsHex.length > slotHexLen) {
    throw new Error(
      `Assinatura CMS (${cmsDer.length} bytes) excede o espaço reservado no PDF`,
    );
  }
  const finalized = new Uint8Array(preparedPdf);
  const paddedHex = cmsHex.padEnd(slotHexLen, '0');
  Buffer.from(paddedHex, 'latin1').copy(finalized, offsets.contentsHexStart);
  return finalized;
}
