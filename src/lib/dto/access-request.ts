import type {
  AccessRequest,
  AccessRequestStatus,
} from '@/domain/access-request/access-request';
import { maskCpf } from '@/domain/shared/cpf';
import { displayBrazilianPhone } from '@/domain/shared/phone';

/** Pedido de acesso visto pelo operador da plataforma; o CPF só sai mascarado. */
export interface AccessRequestDto {
  id: string;
  fullName: string;
  email: string;
  registry: string;
  status: AccessRequestStatus;
  cpfMasked: string | null;
  phone: string | null;
  confirmedAt: string | null;
  decidedAt: string | null;
  createdClinicId: string | null;
  refusalNote: string | null;
}

export const toAccessRequestDto = (
  request: AccessRequest,
): AccessRequestDto => {
  const state = request.toState();
  return {
    id: state.id,
    fullName: state.fullName,
    email: state.email,
    registry: state.registry,
    status: state.status,
    cpfMasked: state.cpf && maskCpf(state.cpf),
    phone: state.phone && displayBrazilianPhone(state.phone),
    confirmedAt: state.confirmedAt?.toISOString() ?? null,
    decidedAt: state.decidedAt?.toISOString() ?? null,
    createdClinicId: state.createdClinicId,
    refusalNote: state.refusalNote,
  };
};
