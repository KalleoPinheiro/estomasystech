import { PrefetchedQueries } from '@/lib/prefetched-queries';
import { loadBlock } from '@/lib/server/data/load-block';
import { listAccessRequests } from '@/lib/server/data/platform';
import { requirePlatformPage } from '@/lib/server/session';
import { AccessRequests } from './access-requests';

/**
 * Pedidos de acesso no servidor (DEV-274, ADR-074): a lista chega no HTML; a
 * ilha só vai à API depois de decidir um pedido ou se a leitura falhar.
 */
export default async function AccessRequestsPage() {
  const session = await requirePlatformPage();
  const requests = await loadBlock(() => listAccessRequests(session));
  return (
    <PrefetchedQueries
      entries={
        requests.data ? { '/api/platform/access-requests': requests.data } : {}
      }
    >
      <AccessRequests />
    </PrefetchedQueries>
  );
}
