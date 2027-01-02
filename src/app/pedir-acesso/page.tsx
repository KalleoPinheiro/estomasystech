import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AccessRequestPrivacy } from '@/components/access-request-privacy';
import { AuthCard } from '@/components/auth-card';
import { BRAZILIAN_STATES } from '@/domain/access-request/access-request';
import {
  isIntakeQueueFull,
  openIntake,
} from '@/lib/server/access-request-intake';
import { AccessRequestForm } from './access-request-form';

export const metadata: Metadata = { title: 'Pedir acesso · EstomaSysTech' };

/** Pedido de acesso da autônoma (DEV-274). Fechada por padrão: responde 404. */
export default async function RequestAccessPage() {
  const intake = openIntake();
  if (!intake) notFound();
  const full = await isIntakeQueueFull();
  return (
    <AuthCard>
      <h1 className="sv-display font-bold text-xl">Peça um acesso de teste</h1>
      <p className="mt-1 mb-6 text-ink-3 text-sm">
        Para enfermeiras que atendem por conta própria. Cada pedido passa pela
        nossa conferência antes de a conta ser criada.
      </p>
      {full ? (
        <p className="text-sm" role="status">
          A lista de pedidos está cheia no momento. Tente de novo em alguns
          dias.
        </p>
      ) : (
        <AccessRequestForm states={BRAZILIAN_STATES} />
      )}
      <AccessRequestPrivacy contact={intake.contact} />
      <p className="mt-6 text-center text-sm">
        <Link href="/login" className="text-accent-ink hover:underline">
          Já tenho conta
        </Link>
      </p>
    </AuthCard>
  );
}
