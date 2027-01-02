import 'server-only';
import { headers } from 'next/headers';

const PHONE_USER_AGENT = /iPhone|iPod|Android.+Mobile|Mobile;.+Firefox/;

/**
 * O navegador diz se é celular: `Sec-CH-UA-Mobile` (Chrome, Edge, Samsung) ou,
 * sem ele (Safari, Firefox), o `User-Agent`. Tablet e computador não são.
 */
export function isPhone(requestHeaders: Pick<Headers, 'get'>): boolean {
  const hint = requestHeaders.get('sec-ch-ua-mobile');
  if (hint !== null) return hint === '?1';
  return PHONE_USER_AGENT.test(requestHeaders.get('user-agent') ?? '');
}

function currentHeaders(): ReturnType<typeof headers> | null {
  try {
    return headers();
  } catch {
    return null;
  }
}

/** O pedido corrente veio de um celular? Fora de requisição, não. */
export async function isPhoneRequest(): Promise<boolean> {
  const pending = currentHeaders();
  return pending ? isPhone(await pending) : false;
}
