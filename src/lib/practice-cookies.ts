/**
 * Lembranças deste aparelho para quem atende sozinha (DEV-273). Cookie, e não
 * `localStorage`, para o servidor já montar a tela Hoje certa no HTML, sem
 * salto. O valor é o id do cadastro profissional: outra pessoa no mesmo
 * aparelho não herda a escolha.
 */
export const FIRST_STEPS_HIDDEN_COOKIE = 'estomasystech_passos_ocultos';
export const WAS_SOLO_COOKIE = 'estomasystech_atendia_sozinha';

const ONE_YEAR_SECONDS = 31_536_000;

/** Linha de `Set-Cookie`/`document.cookie`; `value` nulo apaga. */
export function deviceCookie(name: string, value: string | null): string {
  const maxAge = value === null ? 0 : ONE_YEAR_SECONDS;
  return `${name}=${value ?? ''}; Path=/; Max-Age=${maxAge}; SameSite=Lax`;
}

/** Grava (ou apaga, com `null`) a lembrança neste aparelho. Só no navegador. */
export function rememberOnDevice(name: string, value: string | null): void {
  // biome-ignore lint/suspicious/noDocumentCookie: a Cookie Store API ainda falta em navegadores que a equipe usa
  document.cookie = deviceCookie(name, value);
}

/** Há uma lembrança com valor neste aparelho? Só no navegador. */
export function isRememberedOnDevice(name: string): boolean {
  return document.cookie
    .split('; ')
    .some((pair) => pair.startsWith(`${name}=`) && pair !== `${name}=`);
}
