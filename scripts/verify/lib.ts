/**
 * Partes puras da skill `verify` (`.claude/skills/verify/SKILL.md`): argumentos, nomes de arquivo,
 * veredito e o resumo em Markdown que vai para o corpo do PR. Nada aqui toca disco, rede ou processo,
 * para caber num teste unitário (`tests/scripts/verify-lib.test.ts`).
 */

/** Larguras da evidência: celular pequeno e notebook, as duas pontas do layout (mobile-first). */
export const LARGURAS = [360, 1280] as const;
export type Largura = (typeof LARGURAS)[number];

/** Altura do viewport por largura, igual à validação logada (scripts/validacao-logada/run.mjs). */
export function alturaPara(largura: number): number {
  return largura >= 768 ? 900 : 780;
}

export const MARCA_INICIO = '<!-- verify:inicio -->';
export const MARCA_FIM = '<!-- verify:fim -->';

export interface Opcoes {
  fluxo: string | null;
  rotas: string[];
  saida: string | null;
  base: string;
  build: boolean;
  testes: boolean;
  e2e: string[];
  publicar: number | null;
}

const PADRAO: Opcoes = {
  fluxo: null,
  rotas: [],
  saida: null,
  base: 'origin/main',
  build: true,
  testes: true,
  e2e: [],
  publicar: null,
};

const COM_VALOR = new Set(['--fluxo', '--rotas', '--saida', '--base', '--e2e', '--publicar']);

function aplicarValor(opcoes: Opcoes, nome: string, valor: string): void {
  if (nome === '--fluxo') opcoes.fluxo = valor;
  if (nome === '--rotas') opcoes.rotas = lista(valor);
  if (nome === '--saida') opcoes.saida = valor;
  if (nome === '--base') opcoes.base = valor;
  if (nome === '--e2e') opcoes.e2e = lista(valor);
  if (nome === '--publicar') opcoes.publicar = numeroDoPr(valor);
}

