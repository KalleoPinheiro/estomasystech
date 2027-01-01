/** Hora completa em 24h, `00:00` a `23:59`. */
export const TIME_24H_PATTERN = '([01][0-9]|2[0-3]):[0-5][0-9]';

const COMPLETE = new RegExp(`^${TIME_24H_PATTERN}$`);

export const isTime24h = (value: string): boolean => COMPLETE.test(value);

/**
 * Hora digitada, tecla a tecla, para `HH:mm`. Só com números os dois-pontos
 * entram sozinhos (o teclado numérico do celular não os tem); quem digita ou
 * cola um separador ("9:30", "14h30") fica com ele.
 */
export function maskTime24h(raw: string): string {
  const [hour, minute] = raw.split(/\D+/, 2);
  if (minute !== undefined) {
    return minute.length >= 2
      ? `${hour.padStart(2, '0')}:${minute.slice(0, 2)}`
      : `${hour}:${minute}`;
  }
  // "93" só pode ser 9h3x: nenhuma hora começa com 9.
  const digits = /^[3-9]\d/.test(hour) ? `0${hour}` : hour;
  return digits.length > 2
    ? `${digits.slice(0, 2)}:${digits.slice(2, 4)}`
    : digits;
}

/** Ao sair do campo, completa o que ficou pela metade: "9" e "14:" viram hora cheia. */
export function completeTime24h(value: string): string {
  const match = /^(\d{1,2}):?$/.exec(value);
  return match ? `${match[1].padStart(2, '0')}:00` : value;
}
