import { AppointmentChangedError } from '@/domain/shared/errors';

/**
 * Roda a ação da consulta (ler, mudar, gravar) e, se outra gravação entrou
 * entre a leitura e a gravação, relê e tenta de novo uma vez (DEV-238). Se
 * cruzar de novo, o erro sobe e a recepção vê a mensagem para recarregar.
 *
 * A ação só pode ter efeito fora da consulta depois de gravá-la: a primeira
 * tentativa que falha não deixou nada gravado.
 */
export async function rereadOnChange<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    if (!(error instanceof AppointmentChangedError)) {
      throw error;
    }
    return action();
  }
}
