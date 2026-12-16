/**
 * Skill `verify` (`.claude/skills/verify/SKILL.md`): prova que uma entrega funciona antes de dizer que
 * terminou. Roda os testes, sobe o build de produção com banco em memória e dados sintéticos, grava o
 * fluxo em 360 e 1280 px (prints e vídeo) e escreve `RESUMO.md` para o corpo do PR.
 *
 *   npm run verify -- --fluxo cadastro-de-paciente
 *   npm run verify -- --rotas /agenda,/pacientes --sem-testes
 *   npm run verify -- --fluxo cadastro-de-paciente --publicar 1130
 *
 * Opções: `--base <ref>` (padrão origin/main), `--sem-build` (reaproveita o `.next`), `--sem-testes`,
 * `--e2e a.spec.ts,b.spec.ts` (roda esses specs contra o build), `--saida <pasta>`.
 * Sai com 0 só quando o veredito é APROVADO.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { semear, subirApp } from './app';
import { ehFluxo, FLUXOS } from './fluxos';
import type { Fluxo } from './fluxos/tipos';
import { abrirNavegador, fluxoDeRotas, gravarLargura } from './navegador';
import { LARGURAS, lerArgumentos, type Opcoes, type Resultado, resumoMarkdown, slug, veredito } from './lib';
import { atualizarCorpoDoPr, publicarEvidencia } from './publicar';
import { rodar, verificacaoE2e, verificacoes } from './testes';

const RAIZ = process.cwd();
const PASTA_RAIZ = 'verify-evidencia';

function git(args: string[]): string {
  return execFileSync('git', args, { encoding: 'utf8' }).trim();
}

async function carregarFluxo(opcoes: Opcoes): Promise<Fluxo> {
  if (opcoes.fluxo === null) return fluxoDeRotas(opcoes.rotas);
  if (!ehFluxo(opcoes.fluxo)) {
    throw new Error(`fluxo desconhecido: ${opcoes.fluxo}. Disponíveis: ${Object.keys(FLUXOS).join(', ')}`);
  }
  return (await FLUXOS[opcoes.fluxo]()).default;
}

/** Pasta limpa a cada execução, sempre dentro de `verify-evidencia/` (gitignored). */
function prepararSaida(opcoes: Opcoes, branch: string): string {
  const nome = opcoes.saida ?? slug(`${branch}-${opcoes.fluxo ?? 'rotas'}`);
  const saida = path.resolve(RAIZ, PASTA_RAIZ, slug(nome));
  if (!saida.startsWith(path.resolve(RAIZ, PASTA_RAIZ) + path.sep)) throw new Error(`saída fora de ${PASTA_RAIZ}/`);
  rmSync(saida, { recursive: true, force: true });
  mkdirSync(saida, { recursive: true });
  return saida;
}

function passo(texto: string): void {
  console.log(`\n▶ ${texto}`);
}

function build(opcoes: Opcoes): void {
  if (!opcoes.build && existsSync(path.join(RAIZ, '.next', 'BUILD_ID'))) return;
  passo('npm run build');
  const processo = spawnSync('npm', ['run', 'build'], { stdio: 'inherit' });
  if (processo.status !== 0) throw new Error('npm run build falhou: corrija o build antes de gerar evidência');
}

async function gravarTelas(fluxo: Fluxo, saida: string): Promise<Resultado['larguras']> {
  const logDoServidor = path.join(saida, 'testes', 'servidor.log');
  mkdirSync(path.dirname(logDoServidor), { recursive: true });
  passo('subindo o build de produção com banco em memória (dados sintéticos)');
  const servidor = await subirApp((linha) => appendFileSync(logDoServidor, linha));
  const browser = await abrirNavegador();
  try {
    passo('semeando contas e dados sintéticos');
    await semear();
    const larguras: Resultado['larguras'] = [];
    for (const largura of LARGURAS) {
      passo(`gravando o fluxo em ${largura} px`);
      larguras.push(await gravarLargura({ browser, fluxo, largura, saida }));
    }
    return larguras;
  } finally {
    await browser.close();
    await servidor.parar();
  }
}

async function principal(): Promise<number> {
  const opcoes = lerArgumentos(process.argv.slice(2));
  const fluxo = await carregarFluxo(opcoes);
  const branch = git(['rev-parse', '--abbrev-ref', 'HEAD']);
  const saida = prepararSaida(opcoes, branch);
  const testes = [];
  if (opcoes.testes) {
    for (const verificacao of verificacoes(opcoes.base)) {
      passo(verificacao.nome);
      testes.push(rodar(verificacao, saida));
    }
  }
  build(opcoes);
  // O E2E sobe o próprio servidor na porta 3000: roda antes do servidor da evidência.
  const e2e = verificacaoE2e(opcoes.e2e);
  if (e2e) {
    passo(e2e.nome);
    testes.push(rodar(e2e, saida));
  }
  const larguras = await gravarTelas(fluxo, saida);
  const resultado: Resultado = {
    titulo: fluxo.titulo,
    branch,
    commit: git(['rev-parse', 'HEAD']),
    quando: new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }),
    testes,
    larguras,
  };
  writeFileSync(path.join(saida, 'resultado.json'), JSON.stringify(resultado, null, 2));
  writeFileSync(path.join(saida, 'RESUMO.md'), resumoMarkdown(resultado, (arquivo) => arquivo));
  const final = veredito(resultado);
  console.log(`\n${final === 'APROVADO' ? '✅' : '❌'} ${final}. Evidência em ${path.relative(RAIZ, saida)}/RESUMO.md`);
  if (opcoes.publicar !== null) publicar(saida, opcoes.publicar, resultado);
  return final === 'APROVADO' ? 0 : 1;
}

function publicar(saida: string, pr: number, resultado: Resultado): void {
  passo(`publicando a evidência no PR #${pr}`);
  const publicacao = publicarEvidencia(RAIZ, saida, pr, path.basename(saida));
  const bloco = resumoMarkdown(resultado, publicacao.endereco);
  writeFileSync(path.join(saida, 'RESUMO-publicado.md'), bloco);
  atualizarCorpoDoPr(RAIZ, pr, bloco);
  console.log(`Evidência em evidencias@${publicacao.sha.slice(0, 12)}:${publicacao.pasta} e no corpo do PR #${pr}.`);
}

principal()
  .then((codigo) => process.exit(codigo))
  .catch((erro: unknown) => {
    console.error(`✗ ${erro instanceof Error ? erro.message : String(erro)}`);
    process.exit(2);
  });
