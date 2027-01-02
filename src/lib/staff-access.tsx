'use client';

import { usePathname } from 'next/navigation';
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { UserRole } from '@/domain/auth/user-role';
import { apiFetch } from '@/lib/client';
import type { SidebarIdentityDto } from '@/lib/dto';
import { canRoleAccess, isOpenToAllStaff } from '@/lib/staff-pages';
import { useApiQuery } from '@/lib/use-api-query';

export {
  canRoleAccess,
  isOpenToAllStaff,
  STAFF_PAGES,
  type StaffPage,
  staffPageFor,
} from '@/lib/staff-pages';

interface StaffIdentityState {
  identity: SidebarIdentityDto | null;
  role: UserRole | null;
  /** Identidade ainda não chegou — telas restritas esperam em vez de piscar 403. */
  loading: boolean;
}

const StaffIdentityContext = createContext<StaffIdentityState | null>(null);

const IDENTITY_API = '/api/auth/identity';

/**
 * O layout não é refeito ao trocar de tela, então a foto ou o pedido que chega
 * com o sistema aberto não subia ao menu curto (DEV-273). Relê a identidade ao
 * trocar de tela e ao voltar para a aba: sem consulta periódica e sem chamada na
 * carga (ADR-069). Falha mantém o que já está na tela.
 */
function SoloPendingRefresh({
  onRead,
}: {
  onRead: (identity: SidebarIdentityDto) => void;
}) {
  const pathname = usePathname();
  const readFor = useRef(pathname);
  const lastRead = useRef(0);
  const latest = useRef(onRead);
  useEffect(() => {
    latest.current = onRead;
  }, [onRead]);

  useEffect(() => {
    let cancelled = false;
    const read = () => {
      // Quem recebe é a função do momento do pedido: se o servidor refizer o
      // layout no meio, a resposta atrasada não passa por cima do dado novo.
      const deliver = latest.current;
      lastRead.current += 1;
      const id = lastRead.current;
      apiFetch<SidebarIdentityDto>(IDENTITY_API).then(
        (identity) => {
          if (!cancelled && id === lastRead.current) deliver(identity);
        },
        () => undefined,
      );
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') read();
    };
    if (readFor.current !== pathname) {
      readFor.current = pathname;
      read();
    }
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [pathname]);

  return null;
}

/**
 * Identidade da sessão para todo o layout da equipe. Com `initialIdentity`
 * (lida no servidor pelo layout, ADR-069) não há chamada de API na carga: o
 * papel já está no HTML e nada pisca nem salta depois da hidratação. Sem ela
 * (telas montadas isoladas, falha do servidor), busca `/api/auth/identity`.
 */
export function StaffIdentityProvider({
  children,
  initialIdentity,
}: {
  children: ReactNode;
  initialIdentity?: SidebarIdentityDto;
}) {
  const { data, error } = useApiQuery<SidebarIdentityDto>(
    initialIdentity ? null : IDENTITY_API,
  );
  // A releitura vale só sobre a identidade de que partiu: quando o servidor
  // refaz o layout (ação gravada), o dado dele volta a mandar.
  const [reread, setReread] = useState<{
    base: SidebarIdentityDto;
    identity: SidebarIdentityDto;
  } | null>(null);
  const seed = initialIdentity ?? data;
  const identity = reread && reread.base === seed ? reread.identity : seed;
  const value: StaffIdentityState = {
    identity,
    role: (identity?.account?.role as UserRole | undefined) ?? null,
    loading: !identity && !error,
  };
  return (
    <StaffIdentityContext.Provider value={value}>
      {seed?.solo && (
        <SoloPendingRefresh
          onRead={(fresh) => setReread({ base: seed, identity: fresh })}
        />
      )}
      {children}
    </StaffIdentityContext.Provider>
  );
}

export function useStaffIdentity(): StaffIdentityState | null {
  return useContext(StaffIdentityContext);
}

/**
 * `can(api)`: a sessão pode usar a rota? Sem provider (tela montada isolada,
 * em teste) ou sem papel conhecido depois de carregar (identidade falhou,
 * conta de sistema), não restringe — a API continua sendo a barreira real.
 * Enquanto a identidade carrega, só libera o que todo papel de equipe usa
 * (evita mostrar e depois esconder).
 */
export function useStaffAccess(): (api: string) => boolean {
  const state = useStaffIdentity();
  return (api: string) => {
    if (state === null) return true;
    if (state.loading) return isOpenToAllStaff(api);
    return state.role === null ? true : canRoleAccess(api, state.role);
  };
}
