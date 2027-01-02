import type { Fluxo } from './tipos';

/**
 * Fluxos de evidência por nome (`npm run verify -- --fluxo <nome>`). Mapa estático porque `import()`
 * só aceita caminho literal (AGENTS.md § Imports dinâmicos). Fluxo novo: um arquivo nesta pasta e
 * uma linha aqui, no mesmo PR da entrega que ele prova.
 */
export const FLUXOS = {
  'agenda-dia-no-celular': () => import('./agenda-dia-no-celular'),
  'agenda-e-celular': () => import('./agenda-e-celular'),
  'busca-e-data-do-pagamento': () => import('./busca-e-data-do-pagamento'),
  'busca-de-paciente': () => import('./busca-de-paciente'),
  'cadastro-de-paciente': () => import('./cadastro-de-paciente'),
  'ajustes-de-quem-atende-sozinha': () =>
    import('./ajustes-de-quem-atende-sozinha'),
  'auditoria-por-id-da-conta': () => import('./auditoria-por-id-da-conta'),
  'concluir-pro-bono': () => import('./concluir-pro-bono'),
  'cortes-de-tela': () => import('./cortes-de-tela'),
  'dinheiro-do-atendimento': () => import('./dinheiro-do-atendimento'),
  'email-pela-plataforma': () => import('./email-pela-plataforma'),
  'evolucao-da-consulta': () => import('./evolucao-da-consulta'),
  'ficha-do-paciente': () => import('./ficha-do-paciente'),
  'hora-24h-configuracoes': () => import('./hora-24h-configuracoes'),
  'ligar-cadastro-profissional': () => import('./ligar-cadastro-profissional'),
  'menu-e-campos': () => import('./menu-e-campos'),
  'modo-atende-sozinha': () => import('./modo-atende-sozinha'),
  'nova-consulta': () => import('./nova-consulta'),
} as const satisfies Record<string, () => Promise<{ default: Fluxo }>>;

export type NomeDoFluxo = keyof typeof FLUXOS;

export function ehFluxo(nome: string): nome is NomeDoFluxo {
  return Object.hasOwn(FLUXOS, nome);
}
