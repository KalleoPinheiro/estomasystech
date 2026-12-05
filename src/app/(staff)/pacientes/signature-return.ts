/**
 * Resultado do retorno do VIDaaS (#958): o servidor manda só um código; o texto
 * vem desta lista fechada, nunca da URL.
 */
export const SIGNATURE_RESULT_MESSAGES: Readonly<Record<string, string>> = {
  nao_configurado: 'A assinatura digital não está configurada neste ambiente.',
  fluxo_invalido:
    'A assinatura expirou ou foi iniciada em outra sessão. Tente de novo.',
  negado: 'A assinatura foi cancelada no aplicativo do certificado.',
  nao_permitido:
    'Só a profissional que emitiu o receituário pode assiná-lo, com o CPF cadastrado em Configurações.',
  ja_assinado: 'Este receituário já estava assinado.',
  falha_provedor:
    'O provedor do certificado não respondeu. Tente de novo em instantes.',
  cpf_divergente:
    'O certificado usado é de outro CPF. Assine com o seu próprio certificado.',
  assinatura_invalida:
    'A assinatura devolvida não passou na conferência ICP-Brasil. Nada foi gravado.',
};

const SIGNATURE_FALLBACK_MESSAGE = 'Não foi possível assinar o receituário.';

export interface SignatureReturn {
  ok: boolean;
  message: string;
}

/** Plano que o retorno quer aberto (`null` quando não há retorno de assinatura). */
export function signatureReturnPlan(): string | null {
  const params = new URL(window.location.href).searchParams;
  return params.get('assinatura') ? params.get('plano') : null;
}

/**
 * Lê `?assinatura=` uma vez e limpa a URL (mantém a aba), só quando o retorno
 * é deste plano. `null` casa com o retorno sem plano (fluxo vencido), que cai
 * na lista de pacientes.
 */
export function consumeSignatureReturn(
  planId: string | null,
): SignatureReturn | null {
  const url = new URL(window.location.href);
  const result = url.searchParams.get('assinatura');
  if (!result || url.searchParams.get('plano') !== planId) return null;
  const reason = url.searchParams.get('motivo') ?? '';
  for (const key of ['assinatura', 'motivo', 'plano']) {
    url.searchParams.delete(key);
  }
  window.history.replaceState(null, '', url.pathname + url.search);
  if (result === 'ok') {
    return {
      ok: true,
      message: 'Receituário assinado com certificado ICP-Brasil',
    };
  }
  return {
    ok: false,
    // `Object.hasOwn`: `motivo=__proto__` não pode virar texto do aviso.
    message: Object.hasOwn(SIGNATURE_RESULT_MESSAGES, reason)
      ? SIGNATURE_RESULT_MESSAGES[reason]
      : SIGNATURE_FALLBACK_MESSAGE,
  };
}
