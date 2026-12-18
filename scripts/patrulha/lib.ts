/**
 * Regras puras da patrulha noturna (ADR-123). Lê os relatórios da rodada (Playwright, Vitest, `npm audit`,
 * runs recentes dos workflows da `main` e o resultado de cada job), transforma em achados com reprodução e
 * planeja as issues: uma por achado, identificada por uma chave estável no corpo. Achado que volta atualiza
 * a issue em silêncio (editar não notifica); achado novo cria issue (notifica). Nada aqui fala com a rede.
 */
import { createHash } from 'node:crypto';

export const ROTULO = 'patrulha';
const MARCA = /<!-- patrulha:chave=([a-f0-9]{12}) -->/;
const LIMITE_ERRO = 1500;

export type Classe = 'quebrado' | 'instavel' | 'sem-repeticao';

export type Achado = {
  chave: string;
  titulo: string;
  oQue: string;
  reproducao: string[];
  erro?: string;
  classe?: Classe;
  rotulos: string[];
};

export type Repeticao = { total: number; passaram: number };

export type RunWorkflow = { conclusion: string | null; created_at: string; html_url: string };

export type IssueAberta = { number: number; title: string; body: string | null; labels?: ({ name?: string } | string)[] };

export type Rodada = { data: string; runUrl: string };

export type Acao =
  | { acao: 'criar'; chave: string; titulo: string; corpo: string; rotulos: string[] }
  | { acao: 'atualizar'; chave: string; numero: number; titulo: string; corpo: string; rotulos?: string[] };

export function chave(texto: string): string {
  return createHash('sha256').update(texto).digest('hex').slice(0, 12);
}