function lista(valor: string): string[] {
  return valor
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function numeroDoPr(valor: string): number {
  const numero = Number(valor);
  if (!Number.isInteger(numero) || numero <= 0) {
    throw new Error(`--publicar espera o número do PR, recebeu "${valor}"`);
  }
  return numero;
}

/** Lê `process.argv.slice(2)`. Erro de uso vira exceção com a mensagem para o terminal. */
export function lerArgumentos(argv: readonly string[]): Opcoes {
  const opcoes: Opcoes = { ...PADRAO, rotas: [], e2e: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const nome = argv[i];
    if (nome === '--sem-build') opcoes.build = false;
    else if (nome === '--sem-testes') opcoes.testes = false;
    else if (COM_VALOR.has(nome)) {
      const valor = argv[i + 1];
      if (valor === undefined || valor.startsWith('--')) throw new Error(`${nome} precisa de um valor`);
      aplicarValor(opcoes, nome, valor);
      i += 1;
    } else throw new Error(`argumento desconhecido: ${nome}`);
  }
  validarRotas(opcoes.rotas);
  if (opcoes.fluxo === null && opcoes.rotas.length === 0) {
    throw new Error('informe --fluxo <nome> ou --rotas /rota-a,/rota-b');
  }
  return opcoes;
}

function validarRotas(rotas: readonly string[]): void {
  const invalida = rotas.find((rota) => !rota.startsWith('/') || rota.startsWith('//'));
  if (invalida) throw new Error(`rota precisa começar com "/" e ser do próprio app: ${invalida}`);
}

/** `feat/skill-verify` → `feat-skill-verify`: nome de pasta seguro e estável por branch. */
export function slug(texto: string): string {
  const limpo = texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return limpo.length > 0 ? limpo.slice(0, 60) : 'sem-nome';
}

/** Nome do print: largura, ordem e momento do fluxo, para os arquivos ordenarem sozinhos. */
export function nomeDoPrint(largura: number, ordem: number, momento: string): string {
  return `${largura}-${String(ordem).padStart(2, '0')}-${slug(momento)}.png`;
}

export interface ResultadoTeste {
  nome: string;
  comando: string;
  ok: boolean;
  segundos: number;
  log: string;
  /** Últimas linhas da saída, para o resumo não obrigar a abrir o log. */
  cauda: string;
}

export interface ResultadoLargura {
  largura: number;
  prints: string[];
  video: string | null;
  gif: string | null;
  erroDoFluxo: string | null;
  /** Console com erro/aviso, erro de página e chamada `/api/*` com status >= 400. */
  achados: string[];
  /** Pixels de rolagem horizontal no último print (0 = cabe na tela). */
  transbordo: number;
}

export interface Resultado {
  titulo: string;
  branch: string;
  commit: string;
  quando: string;
  testes: ResultadoTeste[];
  larguras: ResultadoLargura[];
}

export type Veredito = 'APROVADO' | 'REPROVADO';

/** Reprova se algum teste falhou, o fluxo quebrou, houve achado no console/API ou a tela transbordou. */
export function veredito(resultado: Resultado): Veredito {
  const testeFalhou = resultado.testes.some((teste) => !teste.ok);
  const telaFalhou = resultado.larguras.some(
    (largura) => largura.erroDoFluxo !== null || largura.achados.length > 0 || largura.transbordo > 0,
  );
  return testeFalhou || telaFalhou ? 'REPROVADO' : 'APROVADO';
}

/** Onde cada arquivo de evidência pode ser aberto: caminho local ou URL publicada. */
export type Endereco = (caminhoRelativo: string) => string;

function linhaDeTeste(teste: ResultadoTeste, endereco: Endereco | null): string {
  const sinal = teste.ok ? '✅' : '❌';
  const base = `| ${sinal} | ${teste.nome} | \`${teste.comando}\` | ${teste.segundos.toFixed(0)} s |`;
  return endereco ? `${base} [log](${endereco(teste.log)}) |` : base;
}

/** `endereco` nulo tira a coluna de log (o bloco do PR não leva links). */
function blocoDeTestes(resultado: Resultado, endereco: Endereco | null): string[] {
  if (resultado.testes.length === 0) return ['_Testes não rodados nesta execução (`--sem-testes`)._'];
  const linhas = endereco
    ? ['| | Verificação | Comando | Tempo | Saída |', '| --- | --- | --- | --- | --- |']
    : ['| | Verificação | Comando | Tempo |', '| --- | --- | --- | --- |'];
  linhas.push(...resultado.testes.map((teste) => linhaDeTeste(teste, endereco)));
  for (const teste of resultado.testes.filter((item) => !item.ok)) {
    linhas.push('', `<details><summary>Fim da saída de ${teste.nome}</summary>`, '', '```text', teste.cauda, '```', '', '</details>');
  }
  return linhas;
}

function blocoDeLargura(largura: ResultadoLargura, endereco: Endereco): string[] {
  const linhas = [`#### ${largura.largura} px`, ''];
  if (largura.erroDoFluxo) linhas.push(`❌ O fluxo quebrou: \`${largura.erroDoFluxo}\``, '');
  if (largura.transbordo > 0) linhas.push(`❌ A tela rola na horizontal (${largura.transbordo} px a mais).`, '');
  if (largura.achados.length > 0) {
    linhas.push('❌ Achados no navegador:', '', ...largura.achados.map((achado) => `- \`${achado}\``), '');
  }
  if (largura.gif) linhas.push(`![Fluxo em ${largura.largura} px](${endereco(largura.gif)})`, '');
  if (largura.video) linhas.push(`[Vídeo do fluxo em ${largura.largura} px](${endereco(largura.video)})`, '');
  const prints = largura.prints.map((print) => `<img src="${endereco(print)}" width="${largura.largura >= 768 ? 420 : 180}" alt="${print}">`);
  if (prints.length > 0) linhas.push(prints.join(' '), '');
  return linhas;
}

function cabecalho(resultado: Resultado): string[] {
  const resultadoFinal = veredito(resultado);
  return [
    `## Evidência (skill verify): ${resultadoFinal === 'APROVADO' ? '✅' : '❌'} ${resultadoFinal}`,
    '',
    `**Fluxo:** ${resultado.titulo}  `,
    `**Commit:** \`${resultado.commit.slice(0, 12)}\` na \`${resultado.branch}\`, em ${resultado.quando}  `,
    '**Dados:** sintéticos, banco em memória criado só para esta execução (nenhum dado real de paciente).',
    '',
    '### Testes',
    '',
  ];
}

/** Resumo completo, com prints, gifs e vídeos por caminho relativo: é o `RESUMO.md` da pasta de evidência. */
export function resumoMarkdown(resultado: Resultado, endereco: Endereco): string {
  const linhas = [
    MARCA_INICIO,
    ...cabecalho(resultado),
    ...blocoDeTestes(resultado, endereco),
    '',
    '### Telas',
    '',
    ...resultado.larguras.flatMap((largura) => blocoDeLargura(largura, endereco)),
    MARCA_FIM,
  ];
  return linhas.join('\n');
}

function linhaDaLargura(largura: ResultadoLargura): string {
  const problemas = [
    largura.erroDoFluxo ? `o fluxo quebrou (\`${largura.erroDoFluxo}\`)` : null,
    largura.transbordo > 0 ? `a tela rola na horizontal (${largura.transbordo} px a mais)` : null,
    largura.achados.length > 0 ? `${largura.achados.length} achado(s) no navegador` : null,
  ].filter((item): item is string => item !== null);
  const sinal = problemas.length === 0 ? '✅' : '❌';
  const midia = `${largura.prints.length} print(s)${largura.video ? ' e vídeo' : ''}`;
  return `- ${sinal} **${largura.largura} px:** ${midia}${problemas.length > 0 ? `; ${problemas.join('; ')}` : ', sem achados'}.`;
}

/**
 * Bloco para o corpo do PR, sem links nem HTML: o caminho de escrita no GitHub das sessões na
 * nuvem neutraliza os dois. Aponta para o `RESUMO.md` publicado, que mostra prints e gifs no GitHub.
 */
export function blocoDoPr(resultado: Resultado, pasta: string): string {
  const linhas = [
    MARCA_INICIO,
    ...cabecalho(resultado),
    ...blocoDeTestes(resultado, null),
    '',
    '### Telas',
    '',
    ...resultado.larguras.map(linhaDaLargura),
    '',
    `Prints, gifs, vídeos e logs: branch \`evidencias\`, arquivo \`${pasta}/RESUMO.md\` (o GitHub mostra as imagens ao abrir esse arquivo).`,
    MARCA_FIM,
  ];
  return linhas.join('\n');
}

/** Troca o bloco da evidência no corpo do PR, ou o acrescenta ao fim se ainda não houver. */
export function corpoComEvidencia(corpo: string, bloco: string): string {
  const inicio = corpo.indexOf(MARCA_INICIO);
  const fim = corpo.indexOf(MARCA_FIM);
  if (inicio === -1 || fim === -1 || fim < inicio) {
    const base = corpo.trimEnd();
    return base.length > 0 ? `${base}\n\n${bloco}\n` : `${bloco}\n`;
  }
  return `${corpo.slice(0, inicio)}${bloco}${corpo.slice(fim + MARCA_FIM.length)}`;
}

/** Últimas `n` linhas não vazias de uma saída de terminal, sem códigos de cor. */
export function cauda(saida: string, n = 25): string {
  const semCor = saida.replace(/\u001b\[[0-9;]*m/g, '');
  const linhas = semCor.split('\n').filter((linha) => linha.trim().length > 0);
  return linhas.slice(-n).join('\n');
}
