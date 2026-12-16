import type { Page } from 'playwright';
import type { SeedData } from '../../../e2e/support/seed-data';

/** O que um passo do fluxo recebe: a página já logada como Admin de Empresa e os dados semeados. */
export interface ContextoDoFluxo {
  page: Page;
  /** IDs do que o `global-setup` do E2E semeou (profissional, procedimentos, paciente vinculado). */
  seed: SeedData;
  /** Largura desta passada (360 ou 1280), para o fluxo abrir um menu só no celular, por exemplo. */
  largura: number;
  /** Grava um print agora, com um nome curto que diz o momento ("lista", "formulario-salvo"). */
  print: (momento: string) => Promise<void>;
}

/**
 * Um fluxo de evidência: o caminho que a pessoa faz na tela para ver a entrega funcionando.
 * Ele roda duas vezes (360 e 1280 px), com vídeo, contra o build de produção com banco em memória.
 * Use só dados sintéticos: o banco nasce vazio e o setup do E2E semeia o resto.
 */
export interface Fluxo {
  titulo: string;
  /** Mensagens de console que o fluxo provoca de propósito (ex.: um estado de erro testado). */
  consoleEsperado?: RegExp[];
  passos: (contexto: ContextoDoFluxo) => Promise<void>;
}
