import type { ClinicRepository } from '@/domain/clinic/clinic-repository';
import { type Letterhead, parseLetterhead } from '@/domain/clinic/letterhead';
import { NotFoundError } from '@/domain/shared/errors';

/**
 * Timbre dos documentos (#965): o Admin de Empresa escolhe a cor de destaque e
 * o texto do rodapé; a rota confere o papel. O escopo vem do repositório.
 */
export class UpdateClinicLetterhead {
  constructor(private readonly clinics: ClinicRepository) {}

  async execute(
    clinicId: string,
    input: { color?: unknown; footer?: unknown },
  ): Promise<Letterhead> {
    const letterhead = parseLetterhead(input);
    const clinic = await this.clinics.findById(clinicId);
    if (!clinic) throw new NotFoundError('Clínica', clinicId);
    await this.clinics.saveLetterhead(clinic.withLetterhead(letterhead));
    return letterhead;
  }
}
