import { normalizeCpf } from '../shared/cpf';
import {
  InvalidStatusTransitionError,
  ValidationError,
} from '../shared/errors';
import { newId } from '../shared/id';
import { normalizeOptionalEmail } from '../shared/person-validation';
import { normalizeBrazilianPhoneOrThrow } from '../shared/phone';

/**
 * Pedido de acesso de uma profissional autônoma (DEV-274). `pending` = ainda
 * não confirmou o e-mail e não aparece para o operador; `confirmed` = espera a
 * decisão dele; `approved` e `refused` são finais.
 */
export const ACCESS_REQUEST_STATUSES = [
  'pending',
  'confirmed',
  'approved',
  'refused',
] as const;
export type AccessRequestStatus = (typeof ACCESS_REQUEST_STATUSES)[number];

const DAY_MS = 24 * 60 * 60 * 1000;
/** Com esta fila à espera do operador, a página pública para de aceitar pedido. */
export const MAX_WAITING_REQUESTS = 30;

/** Prazos de exclusão: não confirmado conta do pedido; os demais, da última mudança. */
export const PENDING_RETENTION_DAYS = 7;
export const ACCESS_REQUEST_RETENTION_DAYS = 30;

export const FULL_NAME_MAX = 200;
export const REFUSAL_NOTE_MAX = 500;
const FULL_NAME_MIN = 3;

export const ALREADY_DECIDED_MESSAGE =
  'Este pedido já foi decidido ou ainda não teve o e-mail confirmado';

const STATES =
  'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO';
export const BRAZILIAN_STATES: readonly string[] = STATES.split(' ');

/**
 * Só o endereço, no formato que o campo de e-mail do navegador aceita: sem
 * nome, sinais de maior e menor, espaço nem caractere invisível.
 */
const PLAIN_EMAIL =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;
export const isPlainEmail = (value: string): boolean => PLAIN_EMAIL.test(value);

const COREN_NUMBER = /^\d{3,9}$/;
const COREN_SEPARATORS = /[.\s]/g;

export interface AccessRequestProps {
  fullName: string;
  email: string;
  corenState: string;
  corenNumber: string;
}

export interface AccessRequestState {
  id: string;
  fullName: string;
  email: string;
  /** `COREN-SP 123456`, a forma que vai para o cadastro da profissional. */
  registry: string;
  status: AccessRequestStatus;
  /** CPF e telefone só existem entre a confirmação e a decisão. */
  cpf: string | null;
  phone: string | null;
  createdAt: Date;
  confirmedAt: Date | null;
  decidedAt: Date | null;
  decidedBy: string | null;
  /** Empresa criada na aprovação. */
  createdClinicId: string | null;
  /** Só o operador vê; nunca vai no e-mail. */
  refusalNote: string | null;
  /** Link que confirma o e-mail; só existe entre o envio e a confirmação. */
  confirmation?: ConfirmationLink;
}

export interface ConfirmationLink {
  /** O segredo só existe no e-mail. */
  hash: string;
  expiresAt: Date;
}

/** Dados que a criação da empresa exige, garantidos num pedido confirmado. */
export interface ConfirmedContact {
  cpf: string;
  phone: string;
}

function normalizeRegistry(state: string, number: string): string {
  const uf = state.trim().toUpperCase();
  if (!BRAZILIAN_STATES.includes(uf)) {
    throw new ValidationError('Escolha o estado do COREN');
  }
  const digits = number.replace(COREN_SEPARATORS, '');
  if (!COREN_NUMBER.test(digits)) {
    throw new ValidationError(
      'Número do COREN inválido: informe só os números',
    );
  }
  return `COREN-${uf} ${digits}`;
}

function normalizeFullName(raw: string): string {
  const name = raw.replace(/\s+/g, ' ').trim();
  if (name.length < FULL_NAME_MIN || name.length > FULL_NAME_MAX) {
    throw new ValidationError('Informe o nome completo');
  }
  return name;
}

