import { describe, expect, it } from 'vitest';
import {
  DRESSING_RETURN_REASON,
  ScheduleDressingReturn,
} from '@/application/clinical/schedule-dressing-return';
import type { DressingRecordRepository } from '@/domain/clinical/clinical-repositories';
import {
  type DressingContent,
  DressingRecord,
} from '@/domain/clinical/dressing-record';
import { FollowUp } from '@/domain/followup/follow-up';
import { NotFoundError, ValidationError } from '@/domain/shared/errors';
import { InMemoryFollowUpRepository } from '@/infrastructure/persistence/in-memory/in-memory-inventory-repositories';

const PATIENT = 'pac-1';

const content = (nextChangeOn: string): DressingContent => ({
  painBefore: null,
  removal: null,
  cleansingMethod: null,
  cleansingSolution: null,
  debridementType: null,
  debridementResult: null,
  adjuvantTherapy: null,
  periwoundProtection: null,
  primaryCover: 'Alginato',
  secondaryCover: null,
  fixation: null,
  guidance: null,
  painAfter: null,
  nextChangeOn,
  laser: null,
});

const recordOf = (patientId = PATIENT) =>
  DressingRecord.create({
    patientId,
    appointmentId: 'apt-1',
    content: content('2026-12-02'),
  });

/** Repositório do curativo só com a leitura por paciente que o caso de uso usa. */
const setup = (records: DressingRecord[]) => {
  const dressingRecords = {
    findByPatientId: async (patientId: string) =>
      records.filter((r) => r.patientId === patientId),
  } as unknown as DressingRecordRepository;
  const followUps = new InMemoryFollowUpRepository();
  return {
    followUps,
    useCase: new ScheduleDressingReturn(dressingRecords, followUps),
  };
};

describe('Feature: retorno sugerido pela próxima troca do curativo (#963, T6)', () => {
  it('Dado um curativo com próxima troca, Quando a equipe confirma, Então nasce um retorno pendente da consulta, no dia da troca', async () => {
    const record = recordOf();
    const { useCase, followUps } = setup([record]);

    const followUp = await useCase.execute({
      patientId: PATIENT,
      dressingRecordId: record.id,
    });

    expect(followUp.patientId).toBe(PATIENT);
    expect(followUp.appointmentId).toBe('apt-1');
    expect(followUp.status).toBe('pending');
    expect(followUp.reason).toBe(DRESSING_RETURN_REASON);
    expect(followUp.dueDate.toISOString()).toBe('2026-12-02T12:00:00.000Z');
    expect(await followUps.findAll({ patientId: PATIENT })).toHaveLength(1);
  });

  it('Dado o retorno já pendente, Quando confirma de novo, Então devolve o mesmo, sem duplicar', async () => {
    const record = recordOf();
    const { useCase, followUps } = setup([record]);
    const first = await useCase.execute({
      patientId: PATIENT,
      dressingRecordId: record.id,
    });

    const second = await useCase.execute({
      patientId: PATIENT,
      dressingRecordId: record.id,
    });

    expect(second.id).toBe(first.id);
    expect(await followUps.findAll({ patientId: PATIENT })).toHaveLength(1);
  });

  it('Dado retornos pendentes de outra consulta ou de outra data, Quando confirma, Então cria um novo', async () => {
    const record = recordOf();
    const { useCase, followUps } = setup([record]);
    await followUps.save(
      FollowUp.create({
        patientId: PATIENT,
        appointmentId: 'apt-2',
        dueDate: new Date('2026-12-02T12:00:00.000Z'),
        reason: 'Outro',
      }),
    );
    await followUps.save(
      FollowUp.create({
        patientId: PATIENT,
        appointmentId: 'apt-1',
        dueDate: new Date('2026-12-03T12:00:00.000Z'),
        reason: 'Outro',
      }),
    );

    await useCase.execute({ patientId: PATIENT, dressingRecordId: record.id });

    expect(await followUps.findAll({ patientId: PATIENT })).toHaveLength(3);
  });

  it('Dado curativo de outro paciente ou inexistente, Quando confirma, Então não encontrado', async () => {
    const record = recordOf('pac-2');
    const { useCase } = setup([record]);

    await expect(
      useCase.execute({ patientId: PATIENT, dressingRecordId: record.id }),
    ).rejects.toThrow(new NotFoundError('Curativo', record.id));
  });

  it('Dado dois curativos do paciente, Quando confirma o segundo, Então o retorno usa a consulta dele', async () => {
    const first = recordOf();
    const second = DressingRecord.create({
      patientId: PATIENT,
      appointmentId: 'apt-9',
      content: content('2026-12-09'),
    });
    const { useCase } = setup([first, second]);

    const followUp = await useCase.execute({
      patientId: PATIENT,
      dressingRecordId: second.id,
    });

    expect(followUp.appointmentId).toBe('apt-9');
    expect(followUp.dueDate.toISOString()).toBe('2026-12-09T12:00:00.000Z');
  });

  it('Dado retorno da mesma consulta e data já resolvido, ou pendente de outro paciente, Quando confirma, Então cria um novo pendente', async () => {
    const record = recordOf();
    const { useCase, followUps } = setup([record]);
    const sameSlot = {
      appointmentId: 'apt-1',
      dueDate: new Date('2026-12-02T12:00:00.000Z'),
      reason: 'Outro',
    };
    const done = FollowUp.create({
      ...sameSlot,
      patientId: PATIENT,
    }).markDone();
    const other = FollowUp.create({ ...sameSlot, patientId: 'pac-2' });
    await followUps.save(done);
    await followUps.save(other);

    const followUp = await useCase.execute({
      patientId: PATIENT,
      dressingRecordId: record.id,
    });

    expect([done.id, other.id]).not.toContain(followUp.id);
    expect(followUp.status).toBe('pending');
  });

  it('Dado curativo anonimizado (sem conteúdo), Quando confirma, Então recusa sem criar retorno', async () => {
    const record = DressingRecord.restore({
      id: 'cur-anon',
      patientId: PATIENT,
      appointmentId: 'apt-1',
      conditionId: null,
      professionalId: null,
      content: null,
      items: [],
      createdAt: new Date('2026-01-01T00:00:00Z'),
    });
    const { useCase, followUps } = setup([record]);

    await expect(
      useCase.execute({ patientId: PATIENT, dressingRecordId: record.id }),
    ).rejects.toThrow(
      new ValidationError('Curativo sem data da próxima troca'),
    );
    expect(await followUps.findAll({ patientId: PATIENT })).toHaveLength(0);
  });
});

describe('Feature: trilha só na criação do retorno (CodeRabbit no PR 1028)', () => {
  it('Dado o primeiro e o segundo clique, Quando confirma, Então só o primeiro diz que criou', async () => {
    const record = recordOf();
    const { useCase } = setup([record]);
    const input = { patientId: PATIENT, dressingRecordId: record.id };

    const first = await useCase.executeWithOutcome(input);
    const second = await useCase.executeWithOutcome(input);

    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.followUp.id).toBe(first.followUp.id);
  });
});
