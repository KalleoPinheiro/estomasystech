import type { NextRequest } from 'next/server';
import { getRepositories } from '@/infrastructure/container';
import { SIGNATURE_CALLBACK_PATH } from '@/infrastructure/signature/signature-config';
import { fail, handleRequest } from '@/lib/api-response';
import { assertClinicalResourceAccessible } from '@/lib/auth/clinical-resource-scope';
import { requireStaffSession } from '@/lib/auth/require-session';
import { sessionScope } from '@/lib/auth/tenant-scope';
import {
  beginPrescriptionSigning,
  SIGNATURE_FLOW_COOKIE,
  SIGNATURE_FLOW_TTL_SECONDS,
  SIGNING_UNAVAILABLE_MESSAGE,
  signingConfig,
} from '@/lib/server/prescription-signature';

type RouteContext = {
  params: Promise<{ id: string; prescriptionId: string }>;
};

/**
 * Início da assinatura ICP-Brasil do receituário (#958, ADR-119). Família
 * clínica (`/api/care-plans`): o Atendente já recebe 403 no proxy; aqui só a
 * prescritora passa. Devolve a URL do VIDaaS; o estado do fluxo (com o
 * verificador PKCE) vai num cookie cifrado, restrito ao caminho do retorno.
 */
export async function POST(request: NextRequest, context: RouteContext) {
  const guard = requireStaffSession(request);
  if (!guard.ok) return guard.response;

  const config = signingConfig();
  if (!config) return fail(SIGNING_UNAVAILABLE_MESSAGE, 503);

  let sealed: string | null = null;
  const response = await handleRequest(async () => {
    const { id, prescriptionId } = await context.params;
    // R4 no handler (#186): Profissional sem vínculo com o paciente do plano = 404.
    await assertClinicalResourceAccessible(
      guard.session,
      'carePlan',
      id,
      await getRepositories(sessionScope(guard.session)),
    );
    const started = await beginPrescriptionSigning(
      guard.session,
      id,
      prescriptionId,
      config,
    );
    sealed = started.sealedFlow;
    return { authorizeUrl: started.authorizeUrl };
  });
  if (sealed) {
    response.cookies.set(SIGNATURE_FLOW_COOKIE, sealed, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: SIGNATURE_CALLBACK_PATH,
      maxAge: SIGNATURE_FLOW_TTL_SECONDS,
    });
  }
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
