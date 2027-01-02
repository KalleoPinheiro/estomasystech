/** O que a regra lê de cada cadastro profissional. */
export interface PracticeMember {
  id: string;
  isActive: boolean;
}

/**
 * Como a pessoa trabalha (DEV-273), pelo tamanho real da equipe: `solo` quando
 * a única profissional ativa da empresa é ela mesma; `team` quando ela atende
 * e há mais alguém ativo; `null` quando ela não atende. O tipo do cadastro
 * (CPF ou CNPJ) não entra: ele não diz quantas pessoas atendem.
 */
export function practiceOf(
  ownProfessionalId: string | null,
  members: readonly PracticeMember[],
): 'solo' | 'team' | null {
  const active = members.filter((member) => member.isActive);
  if (!active.some((member) => member.id === ownProfessionalId)) return null;
  return active.length === 1 ? 'solo' : 'team';
}
