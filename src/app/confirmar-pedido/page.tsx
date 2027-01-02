import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { INVALID_LINK_MESSAGE } from '@/application/platform/request-access';
import { AccessRequestPrivacy } from '@/components/access-request-privacy';
import { AuthCard } from '@/components/auth-card';
import { ErrorAlert } from '@/components/feedback';
import {
  openIntake,
  previewAccessRequest,
} from '@/lib/server/access-request-intake';
import { ConfirmRequestForm } from './confirm-request-form';

export const metadata: Metadata = {
  title: 'Confirmar pedido · EstomaSysTech',
  // O endereço leva o segredo do link: nunca sai no cabeçalho Referer.
  referrer: 'no-referrer',
  robots: { index: false },
};

/** Abrir o link não confirma nada: antivírus de e-mail abre links sozinho. */
export default async function ConfirmRequestPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const intake = openIntake();
  if (!intake) notFound();
  const raw = (await searchParams).token;
  const token = (Array.isArray(raw) ? raw[0] : raw) ?? '';
  const preview = await previewAccessRequest(token);

  return (
    <AuthCard>
      <h1 className="sv-display font-bold text-xl">Confirme o seu pedido</h1>
      {preview ? (
        <>
          <p className="mt-1 mb-6 break-words text-ink-3 text-sm">
            Pedido de {preview.fullName}, {preview.registry}. Complete os dados
            para enviarmos à conferência.
          </p>
          <ConfirmRequestForm token={token} />
          <AccessRequestPrivacy contact={intake.contact} />
        </>
      ) : (
        <div className="mt-4">
          <ErrorAlert message={INVALID_LINK_MESSAGE} />
          <p className="text-center text-sm">
            <Link
              href="/pedir-acesso"
              className="text-accent-ink hover:underline"
            >
              Fazer um novo pedido
            </Link>
          </p>
        </div>
      )}
    </AuthCard>
  );
}
