import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isPhone, isPhoneRequest } from '@/lib/server/phone-request';

const mocks = vi.hoisted(() => ({ headers: vi.fn() }));
vi.mock('next/headers', () => ({ headers: mocks.headers }));

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
const IPAD =
  'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1';
const ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36';
const ANDROID_TABLET =
  'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 Chrome/130.0 Safari/537.36';
const FIREFOX =
  'Mozilla/5.0 (Android 14; Mobile; rv:130.0) Gecko/130.0 Firefox/130.0';
const DESKTOP =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36';

beforeEach(() => mocks.headers.mockReset());

describe('Feature: reconhecer o celular pelo pedido (AGE-RN-35)', () => {
  it.each([
    ['iPhone', IPHONE, true],
    ['Android', ANDROID, true],
    ['Firefox no Android', FIREFOX, true],
    ['iPad', IPAD, false],
    ['tablet Android', ANDROID_TABLET, false],
    ['computador', DESKTOP, false],
  ])('%s pelo User-Agent', (_name, userAgent, expected) => {
    expect(isPhone(new Headers({ 'user-agent': userAgent }))).toBe(expected);
  });

  it('Sem cabeçalho nenhum, não é celular', () => {
    expect(isPhone(new Headers())).toBe(false);
  });

  it('A dica do navegador vale mais que o User-Agent', () => {
    expect(
      isPhone(new Headers({ 'sec-ch-ua-mobile': '?0', 'user-agent': ANDROID })),
    ).toBe(false);
    expect(
      isPhone(new Headers({ 'sec-ch-ua-mobile': '?1', 'user-agent': DESKTOP })),
    ).toBe(true);
  });

  it('Lê o pedido corrente; fora de requisição, não é celular', async () => {
    mocks.headers.mockResolvedValueOnce(new Headers({ 'user-agent': IPHONE }));
    expect(await isPhoneRequest()).toBe(true);

    mocks.headers.mockImplementationOnce(() => {
      throw new Error('fora de requisição');
    });
    expect(await isPhoneRequest()).toBe(false);
  });
});