export function limparErro(texto: string): string {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: tira os códigos de cor ANSI do terminal.
  const semCor = texto.replace(/\u001b\[[0-9;]*m/g, '').trim();
  return semCor.length > LIMITE_ERRO ? `${semCor.slice(0, LIMITE_ERRO)}\n[…cortado]` : semCor;
}

export function classificar(r: Repeticao | undefined): Classe {
  if (!r || r.total === 0) return 'sem-repeticao';
  return r.passaram === 0 ? 'quebrado' : 'instavel';
}

/** Rótulos que a patrulha troca quando a classe muda; os outros da issue ficam como estão. */
const ROTULOS_DE_CLASSE = new Set(['bug', 'flaky', 'needs-triage']);

function rotulosDaClasse(c: Classe): string[] {
  if (c === 'quebrado') return [ROTULO, 'bug'];
  if (c === 'instavel') return [ROTULO, 'flaky'];
  return [ROTULO, 'needs-triage'];
}

const DESCRICAO_CLASSE: Record<Classe, (r?: Repeticao) => string> = {
  quebrado: (r) => `Quebrado: falhou nas ${r?.total} repetições.`,
  instavel: (r) =>
    r
      ? `Instável: passou em ${r.passaram} de ${r.total} repetições.`
      : 'Instável: passou no retry da configuração; a repetição não rodou para contar.',
  'sem-repeticao': () => 'Não repetido: a repetição não rodou, então não sei se é instável ou quebrado.',
};

// ---------- Playwright ----------

type PwResultado = { status: string; error?: { message?: string } };
type PwTeste = { status: string; projectName?: string; results: PwResultado[] };
type PwSpec = { title: string; file: string; line: number; tests: PwTeste[] };
type PwSuite = { title: string; file?: string; specs?: PwSpec[]; suites?: PwSuite[] };
export type PwRelatorio = { config?: { rootDir?: string }; suites?: PwSuite[]; errors?: { message?: string }[] };

/** `local` (`arquivo:linha`) é para rodar de novo; a chave usa arquivo + título, que não mudam quando o arquivo é editado acima. */
export type FalhaE2E = { local: string; arquivo: string; titulo: string; erro: string; soNoRetry: boolean };

function* specsDe(suites: PwSuite[] | undefined, trilha: string[]): Generator<[PwSpec, string[]]> {
  for (const s of suites ?? []) {
    const t = s.file === s.title ? trilha : [...trilha, s.title];
    for (const spec of s.specs ?? []) yield [spec, t];
    yield* specsDe(s.suites, t);
  }
}

/** Falhas e instabilidades escondidas pelo `retries`: status `unexpected` ou `flaky` do relatório JSON. */
export function falhasPlaywright(r: PwRelatorio, pastaDosTestes: string): FalhaE2E[] {
  const falhas: FalhaE2E[] = [];
  for (const [spec, trilha] of specsDe(r.suites, [])) {
    for (const t of spec.tests) {
      if (t.status !== 'unexpected' && t.status !== 'flaky') continue;
      const erro = t.results.map((x) => x.error?.message).find(Boolean) ?? '';
      falhas.push({
        local: `${pastaDosTestes}/${spec.file}:${spec.line}`,
        arquivo: `${pastaDosTestes}/${spec.file}`,
        titulo: [...trilha, spec.title].join(' › '),
        erro: limparErro(erro),
        soNoRetry: t.status === 'flaky',
      });
    }
  }
  return falhas;
}

/** Erros fora de um teste (global-setup, servidor que não subiu): sem eles a rodada não diz nada. */
export function errosGlobaisPlaywright(r: PwRelatorio): string[] {
  return (r.errors ?? []).map((e) => limparErro(e.message ?? '')).filter(Boolean);
}

const NOME_CLASSE: Record<Classe, string> = { quebrado: 'quebrado', instavel: 'instável', 'sem-repeticao': 'com falha' };

/** Identidade do teste na contagem: arquivo + título, porque dois testes (um laço de viewports) dividem a linha. */
export function idDoTeste(f: Pick<FalhaE2E, 'arquivo' | 'titulo'>): string {
  return `${f.arquivo} › ${f.titulo}`;
}

/**
 * Soma as repetições (um relatório por rodada, cada uma num servidor novo) por teste: cada resultado é uma
 * tentativa. Chave em `idDoTeste`.
 */
export function contarRepeticoes(relatorios: readonly PwRelatorio[], pastaDosTestes: string): Map<string, Repeticao> {
  const contagem = new Map<string, Repeticao>();
  for (const r of relatorios) {
    for (const [spec, trilha] of specsDe(r.suites, [])) {
      const id = idDoTeste({ arquivo: `${pastaDosTestes}/${spec.file}`, titulo: [...trilha, spec.title].join(' › ') });
      const c = contagem.get(id) ?? { total: 0, passaram: 0 };
      for (const t of spec.tests) {
        for (const x of t.results) {
          c.total++;
          if (x.status === 'passed') c.passaram++;
        }
      }
      contagem.set(id, c);
    }
  }
  return contagem;
}

/** Aspas simples do shell: nada dentro delas é expandido. */
export function aspasShell(texto: string): string {
  return `'${texto.replaceAll("'", `'\\''`)}'`;
}

function escaparRegex(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function achadoE2E(f: FalhaE2E, comando: string[], rep: Repeticao | undefined): Achado {
  const classe = f.soNoRetry && !rep ? 'instavel' : classificar(rep);
  const estado = f.soNoRetry
    ? 'Falhou e passou no retry da configuração (o relatório marca como flaky).'
    : 'Falhou na rodada da noite.';
  const preparo = comando.slice(0, -1);
  const roda = comando[comando.length - 1];
  return {
    chave: chave(`e2e:${roda}:${f.arquivo}:${f.titulo}`),
    titulo: `Patrulha: E2E ${NOME_CLASSE[classe]} em ${f.local}`,
    oQue: `${estado} ${DESCRICAO_CLASSE[classe](rep)}\n\nTeste: ${f.titulo}`,
    // Cada repetição num servidor novo: com `--repeat-each` as tentativas dividem o banco e colidem nos dados.
    reproducao: [...preparo, `for i in 1 2 3 4 5; do ${roda} ${f.local} --retries=0; done`],
    erro: f.erro,
    classe,
    rotulos: rotulosDaClasse(classe),
  };
}

// ---------- Vitest (integração) ----------

type VtAssercao = { fullName: string; status: string; failureMessages?: string[] };
type VtArquivo = { name: string; status: string; message?: string; assertionResults: VtAssercao[] };
export type VtRelatorio = { success?: boolean; numTotalTests?: number; testResults?: VtArquivo[] };

export function achadosVitest(r: VtRelatorio, raiz: string, config: string): Achado[] {
  const achados: Achado[] = [];
  for (const arq of r.testResults ?? []) {
    const arquivo = arq.name.startsWith(`${raiz}/`) ? arq.name.slice(raiz.length + 1) : arq.name;
    const falhas = arq.assertionResults.filter((a) => a.status === 'failed');
    const repro = `npx vitest run -c ${config} ${arquivo}`;
    if (falhas.length === 0 && arq.status === 'failed') {
      achados.push({
        chave: chave(`integracao:${arquivo}`),
        titulo: `Patrulha: integração não carregou ${arquivo}`,
        oQue: 'O arquivo de teste falhou antes de rodar os casos.',
        reproducao: [repro],
        erro: limparErro(arq.message ?? ''),
        rotulos: [ROTULO, 'bug'],
      });
    }
    for (const a of falhas) {
      achados.push({
        chave: chave(`integracao:${arquivo}:${a.fullName}`),
        titulo: `Patrulha: integração falhou em ${arquivo}`,
        oQue: `Teste: ${a.fullName}`,
        reproducao: [`${repro} -t ${aspasShell(escaparRegex(a.fullName))}`],
        erro: limparErro((a.failureMessages ?? []).join('\n')),
        rotulos: [ROTULO, 'bug'],
      });
    }
  }
  // Setup global que falha (banco, migração) deixa um relatório válido sem nenhum caso: isso não é noite limpa.
  // `numTotalTests` conta skip e todo, então conto só os casos que de fato rodaram.
  const rodaram = (r.testResults ?? [])
    .flatMap((arq) => arq.assertionResults)
    .filter((a) => a.status === 'passed' || a.status === 'failed').length;
  const semTestes = rodaram === 0;
  if (achados.length === 0 && (r.success === false || semTestes)) {
    achados.push({
      chave: chave('integracao:nao-rodou'),
      titulo: 'Patrulha: a integração não rodou os testes',
      oQue: semTestes
        ? 'O Vitest da integração terminou sem rodar nenhum caso (setup global, banco ou migração).'
        : 'O Vitest da integração falhou fora de um caso de teste (setup global, erro não tratado).',
      reproducao: [`npx vitest run -c ${config}`],
      rotulos: [ROTULO, 'testes-CI'],
    });
  }
  return achados;
}

// ---------- npm audit ----------

type AuditVuln = { severity: string; range?: string; fixAvailable?: unknown };
export type AuditRelatorio = {
  vulnerabilities?: Record<string, AuditVuln>;
  error?: unknown;
  message?: string;
};

const GRAVES = new Set(['high', 'critical']);

/** Sem `vulnerabilities` o audit não rodou (o npm escreve `error` e sai 1 com o registro fora do ar). */
export function achadosAudit(r: AuditRelatorio): Achado[] {
  if (r.error !== undefined || r.vulnerabilities === undefined) {
    return [
      {
        chave: chave('audit:nao-rodou'),
        titulo: 'Patrulha: o npm audit não rodou',
        oQue: 'O `npm audit --omit=dev --json` não devolveu a lista de vulnerabilidades: a auditoria desta noite não aconteceu.',
        reproducao: ['npm audit --omit=dev --json'],
        erro: limparErro(r.message ?? JSON.stringify(r.error ?? r)),
        rotulos: [ROTULO, 'testes-CI'],
      },
    ];
  }
  return Object.entries(r.vulnerabilities)
    .filter(([, v]) => GRAVES.has(v.severity))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([nome, v]) => ({
      chave: chave(`audit:${nome}`),
      titulo: `Patrulha: vulnerabilidade ${v.severity} em ${nome} (produção)`,
      oQue: `O \`npm audit --omit=dev\` aponta ${nome}${v.range ? ` (${v.range})` : ''} com severidade ${v.severity}. Correção disponível: ${v.fixAvailable ? 'sim' : 'não'}.`,
      reproducao: ['npm ci', `npm audit --omit=dev --audit-level=high`],
      rotulos: [ROTULO, 'dependencies'],
    }));
}

