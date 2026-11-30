import { PDFPage } from 'pdf-lib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { accentColor, letterheadOf } from '@/lib/documents/letterhead-pdf';
import {
  type PlanProposalDocument,
  renderPlanProposalPdf,
} from '@/lib/documents/plan-proposal-pdf';
import {
  type PrescriptionDocument,
  renderPrescriptionPdf,
} from '@/lib/documents/prescription-pdf';
import type { ClinicInfoDto } from '@/lib/dto';

/** Timbre da clínica nos PDFs do receituário e da proposta (#1077, ACE-RN-76). */

const clinic: ClinicInfoDto = {
  name: 'Clínica Aurora',
  cnpj: null,
  address: null,
  city: null,
  professionalName: null,
  professionalRegistry: null,
};

const LETTERHEAD = {
  color: '#1f7a8c',
  footer: 'Tel. (11) 0000-0000\n\nCOREN-SP 123',
};
const TEAL = {
  type: 'RGB',
  red: 0x1f / 255,
  green: 0x7a / 255,
  blue: 0x8c / 255,
};

const prescription: PrescriptionDocument = {
  issuer: {
    name: 'Clínica Aurora',
    document: null,
    registry: null,
    address: null,
  },
  patientName: 'Maria das Dores',
  items: [{ label: 'Cuidados com lesões', frequency: 'diária' }],
  issuedOn: '30/11/2026',
  city: null,
  documentNumber: 'RCT-ABCDEF12',
  signer: { name: 'Enf. Ana Lima', registry: null },
};

const proposal: PlanProposalDocument = {
  issuer: prescription.issuer,
  city: null,
  patientName: 'Maria das Dores',
  procedureName: 'Curativo',
  singlePriceCents: 30_000,
  terms: {
    objective: 'Cicatrizar a lesão',
    totalSessions: 4,
    priceCents: 100_000,
    pricePerSessionCents: 25_000,
    frequency: null,
    duration: null,
    modality: null,
    reassessmentOn: null,
    therapies: null,
    materials: null,
    payment: null,
    emergencyContact: null,
  },
  issuedOn: '30/11/2026',
  validUntil: '30/12/2026',
  reassessmentOn: null,
  nextAppointment: null,
  signer: { name: 'Enf. Ana Lima', registry: null },
};

interface Drawn {
  texts: string[];
  bands: { color?: unknown; pageIndex: number }[];
  lines: { color?: unknown; thickness?: number }[];
}

