import { and, desc, eq } from 'drizzle-orm';
import type { LabExamRepository } from '@/domain/clinical/clinical-repositories';
import {
  LabExam,
  parseLabExamContent,
  serializeLabExamContent,
} from '@/domain/clinical/lab-exam';
import type { FieldCipher } from '@/lib/data-cipher';
import type { AppDb } from './db';
import { patientLabExams } from './schema';
import { withTenant } from './tenant-scope';

/**
 * Exames laboratoriais seriados (#967). O conteúdo clínico (nome, resultado,
 * referência e observação) vai cifrado num JSON só (`content`), e a data do
 * exame fica em claro para ordenação cronológica.
 */
export class DrizzleLabExamRepository implements LabExamRepository {
  constructor(
    private readonly db: AppDb,
    private readonly clinicId: string | null,
    private readonly cipher: FieldCipher,
  ) {}

  async save(exam: LabExam): Promise<void> {
    if (this.clinicId === null) {
      throw new Error(
        'Papel de sistema não pode salvar exame laboratorial (somente leitura cross-empresa)',
      );
    }
    await this.db.insert(patientLabExams).values({
      id: exam.id,
      clinicId: this.clinicId,
      patientId: exam.patientId,
      examDate: exam.examDate,
      content: this.cipher.encrypt(serializeLabExamContent(exam)),
      createdAt: exam.createdAt,
    });
  }

  async findByPatientId(patientId: string): Promise<LabExam[]> {
    const rows = await this.db
      .select()
      .from(patientLabExams)
      .where(
        withTenant(
          patientLabExams,
          this.clinicId,
          eq(patientLabExams.patientId, patientId),
        ),
      )
      .orderBy(
        desc(patientLabExams.examDate),
        desc(patientLabExams.createdAt),
        desc(patientLabExams.id),
      );
    const exams: LabExam[] = [];
    for (const row of rows) {
      if (row.content === null) continue;
      const content = parseLabExamContent(this.cipher.decrypt(row.content));
      exams.push(
        LabExam.restore({
          id: row.id,
          patientId: row.patientId,
          examDate: row.examDate,
          ...content,
          createdAt: row.createdAt,
        }),
      );
    }
    return exams;
  }

  async deleteById(id: string, patientId: string): Promise<boolean> {
    if (this.clinicId === null) {
      throw new Error(
        'Papel de sistema não pode excluir exame laboratorial (somente leitura cross-empresa)',
      );
    }
    const deleted = await this.db
      .delete(patientLabExams)
      .where(
        withTenant(
          patientLabExams,
          this.clinicId,
          and(
            eq(patientLabExams.id, id),
            eq(patientLabExams.patientId, patientId),
          ),
        ),
      )
      .returning({ id: patientLabExams.id });
    return deleted.length > 0;
  }
}
