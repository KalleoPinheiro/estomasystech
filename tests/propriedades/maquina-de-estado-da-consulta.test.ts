import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  Appointment,
  type AppointmentStatus,
} from '@/domain/scheduling/appointment';
import { InvalidStatusTransitionError } from '@/domain/shared/errors';
import { Money } from '@/domain/shared/money';
import { TimeSlot } from '@/domain/shared/time-slot';

/**
 * Máquina de estado da consulta (src/domain/scheduling/appointment.ts),
 * testada contra um modelo de quatro linhas. Toda sequência de ações da
 * recepção leva a consulta ao mesmo status que o modelo prevê, e uma ação
 * proibida lança `InvalidStatusTransitionError` sem mudar nada.
 */

type Acao =
  | { tipo: 'confirm' }
  | { tipo: 'complete' }
  | { tipo: 'cancel'; motivo: string | null }
  | { tipo: 'markNoShow' }
  | { tipo: 'reschedule'; inicioMin: number; duracaoMin: number };

const ATIVOS: readonly AppointmentStatus[] = ['scheduled', 'confirmed'];

/** O modelo: para onde cada ação leva, ou `null` quando é proibida. */
function proximoStatus(
  atual: AppointmentStatus,
  acao: Acao,
): AppointmentStatus | null {
  const ativo = ATIVOS.includes(atual);
  switch (acao.tipo) {
    case 'confirm':
      return atual === 'scheduled' ? 'confirmed' : null;
    case 'complete':
      return ativo ? 'completed' : null;
    case 'cancel':
      return ativo ? 'cancelled' : null;
    case 'markNoShow':
      return ativo ? 'no_show' : null;
    case 'reschedule':
      return ativo ? 'scheduled' : null;
  }
}

const BASE = Date.UTC(2027, 2, 1, 10, 0);

const slotDe = (inicioMin: number, duracaoMin: number) =>
  TimeSlot.create(
    new Date(BASE + inicioMin * 60_000),
    new Date(BASE + (inicioMin + duracaoMin) * 60_000),
  );

const acaoArb: fc.Arbitrary<Acao> = fc.oneof(
  fc.constant<Acao>({ tipo: 'confirm' }),
  fc.constant<Acao>({ tipo: 'complete' }),
  fc.constant<Acao>({ tipo: 'markNoShow' }),
  fc
    .option(fc.string({ maxLength: 40 }), { nil: null })
    .map<Acao>((motivo) => ({ tipo: 'cancel', motivo })),
  fc
    .record({
      inicioMin: fc.integer({ min: 0, max: 60 * 24 * 60 }),
      duracaoMin: fc.integer({ min: 1, max: 240 }),
    })
    .map<Acao>((r) => ({ tipo: 'reschedule', ...r })),
);

function aplicar(consulta: Appointment, acao: Acao): Appointment {
  switch (acao.tipo) {
    case 'confirm':
      return consulta.confirm();
    case 'complete':
      return consulta.complete();
    case 'cancel':
      return consulta.cancel({ reason: acao.motivo });
    case 'markNoShow':
      return consulta.markNoShow();
    case 'reschedule':
      return consulta.reschedule(slotDe(acao.inicioMin, acao.duracaoMin));
  }
}

const nova = () =>
  Appointment.create({
    patientId: 'paciente-1',
    slot: slotDe(0, 60),
    procedure: 'Curativo',
    price: Money.fromCents(15_000),
  });

describe('Propriedade: máquina de estado da consulta', () => {
  it('qualquer sequência de ações segue o modelo; ação proibida lança e não muda a consulta', () => {
    fc.assert(
      fc.property(fc.array(acaoArb, { maxLength: 30 }), (acoes) => {
        let consulta = nova();
        let status: AppointmentStatus = 'scheduled';
        for (const acao of acoes) {
          const esperado = proximoStatus(status, acao);
          if (esperado === null) {
            const antes = consulta;
            expect(() => aplicar(consulta, acao)).toThrow(
              InvalidStatusTransitionError,
            );
            expect(consulta).toBe(antes);
            expect(consulta.status).toBe(status);
            continue;
          }
          consulta = aplicar(consulta, acao);
          status = esperado;
          expect(consulta.status).toBe(status);
        }
      }),
    );
  });

  it('o registro de cancelamento existe se e só se a consulta está cancelada', () => {
    fc.assert(
      fc.property(fc.array(acaoArb, { maxLength: 30 }), (acoes) => {
        let consulta = nova();
        for (const acao of acoes) {
          try {
            consulta = aplicar(consulta, acao);
          } catch {
            // ação proibida: a consulta segue como estava
          }
          expect(consulta.cancellation !== null).toBe(
            consulta.status === 'cancelled',
          );
        }
      }),
    );
  });

  it('status final (concluída, cancelada, falta) é absorvente: nenhuma ação sai dele', () => {
    fc.assert(
      fc.property(
        fc.constantFrom<Acao>(
          { tipo: 'complete' },
          { tipo: 'cancel', motivo: null },
          { tipo: 'markNoShow' },
        ),
        fc.array(acaoArb, { minLength: 1, maxLength: 10 }),
        (fim, depois) => {
          const final = aplicar(nova(), fim);
          for (const acao of depois) {
            expect(() => aplicar(final, acao)).toThrow(
              InvalidStatusTransitionError,
            );
          }
        },
      ),
    );
  });

  it('só consulta ativa conflita, e o conflito é simétrico', () => {
    const consultaArb = fc
      .tuple(
        fc.integer({ min: 0, max: 600 }),
        fc.integer({ min: 1, max: 180 }),
        fc.array(acaoArb, { maxLength: 4 }),
      )
      .map(([inicio, duracao, acoes]) => {
        let c = Appointment.create({
          patientId: 'p',
          slot: slotDe(inicio, duracao),
          procedure: 'Curativo',
          price: Money.fromCents(1),
        });
        for (const acao of acoes) {
          try {
            c = aplicar(c, acao);
          } catch {
            // ignora ação proibida
          }
        }
        return c;
      });
    fc.assert(
      fc.property(consultaArb, consultaArb, (a, b) => {
        expect(a.conflictsWith(b)).toBe(b.conflictsWith(a));
        if (a.conflictsWith(b)) {
          expect(a.isActive && b.isActive).toBe(true);
          expect(a.slot.overlaps(b.slot)).toBe(true);
        }
      }),
    );
  });
});
