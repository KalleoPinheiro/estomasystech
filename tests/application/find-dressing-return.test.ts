import { describe, expect, it } from 'vitest';
import {
  dressingReturnDueDate,
  findDressingReturn,
} from '@/application/clinical/schedule-dressing-return';
import { FollowUp } from '@/domain/followup/follow-up';
import { zonedInstant } from '@/domain/shared/time-zone';

const record = { appointmentId: 'apt-1', nextChangeOn: '2026-12-02' };

const followUp = (
  over: { appointmentId?: string | null; dueDate?: Date } = {},
) =>
  FollowUp.create({
    patientId: 'pac-1',
    appointmentId:
      over.appointmentId === undefined ? 'apt-1' : over.appointmentId,
    dueDate: over.dueDate ?? zonedInstant(2026, 12, 2, 12, 0),
    reason: 'Troca do curativo',
  });

describe('Feature: retorno já programado para a troca do curativo (#1030)', () => {
  it('Dado a data da próxima troca, Quando calcula o vencimento, Então é o meio-dia da data no fuso da clínica', () => {
    expect(dressingReturnDueDate('2026-12-02').getTime()).toBe(
      zonedInstant(2026, 12, 2, 12, 0).getTime(),
    );
  });

  it('Dado retorno pendente da mesma consulta e data, Quando procura, Então acha esse retorno', () => {
    const match = followUp();
    const others = [
      followUp({ appointmentId: 'apt-2' }),
      followUp({ dueDate: zonedInstant(2026, 12, 3, 12, 0) }),
      followUp({ appointmentId: null }),
    ];

    expect(findDressingReturn([...others, match], record)).toBe(match);
    expect(findDressingReturn(others, record)).toBeUndefined();
  });

  it('Dado o retorno igual já feito, Quando procura, Então não conta como programado', () => {
    expect(findDressingReturn([followUp().markDone()], record)).toBeUndefined();
  });
});
