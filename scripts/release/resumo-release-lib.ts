/**
 * Regras puras do resumo de classe 3 que o Release deploy mostra antes do clique do dono (ADR-122).
 *
 * Por quê: os PRs de classe 3 só de produto (cifra, auth, escopo, auditoria, migração não aditiva) entram na main
 * sem o clique no PR. Produção só muda no Release deploy, que espera a aprovação do dono no Environment `producao`.
 * Este resumo põe na frente dele, nesse momento, cada commit de classe 3 da main desde a última tag, com os motivos
 * e os arquivos. Sem git, sem disco e sem rede: a casca está em `resumo-release.ts`.
 *
 * Falha fechada: commit que o classificador não conseguiu ler entra na lista, nunca some. Toda classe 3 entra na
 * lista, também a de controle: o resumo não sabe se houve clique no PR (o juiz é o da tag anterior e as regras podem
 * ter mudado depois dela), então só anota o que as regras dizem.
 */
import type { Motivo, ResultadoRisco } from './classificar-risco-lib';

export interface CommitClassificado {
  sha: string;
  /** Primeira linha da mensagem do commit (`feat(x): título (#123)`). */
  assunto: string;
  /** Saída `--json` do `check:risco` para `sha^1...sha`; `null` quando não foi lida. */
  risco: ResultadoRisco | null;
}

export type Situacao = 'revisar' | 'fora-da-classe-3';

export interface ItemResumo {
  sha: string;
  assunto: string;
  pr: number | null;
  situacao: Situacao;
  /** Classe 3 que, pelas regras do juiz, o portão manda para o clique no PR (controle). Só anotação. */
  regraDeControle: boolean;
  motivos: readonly Motivo[];
}

export interface Resumo {
  desde: string;
  ate: string;
  itens: ItemResumo[];
  /** Commits que o dono revisa nesta release: toda classe 3 e todo commit sem classificação. */
  revisar: number;
}

/** Acima disto o resumo avisa que a release está grande para uma leitura só (decisão do dono, página de 16 dez). */
export const LIMITE_ITENS_REVISAR = 5;

/** Número do PR no fim do assunto de um squash merge (`... (#1126)`); `null` se não houver. */
export function prDoAssunto(assunto: string): number | null {
  const m = /\(#(\d+)\)\s*$/.exec(assunto);
  return m ? Number(m[1]) : null;
}

/** Lê a saída `--json` do `check:risco` sem confiar nela: forma inesperada vira `null` (revisar). */
export function lerRisco(bruto: unknown): ResultadoRisco | null {
  if (typeof bruto !== 'object' || bruto === null) return null;
  const r = bruto as Record<string, unknown>;
  if (r.schema !== 'classificar-risco/v1') return null;
  if (r.classe !== 0 && r.classe !== 1 && r.classe !== 2 && r.classe !== 3) return null;
  if (typeof r.aprovacaoHumana !== 'boolean' || !Array.isArray(r.motivos)) return null;
  if (r.revisaoNaRelease !== undefined && typeof r.revisaoNaRelease !== 'boolean') return null;
  return r as unknown as ResultadoRisco;
}

export function situacao(risco: ResultadoRisco | null): Situacao {
  return risco !== null && risco.classe !== 3 ? 'fora-da-classe-3' : 'revisar';
}

/** Classe 3 que não é só de produto pelas regras do juiz. */
export const regraDeControle = (risco: ResultadoRisco | null): boolean =>
  risco !== null && risco.classe === 3 && risco.revisaoNaRelease !== true;

export function montarResumo(desde: string, ate: string, commits: readonly CommitClassificado[]): Resumo {
  const itens = commits.map<ItemResumo>((c) => ({
    sha: c.sha,
    assunto: c.assunto,
    pr: prDoAssunto(c.assunto),
    situacao: situacao(c.risco),
    regraDeControle: regraDeControle(c.risco),
    motivos: c.risco?.motivos ?? [],
  }));
  return { desde, ate, itens, revisar: itens.filter((i) => i.situacao === 'revisar').length };
}

/** Uma linha de Markdown sem quebra nem caractere que vire marcação de tabela ou link. */
const limpar = (texto: string): string => texto.replace(/[\r\n|<>[\]`]/g, ' ').trim();

/** Até este número de arquivos por regra o resumo os nomeia; o resto vira `mais N`. */
export const ARQUIVOS_POR_REGRA = 2;

/** `regra em a, b e mais N`, uma entrada por regra, na ordem em que a regra aparece. */
export function agruparMotivos(motivos: readonly Motivo[]): string[] {
  const porRegra = new Map<string, string[]>();
  for (const m of motivos) {
    const arquivos = porRegra.get(m.regra) ?? [];
    const arquivo = limpar(m.arquivo ?? '(diff)');
    if (!arquivos.includes(arquivo)) arquivos.push(arquivo);
    porRegra.set(m.regra, arquivos);
  }
  return [...porRegra].map(([regra, arquivos]) => {
    const nomeados = arquivos.slice(0, ARQUIVOS_POR_REGRA).map((a) => `\`${a}\``).join(', ');
    const resto = arquivos.length - ARQUIVOS_POR_REGRA;
    return `${limpar(regra)} em ${nomeados}${resto > 0 ? ` e mais ${resto}` : ''}`;
  });
}

/**
 * O commit é a referência: o link aponta para o diff real. O `#N` vem do assunto do squash, que quem faz o merge
 * escolhe, então aparece só como o PR citado no título, depois do commit.
 */
function linhaItem(i: ItemResumo, repo: string): string {
  const commit = `[\`${i.sha.slice(0, 8)}\`](https://github.com/${repo}/commit/${i.sha})`;
  const ref = i.pr === null ? commit : `${commit} (título cita [#${i.pr}](https://github.com/${repo}/pull/${i.pr}))`;
  if (i.motivos.length === 0) return `- ${ref} ${limpar(i.assunto)}: **não classificado**, leia o diff do commit`;
  const nota = i.regraDeControle ? ' _(regra de controle: o portão pede clique no PR)_' : '';
  return `- ${ref} ${limpar(i.assunto)}: ${agruparMotivos(i.motivos).join('; ')}${nota}`;
}

export function formatarResumo(r: Resumo, repo: string): string {
  const revisar = r.itens.filter((i) => i.situacao === 'revisar');
  const linhas = [`### Classe 3 desde ${limpar(r.desde)} (ADR-122)`, ''];
  if (revisar.length === 0) {
    linhas.push('Nada de classe 3 para você revisar nesta release.');
  } else {
    linhas.push(`**${revisar.length} para você revisar antes de aprovar o Environment \`producao\`:**`, '');
    linhas.push(...revisar.map((i) => linhaItem(i, repo)));
    if (revisar.length > LIMITE_ITENS_REVISAR) {
      linhas.push('', `Release grande: ${revisar.length} itens passam do limite de ${LIMITE_ITENS_REVISAR}. Considere publicar em partes.`);
    }
  }
  linhas.push('', `${r.itens.length} commits na main de ${limpar(r.desde)} até \`${r.ate.slice(0, 8)}\`.`);
  return linhas.join('\n');
}