function spyDrawing(): Drawn {
  const drawn: Drawn = { texts: [], bands: [], lines: [] };
  const pages: PDFPage[] = [];
  vi.spyOn(PDFPage.prototype, 'drawText').mockImplementation((text) => {
    drawn.texts.push(text);
  });
  vi.spyOn(PDFPage.prototype, 'drawLine').mockImplementation((options) => {
    drawn.lines.push(options);
  });
  vi.spyOn(PDFPage.prototype, 'drawRectangle').mockImplementation(function (
    this: PDFPage,
    options,
  ) {
    if (!pages.includes(this)) pages.push(this);
    drawn.bands.push({ color: options?.color, pageIndex: pages.indexOf(this) });
  });
  return drawn;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Feature: timbre nos PDFs (#1077)', () => {
  it('Dada clínica sem cor nem rodapé, Quando monta o timbre, Então a chave não existe', () => {
    expect(letterheadOf(clinic)).toEqual({});
  });

  it('Dada só a cor ou só o rodapé, Quando monta o timbre, Então o outro vai nulo', () => {
    expect(letterheadOf({ ...clinic, letterheadColor: '#112233' })).toEqual({
      letterhead: { color: '#112233', footer: null },
    });
    expect(letterheadOf({ ...clinic, letterheadFooter: 'Tel.' })).toEqual({
      letterhead: { color: null, footer: 'Tel.' },
    });
  });

  it('Dada a cor, Quando converte para o PDF, Então vira RGB; fora do formato ou ausente, sem cor', () => {
    expect(accentColor(LETTERHEAD)).toEqual(TEAL);
    expect(accentColor({ color: 'red', footer: null })).toBeUndefined();
    expect(accentColor({ color: null, footer: 'Tel.' })).toBeUndefined();
    expect(accentColor(undefined)).toBeUndefined();
  });

  it('Dado receituário com timbre, Quando desenha, Então a faixa e a linha do cabeçalho saem na cor e o rodapé sai depois da assinatura', async () => {
    const drawn = spyDrawing();

    await renderPrescriptionPdf({ ...prescription, letterhead: LETTERHEAD });

    expect(drawn.bands).toEqual([{ color: TEAL, pageIndex: 0 }]);
    expect(drawn.lines[0]).toMatchObject({ color: TEAL, thickness: 1.5 });
    expect(drawn.lines.at(-1)).toMatchObject({ color: TEAL });
    const signer = drawn.texts.indexOf('Enf. Ana Lima');
    expect(drawn.texts.indexOf('Tel. (11) 0000-0000')).toBeGreaterThan(signer);
    expect(drawn.texts.indexOf('COREN-SP 123')).toBe(
      drawn.texts.indexOf('Tel. (11) 0000-0000') + 1,
    );
  });

  it('Dado receituário longo com cor, Quando continua em página nova, Então cada página tem a faixa', async () => {
    const drawn = spyDrawing();
    const items = Array.from({ length: 40 }, (_, i) => ({
      label: `Intervenção ${i + 1}`,
      frequency: 'diária',
    }));

    await renderPrescriptionPdf({
      ...prescription,
      items,
      letterhead: LETTERHEAD,
    });

    expect(drawn.bands.length).toBeGreaterThan(1);
    expect(drawn.bands.map((band) => band.pageIndex)).toEqual(
      drawn.bands.map((_, index) => index),
    );
  });

  it('Dado só o rodapé, Quando desenha, Então sai o rodapé com linhas pretas e sem faixa', async () => {
    const drawn = spyDrawing();

    await renderPrescriptionPdf({
      ...prescription,
      letterhead: { color: null, footer: 'Tel. 11' },
    });

    expect(drawn.bands).toEqual([]);
    expect(drawn.texts).toContain('Tel. 11');
    expect(drawn.lines.every((line) => line.thickness === 0.8)).toBe(true);
  });

  it('Dada só a cor, Quando desenha, Então sai a faixa e nenhum rodapé', async () => {
    const drawn = spyDrawing();

    await renderPrescriptionPdf({
      ...prescription,
      letterhead: { color: '#1f7a8c', footer: null },
    });

    expect(drawn.bands).toHaveLength(1);
    expect(drawn.lines).toHaveLength(2);
  });

  it('Dado receituário sem timbre (emitido antes), Quando desenha, Então sai como antes', async () => {
    const drawn = spyDrawing();

    await renderPrescriptionPdf(prescription);

    expect(drawn.bands).toEqual([]);
    expect(drawn.lines.every((line) => line.thickness === 0.8)).toBe(true);
    expect(drawn.texts.at(-1)).toBe(
      'Documento nº RCT-ABCDEF12, emitido em 30/11/2026.',
    );
  });

  it('Dada proposta com timbre, Quando desenha, Então leva a faixa, a linha na cor e o rodapé', async () => {
    const drawn = spyDrawing();

    await renderPlanProposalPdf({ ...proposal, letterhead: LETTERHEAD });

    expect(drawn.bands).toEqual([{ color: TEAL, pageIndex: 0 }]);
    expect(drawn.lines[0]).toMatchObject({ color: TEAL });
    expect(drawn.texts.indexOf('COREN-SP 123')).toBeGreaterThan(
      drawn.texts.indexOf('Enf. Ana Lima'),
    );
  });

  it('Dada proposta sem timbre, Quando desenha, Então sem faixa nem rodapé', async () => {
    const drawn = spyDrawing();

    await renderPlanProposalPdf(proposal);

    expect(drawn.bands).toEqual([]);
    expect(drawn.texts).not.toContain('COREN-SP 123');
  });
});