// ---------- Estado dos workflows na main ----------

/** `runs` do mais novo para o mais antigo. Achado só se o último terminado falhou; conta há quantos seguidos. */
/** `https://github.com/dono/nome/actions/runs/123` vira `gh run view 123 -R dono/nome --log-failed`; sem isso, o link. */
function verLogDoRun(url: string): string {
  const m = url.match(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/actions\/runs\/(\d+)/);
  return m ? `gh run view ${m[2]} -R ${m[1]} --log-failed` : `# abra ${url} e leia o log do job que falhou`;
}

export function achadoWorkflow(nome: string, runs: RunWorkflow[]): Achado | null {
  const terminados = runs.filter((r) => r.conclusion !== null && r.conclusion !== 'skipped');
  if (terminados[0]?.conclusion !== 'failure') return null;
  let seguidas = 0;
  while (terminados[seguidas]?.conclusion === 'failure') seguidas++;
  const desde = terminados[seguidas - 1].created_at.slice(0, 10);
  const todas = seguidas === terminados.length ? ' (todas as que olhei)' : '';
  return {
    chave: chave(`workflow:${nome}`),
    titulo: `Patrulha: workflow ${nome} falhando na main`,
    oQue: `As últimas ${seguidas} execuções na main falharam${todas}, desde ${desde}. A última: ${terminados[0].html_url}`,
    reproducao: [`gh run list --workflow "${nome}" --branch main --limit 10`, verLogDoRun(terminados[0].html_url)],
    rotulos: [ROTULO, 'testes-CI'],
  };
}

