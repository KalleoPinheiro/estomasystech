import type { DressingRecordRepository } from '@/domain/clinical/clinical-repositories';
import { FollowUp } from '@/domain/followup/follow-up';
import type { FollowUpRepository } from '@/domain/followup/follow-up-repository';
import { NotFoundError, ValidationError } from '@/domain/shared/errors';
import { zonedInstant } from '@/domain/shared/time-zone';

export const DRESSING_RETURN_REASON = 'Troca do curativo';

export interface ScheduleDressingReturnInput {
  patientId: string;
  dressingRecordId: string;
}

/**
 * Próxima troca do curativo vira retorno pendente (#963, T6; D6): a data só
 * sugere, e o retorno nasce quando a equipe confirma. Vence ao meio-dia da
 * data da troca no fuso da clínica. Confirmar de novo devolve o retorno
 * pendente que já existe para a mesma consulta e data, sem duplicar.
 */
export class ScheduleDressingReturn {
  constructor(
    private readonly dressingRecords: DressingRecordRepository,
    private readonly followUps: FollowUpRepository,
  ) {}

  async execute(input: ScheduleDressingReturnInput): Promise<FollowUp> {
    const records = await this.dressingRecords.findByPatientId(input.patientId);
    const record = records.find((r) => r.id === input.dressingRecordId);
    if (!record) {
      throw new NotFoundError('Curativo', input.dressingRecordId);
    }
    const nextChangeOn = record.content?.nextChangeOn;
    if (!nextChangeOn) {
      throw new ValidationError('Curativo sem data da próxima troca');
    }
    const [year, month, day] = nextChangeOn.split('-').map(Number);
    const dueDate = zonedInstant(year, month, day, 12, 0);
    const pending = await this.followUps.findAll({
      patientId: input.patientId,
      status: 'pending',
    });
    const existing = pending.find(
      (followUp) =>
        followUp.appointmentId === record.appointmentId &&
        followUp.dueDate.getTime() === dueDate.getTime(),
    );
    if (existing) return existing;
    const followUp = FollowUp.create({
      patientId: input.patientId,
      appointmentId: record.appointmentId,
      dueDate,
      reason: DRESSING_RETURN_REASON,
    });
    await this.followUps.save(followUp);
    return followUp;
  }
}
