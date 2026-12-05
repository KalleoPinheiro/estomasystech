import { type NextRequest, NextResponse } from 'next/server';
import { getRepositories } from '@/infrastructure/container';
import { SIGNATURE_CALLBACK_PATH } from '@/infrastructure/signature/signature-config';
import { assertClinicalResourceAccessible } from '@/lib/auth/clinical-resource-scope';
import { publicBaseUrl } from '@/lib/auth/google-calendar-oauth';
import { requireStaffSession } from '@/lib/auth/require-session';
import { sessionScope } from '@/lib/auth/tenant-scope';
import { logError } from '@/lib/log-error';
import {
  completePrescriptionSigning,
  openSignatureFlow,
  SIGNATURE_FLOW_COOKIE,
  type SignatureFailureReason,
  type SignatureFlowState,
  signingConfig,
} from '@/lib/server/prescription-signature';

/**
 * Retorno do VIDaaS (#958, ADR-119). Volta sempre para a ficha do paciente,
 * na aba do plano, com `assinatura=ok` ou `assinatura=erro&motivo=<código>`
 * (a tela traduz por lista fechada). O cookie do fluxo é apagado em todo caso:
 * um `code` só vale uma vez. Nunca mexe na sessão.
 */
type Outcome = { ok: true } | { ok: false; reason: SignatureFailureReason };

function redirectFor(
  request: NextRequest,
  result: Outcome,
  flow: SignatureFlowState | null = null,
): NextResponse {
  const path = flow
    ? `/pacientes/${encodeURIComponent(flow.patientId)}`
    : '/pacientes';
  const url = new URL(path, publicBaseUrl(request.url));
  if (flow) {
    url.searchParams.set('aba', 'planoCuidados');
    url.searchParams.set('plano', flow.carePlanId);
  }
  if (result.ok) {
    url.searchParams.set('assinatura', 'ok');
  } else {
    url.searchParams.set('assinatura', 'erro');
    url.searchParams.set('motivo', result.reason);
  }
  const response = NextResponse.redirect(url);
  response.cookies.set(SIGNATURE_FLOW_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: SIGNATURE_CALLBACK_PATH,
    maxAge: 0,
  });
  response.headers.set('Cache-Control', 'no-store');
  return response;
}

export async function GET(request: NextRequest) {
  const guard = requireStaffSession(request);
  if (!guard.ok) return guard.response;

  const config = signingConfig();
  if (!config)
    return redirectFor(request, { ok: false, reason: 'nao_configurado' });

  const flow = openSignatureFlow(
    request.cookies.get(SIGNATURE_FLOW_COOKIE)?.value,
  );
  if (!flow)
    return redirectFor(request, { ok: false, reason: 'fluxo_invalido' });

  try {
    // R4 no handler (#186): o plano do fluxo precisa seguir ao alcance de quem volta.
    await assertClinicalResourceAccessible(
      guard.session,
      'carePlan',
      flow.carePlanId,
      await getRepositories(sessionScope(guard.session)),
    );
  } catch {
    return redirectFor(request, { ok: false, reason: 'nao_permitido' }, flow);
  }

  const params = request.nextUrl.searchParams;
  try {
    const result = await completePrescriptionSigning(
      guard.session,
      flow,
      {
        code: params.get('code'),
        state: params.get('state'),
        error: params.get('error'),
      },
      config,
    );
    return redirectFor(request, result, flow);
  } catch (error) {
    logError('Assinatura ICP-Brasil: falha ao gravar a assinatura', error);
    return redirectFor(request, { ok: false, reason: 'falha_provedor' }, flow);
  }
}