export class AccessRequest {
  private constructor(private readonly state: AccessRequestState) {}

  static create(props: AccessRequestProps, now: Date): AccessRequest {
    const email = normalizeOptionalEmail(props.email);
    if (email === null) throw new ValidationError('Informe o e-mail');
    if (!isPlainEmail(email)) throw new ValidationError('E-mail inválido');
    return new AccessRequest({
      id: newId(),
      fullName: normalizeFullName(props.fullName),
      email,
      registry: normalizeRegistry(props.corenState, props.corenNumber),
      status: 'pending',
      cpf: null,
      phone: null,
      createdAt: now,
      confirmedAt: null,
      decidedAt: null,
      decidedBy: null,
      createdClinicId: null,
      refusalNote: null,
    });
  }

  static restore(state: AccessRequestState): AccessRequest {
    return new AccessRequest({ ...state });
  }

  /** Liga o pedido ao link que confirma o e-mail (`issueConfirmationLink`). */
  withConfirmation(confirmation: ConfirmationLink): AccessRequest {
    this.assertPending();
    return new AccessRequest({ ...this.state, confirmation });
  }

  /** Dona do e-mail confirmou e completou os dados que a conta exige. */
  confirm(contact: { cpf: string; phone: string }, now: Date): AccessRequest {
    this.assertPending();
    return new AccessRequest({
      ...this.state,
      status: 'confirmed',
      cpf: normalizeCpf(contact.cpf),
      phone: normalizeBrazilianPhoneOrThrow(contact.phone),
      confirmedAt: now,
      confirmation: undefined,
    });
  }

  private assertPending(): void {
    if (this.state.status !== 'pending') {
      throw new InvalidStatusTransitionError('Este pedido já foi confirmado');
    }
  }

  /** Aprovado: CPF e telefone passam a morar só na empresa criada. */
  approve(decision: { clinicId: string; by: string; at: Date }): AccessRequest {
    return this.decide('approved', decision, {
      createdClinicId: decision.clinicId,
    });
  }

  refuse(decision: {
    by: string;
    at: Date;
    note?: string | null;
  }): AccessRequest {
    const note = decision.note?.trim() || null;
    if (note !== null && note.length > REFUSAL_NOTE_MAX) {
      throw new ValidationError(
        `A observação pode ter até ${REFUSAL_NOTE_MAX} caracteres`,
      );
    }
    return this.decide('refused', decision, { refusalNote: note });
  }

  private decide(
    status: 'approved' | 'refused',
    decision: { by: string; at: Date },
    extra: Partial<AccessRequestState>,
  ): AccessRequest {
    this.confirmedContact();
    return new AccessRequest({
      ...this.state,
      ...extra,
      status,
      cpf: null,
      phone: null,
      decidedAt: decision.at,
      decidedBy: decision.by,
    });
  }

  /** CPF e telefone do pedido que espera decisão; fora desse estado, recusa. */
  confirmedContact(): ConfirmedContact {
    const { status, cpf, phone } = this.state;
    if (status !== 'confirmed' || cpf === null || phone === null) {
      throw new InvalidStatusTransitionError(ALREADY_DECIDED_MESSAGE);
    }
    return { cpf, phone };
  }

  get id(): string {
    return this.state.id;
  }

  get fullName(): string {
    return this.state.fullName;
  }

  get email(): string {
    return this.state.email;
  }

  get registry(): string {
    return this.state.registry;
  }

  get status(): AccessRequestStatus {
    return this.state.status;
  }

  toState(): AccessRequestState {
    return { ...this.state };
  }
}

/** Cortes da exclusão: some o que é estritamente anterior. */
export function accessRequestCutoffs(now: Date): {
  pending: Date;
  settled: Date;
} {
  const before = (days: number) => new Date(now.getTime() - days * DAY_MS);
  return {
    pending: before(PENDING_RETENTION_DAYS),
    settled: before(ACCESS_REQUEST_RETENTION_DAYS),
  };
}