// ---------- Jobs da própria patrulha ----------

export type ResultadosJobs = Record<string, { result: string }>;

/**
 * Job que quebrou ou deixou de entregar relatório: sem isto a noite parece limpa. `exigidos` diz, por job, os
 * arquivos que ele tem de deixar (um por shard); job fora da lista que falhou vira achado direto. Job pulado não:
 * quem o pulou (o build, por exemplo) já aparece.
 */
export function achadosJobs(
  jobs: ResultadosJobs,
  arquivos: readonly string[],
  exigidos: Readonly<Record<string, readonly string[]>>,
  runUrl: string,
): Achado[] {
  const presentes = new Set(arquivos);
  const achados: Achado[] = [];
  for (const [nome, j] of Object.entries(jobs).sort(([a], [b]) => a.localeCompare(b))) {
    if (j.result === 'skipped') continue;
    const lista = exigidos[nome];
    if (!lista) {
      if (j.result !== 'success') achados.push(achadoDeJob(nome, `terminou em ${j.result} sem relatório`, j.result, runUrl));
      continue;
    }
    for (const arq of lista.filter((x) => !presentes.has(x))) {
      achados.push(achadoDeJob(nome, `não deixou ${arq}`, j.result, runUrl));
    }
  }
  return achados;
}

function achadoDeJob(nome: string, oQueHouve: string, resultado: string, runUrl: string): Achado {
  return {
    chave: chave(`job:${nome}:${oQueHouve.replace(/ em \w+ /, ' ')}`),
    titulo: `Patrulha: o job ${nome} ${oQueHouve}`,
    oQue: `O job ${nome} da patrulha ${oQueHouve} (resultado: ${resultado}). O que ele devia testar ficou sem relato; o log do run diz por quê.`,
    reproducao: [verLogDoRun(runUrl)],
    rotulos: [ROTULO, 'testes-CI'],
  };
}

// ---------- Issues ----------

const LINHA_VISTO = /^- Vista em (\d+) rodadas?; primeira em (\d{4}-\d{2}-\d{2}), última em (\d{4}-\d{2}-\d{2})\.$/m;

export function chaveDaIssue(corpo: string | null): string | null {
  return corpo?.match(MARCA)?.[1] ?? null;
}

