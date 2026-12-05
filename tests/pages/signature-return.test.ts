// @vitest-environment jsdom

import { afterEach, describe, expect, it } from 'vitest';
import {
  consumeSignatureReturn,
  SIGNATURE_RESULT_MESSAGES,
  signatureReturnPlan,
} from '@/app/(staff)/pacientes/signature-return';

/**
 * Retorno do VIDaaS na URL (#958): só textos da lista fechada, lido uma vez e
 * limpo; o retorno sem fluxo (sem plano) cai na lista de pacientes.
 */
const go = (search: string, path = '/pacientes/p1') =>
  window.history.replaceState(null, '', `${path}${search}`);

afterEach(() => go('', '/'));

describe('Feature: aviso do retorno da assinatura ICP-Brasil (#958)', () => {
  it('Dado retorno ok do plano, Quando lê, Então avisa sucesso e limpa a URL mantendo a aba', () => {
    go('?aba=planoCuidados&plano=plano-1&assinatura=ok');

    expect(signatureReturnPlan()).toBe('plano-1');
    expect(consumeSignatureReturn('outro-plano')).toBeNull();
    expect(consumeSignatureReturn('plano-1')).toEqual({
      ok: true,
      message: 'Receituário assinado com certificado ICP-Brasil',
    });
    expect(window.location.search).toBe('?aba=planoCuidados');
    expect(consumeSignatureReturn('plano-1')).toBeNull();
    expect(signatureReturnPlan()).toBeNull();
  });

  it('Dado motivo conhecido, herdado (__proto__) ou inventado, Quando lê, Então só a lista fechada vira texto', () => {
    go('?assinatura=erro&motivo=cpf_divergente', '/pacientes');
    expect(signatureReturnPlan()).toBeNull();
    expect(consumeSignatureReturn(null)).toEqual({
      ok: false,
      message: SIGNATURE_RESULT_MESSAGES.cpf_divergente,
    });

    for (const motivo of ['__proto__', 'toString', 'inventado', '']) {
      go(`?assinatura=erro&motivo=${motivo}`, '/pacientes');
      expect(consumeSignatureReturn(null)).toEqual({
        ok: false,
        message: 'Não foi possível assinar o receituário.',
      });
    }
    go('?assinatura=erro', '/pacientes');
    expect(consumeSignatureReturn(null)?.message).toBe(
      'Não foi possível assinar o receituário.',
    );
  });
});
