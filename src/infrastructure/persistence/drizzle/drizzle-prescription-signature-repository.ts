import { eq, getTableColumns, inArray } from 'drizzle-orm';
import type { PrescriptionSignatureRepository } from '@/domain/clinical/clinical-repositories';
import type {
  PrescriptionSignatureMetadata,
  PscProvider,
  SignaturePolicy,
} from '@/domain/clinical/prescription-signature';
import { ValidationError } from '@/domain/shared/errors';
import type { FieldCipher } from '@/lib/data-cipher';
import type { AppDb } from './db';
import {
  nursingPrescriptions,
  patients,
  prescriptionSignatures,
} from './schema';
import { withTenant } from './tenant-scope';

type Row = Omit<typeof prescriptionSignatures.$inferSelect, 'signedPdf'>;

// Metadados sem o PDF: a lista de receituários não carrega binário (só `readSignedPdf`).
const { signedPdf: _signedPdf, ...METADATA_COLUMNS } = getTableColumns(
  prescriptionSignatures,
);

/**
 * Assinatura ICP-Brasil do receituário (#958, ADR-119). O PDF assinado (em
 * Base64) e o Subject do certificado, que traz o CPF da signatária, vão
 * cifrados com a chave de dados (ADR-006, ADR-015). Grava uma vez; não há
 * update fora da retenção.
 */
export class DrizzlePrescriptionSignatureRepository
  implements PrescriptionSignatureRepository
{
  constructor(
    private readonly db: AppDb,
    private readonly clinicId: string | null,
    private readonly cipher: FieldCipher,
  ) {}

  private toMetadata(row: Row): PrescriptionSignatureMetadata {
    return {
      prescriptionId: row.prescriptionId,
      signedBy: row.signedBy,
      signedPdfSha256: row.signedPdfSha256,
      signerCertSubject: this.cipher.decrypt(row.signerCertSubject),
      signerCertSerial: row.signerCertSerial,
      signerCertIssuer: row.signerCertIssuer,
      signaturePolicy: row.signaturePolicy as SignaturePolicy,
      pscProvider: row.pscProvider as PscProvider,
      signedAt: row.signedAt,
      tsaTimestampAt: row.tsaTimestampAt,
    };
  }

  async save(
    metadata: PrescriptionSignatureMetadata,
    signedPdf: Uint8Array,
  ): Promise<void> {
    if (this.clinicId === null) {
      throw new Error(
        'Papel de sistema não pode salvar assinatura de receituário (somente leitura cross-empresa)',
      );
    }
    await this.assertPatientNotAnonymized(metadata.prescriptionId);
    await this.db.insert(prescriptionSignatures).values({
      prescriptionId: metadata.prescriptionId,
      clinicId: this.clinicId,
      signedBy: metadata.signedBy,
      signedPdf: this.cipher.encrypt(Buffer.from(signedPdf).toString('base64')),
      signedPdfSha256: metadata.signedPdfSha256,
      signerCertSubject: this.cipher.encrypt(metadata.signerCertSubject),
      signerCertSerial: metadata.signerCertSerial,
      signerCertIssuer: metadata.signerCertIssuer,
      signaturePolicy: metadata.signaturePolicy,
      pscProvider: metadata.pscProvider,
      signedAt: metadata.signedAt,
      tsaTimestampAt: metadata.tsaTimestampAt,
    });
  }

  /**
   * Trava o paciente (FOR SHARE) e confere a anonimização na mesma transação:
   * a retenção, que atualiza essa linha, espera esta gravação e depois limpa a
   * assinatura, ou já anonimizou e aqui recusa. O PDF montado antes da espera
   * no provedor nunca fica de um paciente anonimizado.
   */
  private async assertPatientNotAnonymized(prescriptionId: string) {
    const [owner] = await this.db
      .select({ anonymizedAt: patients.anonymizedAt })
      .from(nursingPrescriptions)
      .innerJoin(patients, eq(patients.id, nursingPrescriptions.patientId))
      .where(
        withTenant(
          nursingPrescriptions,
          this.clinicId,
          eq(nursingPrescriptions.id, prescriptionId),
        ),
      )
      .limit(1)
      .for('share', { of: patients });
    if (!owner || owner.anonymizedAt !== null) {
      throw new ValidationError(
        'Receituário anonimizado pela retenção não pode ser assinado',
      );
    }
  }

  private byId(prescriptionId: string) {
    return withTenant(
      prescriptionSignatures,
      this.clinicId,
      eq(prescriptionSignatures.prescriptionId, prescriptionId),
    );
  }

  async findByPrescriptionId(
    prescriptionId: string,
  ): Promise<PrescriptionSignatureMetadata | null> {
    const [row] = await this.db
      .select(METADATA_COLUMNS)
      .from(prescriptionSignatures)
      .where(this.byId(prescriptionId))
      .limit(1);
    return row ? this.toMetadata(row) : null;
  }

  async findByPrescriptionIds(
    prescriptionIds: readonly string[],
  ): Promise<PrescriptionSignatureMetadata[]> {
    if (prescriptionIds.length === 0) return [];
    const rows = await this.db
      .select(METADATA_COLUMNS)
      .from(prescriptionSignatures)
      .where(
        withTenant(
          prescriptionSignatures,
          this.clinicId,
          inArray(prescriptionSignatures.prescriptionId, [...prescriptionIds]),
        ),
      );
    return rows.map((row) => this.toMetadata(row));
  }

  async readSignedPdf(prescriptionId: string): Promise<Uint8Array | null> {
    const [row] = await this.db
      .select({ signedPdf: prescriptionSignatures.signedPdf })
      .from(prescriptionSignatures)
      .where(this.byId(prescriptionId))
      .limit(1);
    if (!row?.signedPdf) return null;
    return new Uint8Array(
      Buffer.from(this.cipher.decrypt(row.signedPdf), 'base64'),
    );
  }
}