export function formatarCorpo(a: Achado, rodada: Rodada, vezes: number, primeira: string): string {
  const linhas = [
    `<!-- patrulha:chave=${a.chave} -->`,
    'Aberta pela patrulha noturna (ADR-123). Ela não corrige nem faz merge; esta issue é o relato.',
    '',
    '## O que aconteceu',
    '',
    a.oQue,
    '',
    '## Como reproduzir',
    '',
    '```bash',
    ...a.reproducao,
    '```',
  ];
  if (a.erro) linhas.push('', '## Erro', '', '```text', a.erro.replaceAll('```', "'''"), '```');
  linhas.push(
    '',
    '## Rodadas',
    '',
    `- Vista em ${vezes} ${vezes === 1 ? 'rodada' : 'rodadas'}; primeira em ${primeira}, última em ${rodada.data}.`,
    `- Run da última: ${rodada.runUrl}`,
  );
  return linhas.join('\n');
}

/**
 * Uma ação por achado, nunca duas issues para a mesma chave. Achado já aberto vira `atualizar` (conta a rodada uma
 * vez por data); novo vira `criar`. Issue aberta cujo achado sumiu fica como está: fechar é decisão de quem corrige.
 */
export function planejar(achados: Achado[], abertas: IssueAberta[], rodada: Rodada): Acao[] {
  const porChave = new Map<string, IssueAberta>();
  for (const i of abertas) {
    const k = chaveDaIssue(i.body);
    if (k && !porChave.has(k)) porChave.set(k, i);
  }
  const vistos = new Set<string>();
  const acoes: Acao[] = [];
  for (const a of achados) {
    if (vistos.has(a.chave)) continue;
    vistos.add(a.chave);
    const existente = porChave.get(a.chave);
    if (!existente) {
      acoes.push({ acao: 'criar', chave: a.chave, titulo: a.titulo, corpo: formatarCorpo(a, rodada, 1, rodada.data), rotulos: a.rotulos });
      continue;
    }
    const m = existente.body?.match(LINHA_VISTO);
    const antes = m ? Number(m[1]) : 1;
    const primeira = m ? m[2] : rodada.data;
    const vezes = m && m[3] === rodada.data ? antes : antes + 1;
    acoes.push({
      acao: 'atualizar',
      chave: a.chave,
      numero: existente.number,
      titulo: a.titulo,
      corpo: formatarCorpo(a, rodada, vezes, primeira),
      ...rotulosNovos(existente, a.rotulos),
    });
  }
  return acoes;
}

/** Troca só os rótulos de classe (um instável que passa a quebrado sai de `flaky` e ganha `bug`); sem mudança, nada. */
function rotulosNovos(issue: IssueAberta, daClasse: string[]): { rotulos?: string[] } {
  if (!issue.labels) return {};
  const atuais = issue.labels.map((l) => (typeof l === 'string' ? l : (l.name ?? ''))).filter(Boolean);
  const novos = [...new Set([...atuais.filter((l) => !ROTULOS_DE_CLASSE.has(l)), ...daClasse])];
  const iguais = novos.length === atuais.length && novos.every((l) => atuais.includes(l));
  return iguais ? {} : { rotulos: novos };
}

export function formatarResumo(achados: Achado[], acoes: Acao[], aplicar: boolean): string {
  if (achados.length === 0) return '## Patrulha noturna\n\nNoite limpa: nenhum achado.\n';
  const modo = aplicar ? '' : ' (ensaio: nenhuma issue foi criada nem editada)';
  const porChave = new Map(acoes.map((x) => [x.chave, x]));
  const linhas = achados.map((a) => {
    const x = porChave.get(a.chave);
    const onde = x?.acao === 'atualizar' ? `atualiza #${x.numero}` : 'issue nova';
    return `| ${a.titulo.replace('Patrulha: ', '').replaceAll('|', '\\|')} | ${a.classe ? NOME_CLASSE[a.classe] : '—'} | ${onde} |`;
  });
  return [`## Patrulha noturna${modo}`, '', `${achados.length} achado(s).`, '', '| Achado | Classe | Issue |', '| --- | --- | --- |', ...linhas, ''].join('\n');
}

/**
 * O que aconteceu com a issue de cada achado nesta rodada. No ensaio é o plano (`numero` nulo para issue nova); com
 * `--aplicar`, o número real devolvido pelo GitHub.
 */
export type ResultadoIssue = { chave: string; acao: 'criar' | 'atualizar'; numero: number | null; titulo: string };

export type MetaRodada = {
  data: string;
  geradoEm: string;
  sha: string;
  ref: string;
  evento: string;
  runUrl: string;
  aplicado: boolean;
  jobs: ResultadosJobs;
};

/**
 * Resumo legível por máquina, gravado na branch `patrulha/relatorios` para quem só tem git (a rotina das correções).
 * Versionado: campo novo entra sem mudar `versao`; mudar ou tirar campo sobe a versão.
 */
export type ResumoMaquina = {
  versao: 1;
  data: string;
  geradoEm: string;
  sha: string;
  ref: string;
  evento: string;
  runUrl: string;
  aplicado: boolean;
  jobs: Record<string, string>;
  achados: {
    chave: string;
    titulo: string;
    classe: Classe | null;
    oQue: string;
    reproducao: string[];
    erro: string | null;
    rotulos: string[];
    issue: { acao: 'criar' | 'atualizar'; numero: number | null } | null;
  }[];
};

const LIMITE_ERRO_RESUMO = 500;

function trechoDoErro(erro: string | undefined): string | null {
  if (!erro) return null;
  return erro.length > LIMITE_ERRO_RESUMO ? `${erro.slice(0, LIMITE_ERRO_RESUMO)}\n[…cortado]` : erro;
}

/** Resultado da rodada sem aplicar: o plano, com o número só das issues que já existem. */
export function resultadosDoPlano(acoes: Acao[]): ResultadoIssue[] {
  return acoes.map((a) => ({ chave: a.chave, acao: a.acao, numero: a.acao === 'atualizar' ? a.numero : null, titulo: a.titulo }));
}

export function montarResumoMaquina(achados: Achado[], resultados: ResultadoIssue[], meta: MetaRodada): ResumoMaquina {
  const porChave = new Map(resultados.map((r) => [r.chave, r]));
  const vistos = new Set<string>();
  const lista: ResumoMaquina['achados'] = [];
  for (const a of achados) {
    if (vistos.has(a.chave)) continue;
    vistos.add(a.chave);
    const r = porChave.get(a.chave);
    lista.push({
      chave: a.chave,
      titulo: a.titulo,
      classe: a.classe ?? null,
      oQue: a.oQue,
      reproducao: a.reproducao,
      erro: trechoDoErro(a.erro),
      rotulos: a.rotulos,
      issue: r ? { acao: r.acao, numero: r.numero } : null,
    });
  }
  const jobs = Object.fromEntries(Object.entries(meta.jobs).map(([nome, j]) => [nome, j.result]));
  return {
    versao: 1,
    data: meta.data,
    geradoEm: meta.geradoEm,
    sha: meta.sha,
    ref: meta.ref,
    evento: meta.evento,
    runUrl: meta.runUrl,
    aplicado: meta.aplicado,
    jobs,
    achados: lista,
  };
}

/** O mesmo resumo para gente: o que a rotina e o Kalléo leem sem abrir o JSON. */
export function formatarResumoMaquinaMd(r: ResumoMaquina): string {
  const linhas = [
    `# Patrulha noturna, ${r.data}`,
    '',
    `- Commit: ${r.sha} (${r.ref}, ${r.evento})`,
    `- Execução: ${r.runUrl}`,
    `- Issues: ${r.aplicado ? 'criadas e atualizadas nesta rodada' : 'ensaio, nenhuma issue foi tocada'}`,
    `- Jobs: ${Object.entries(r.jobs)
      .map(([n, s]) => `${n} ${s}`)
      .join(', ') || 'sem dados'}`,
    '',
  ];
  if (r.achados.length === 0) return [...linhas, 'Noite limpa: nenhum achado.', ''].join('\n');
  linhas.push(`${r.achados.length} achado(s).`, '');
  for (const a of r.achados) {
    const issue = a.issue?.numero ? `#${a.issue.numero}` : a.issue ? 'issue nova' : 'sem issue';
    linhas.push(`## ${a.titulo}`, '', `- Classe: ${a.classe ? NOME_CLASSE[a.classe] : '—'}`, `- Issue: ${issue}`, '', a.oQue, '');
    linhas.push('```bash', ...a.reproducao, '```', '');
    if (a.erro) linhas.push('```text', a.erro.replaceAll('```', "'''"), '```', '');
  }
  return linhas.join('\n');
}
