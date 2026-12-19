import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

/**
 * ADR-122: classe 3 só de produto não pede o clique no PR (o Portão de risco segue verde) e o Release deploy
 * mostra o resumo de classe 3 desde a última publicação aprovada antes do Environment `producao`, que o dono aprova.
 */
const root = path.resolve(import.meta.dirname, '../..');
const ler = (arquivo: string) =>
  readFileSync(path.join(root, '.github/workflows', arquivo), 'utf8');
const portao = ler('portao-risco.yml');
const release = ler('release-deploy.yml');

function bloco(source: string, name: string): string {
  const lines = source.split('\n');
  const start = lines.indexOf(`  ${name}:`);
  expect(start, `job ${name}`).toBeGreaterThanOrEqual(0);
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => /^ {2}\S/.test(l));
  return rest.slice(0, end === -1 ? undefined : end).join('\n');
}

/** Corpo do `run: |` do primeiro passo depois da linha que contém `marca`. */
function corpo(job: string, marca: string): string {
  const lines = job.split('\n');
  const inicio = lines.findIndex((l) => l.includes(marca));
  expect(inicio, marca).toBeGreaterThanOrEqual(0);
  const runAt = lines.findIndex((l, i) => i > inicio && l.trim() === 'run: |');
  const body = lines.slice(runAt + 1);
  const indent = body[0]?.match(/^ */)?.[0].length ?? 0;
  const out: string[] = [];
  for (const l of body) {
    if (l.trim() && !l.startsWith(' '.repeat(indent))) break;
    out.push(l.slice(indent));
  }
  return out.join('\n');
}

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'classe3-release-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function stub(nome: string, script: string): string {
  const bin = path.join(dir, 'bin');
  mkdirSync(bin, { recursive: true });
  const arquivo = path.join(bin, nome);
  writeFileSync(arquivo, `#!/usr/bin/env bash\n${script}\n`);
  chmodSync(arquivo, 0o755);
  return bin;
}

interface Execucao {
  status: number;
  saida: string;
  resumo: string;
  stdout: string;
}

function rodar(
  script: string,
  cwd: string,
  env: Record<string, string>,
  bin: string,
): Execucao {
  const saida = path.join(dir, 'output');
  const resumo = path.join(dir, 'summary');
  writeFileSync(saida, '');
  writeFileSync(resumo, '');
  let status = 0;
  let stdout = '';
  try {
    stdout = execFileSync('bash', ['-e', '-o', 'pipefail', '-c', script], {
      cwd,
      env: {
        ...env,
        NODE_ENV: 'test',
        PATH: `${bin}:/usr/bin:/bin`,
        GITHUB_OUTPUT: saida,
        GITHUB_STEP_SUMMARY: resumo,
      },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch (error) {
    status = (error as { status?: number }).status ?? 1;
  }
  return {
    status,
    saida: readFileSync(saida, 'utf8'),
    resumo: readFileSync(resumo, 'utf8'),
    stdout,
  };
}

const SHA_A = 'a'.repeat(40);
const SHA_B = 'b'.repeat(40);

describe('Feature: Portão de risco sem clique no PR para classe 3 de produto (ADR-122)', () => {
  const passoR = corpo(bloco(portao, 'risco'), '- id: r');

  /** `npm run check:risco` falso: `--saida-github` imprime a saída dada, `--json` imprime o JSON dado. */
  function portaoCom(saidaGithub: string, json: string): Execucao {
    writeFileSync(path.join(dir, 'saida-github'), `${saidaGithub}\n`);
    writeFileSync(path.join(dir, 'json'), `${json}\n`);
    const bin = stub(
      'npm',
      `case " $* " in
  *" --saida-github "*) cat "${dir}/saida-github" ;;
  *" --json "*) cat "${dir}/json" ;;
  *) echo "Classe de risco: x" ;;
esac`,
    );
    return rodar(passoR, root, { BASE_SHA: SHA_A, HEAD_SHA: SHA_B }, bin);
  }

  const c3 = 'classe=3\naprovacao_humana=true';

  it('Dado classe 3 só de produto, Quando o passo roda, Então sem clique no PR e explica no resumo', () => {
    const r = portaoCom(
      c3,
      JSON.stringify({ classe: 3, revisaoNaRelease: true }),
    );
    expect(r.status).toBe(0);
    expect(r.saida).toContain('aprovacao_humana=true');
    expect(r.saida.trim().split('\n').at(-1)).toBe('clique_no_pr=false');
    expect(r.resumo).toContain(
      'você revisa no disparo do Release deploy (ADR-122)',
    );
  });

  it.each([
    ['sem o campo (base antiga)', JSON.stringify({ classe: 3 })],
    ['campo falso', JSON.stringify({ classe: 3, revisaoNaRelease: false })],
    [
      'campo como texto',
      JSON.stringify({ classe: 3, revisaoNaRelease: 'true' }),
    ],
    [
      'classe errada no JSON',
      JSON.stringify({ classe: 2, revisaoNaRelease: true }),
    ],
    ['JSON ilegível', 'não é json'],
    ['JSON vazio', ''],
  ])(
    'Dado classe 3 com %s, Quando o passo roda, Então clique no PR (falha fechada)',
    (_, json) => {
      const r = portaoCom(c3, json);
      expect(r.status).toBe(0);
      expect(r.saida.trim().split('\n').at(-1)).toBe('clique_no_pr=true');
      expect(r.resumo).not.toContain('ADR-122');
    },
  );

  it('Dado classe abaixo de 3, Quando o passo roda, Então sem clique e sem consultar o JSON', () => {
    const r = portaoCom(
      'classe=1\naprovacao_humana=false',
      JSON.stringify({ classe: 3, revisaoNaRelease: true }),
    );
    expect(r.saida.trim().split('\n').at(-1)).toBe('clique_no_pr=false');
    expect(r.resumo).not.toContain('ADR-122');
  });

  it('Dado o classificador falhando, Quando o passo roda, Então o passo reprova', () => {
    const bin = stub('npm', 'exit 3');
    expect(
      rodar(passoR, root, { BASE_SHA: SHA_A, HEAD_SHA: SHA_B }, bin).status,
    ).not.toBe(0);
  });

  it('Dado o job, Quando lido, Então a aprovação e o reuso dependem do clique no PR', () => {
    const job = bloco(portao, 'risco');
    expect(job).toContain(`humana: ${'${{'} steps.r.outputs.clique_no_pr }}`);
    expect(job).toContain("if: steps.r.outputs.clique_no_pr == 'true'");
    expect(job).toContain(
      "printf 'classe=3\\naprovacao_humana=true\\nclique_no_pr=true\\n'",
    );
  });
});

describe('Feature: Release deploy mostra o resumo de classe 3 antes do producao (ADR-122)', () => {
  const job = bloco(release, 'resumo-classe-3');
  const passoAncora = corpo(job, 'name: Achar a última publicação aprovada');
  const passoResumo = corpo(
    job,
    'name: Montar o resumo com o juiz da última publicação aprovada',
  );

  function git(cwd: string, ...args: string[]): string {
    return execFileSync(
      'git',
      ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args],
      {
        cwd,
        encoding: 'utf8',
      },
    ).trim();
  }

  /**
   * Repositório com tags. `comResumo` diz quais tags trazem `scripts/release/resumo-release.ts`. O `npm` falso
   * registra os argumentos e, no `ci`, cria um `tsx` falso que registra onde rodou e imprime `resumo`. O `gh` falso
   * devolve `runs-<página>` (linhas `id sha`, já filtradas pelo `--jq`; página sem arquivo é `FIM`), falha com o
   * arquivo `gh-falha` e, para os jobs de um run, devolve o conteúdo de `jobs-<id>`.
   */
  function repo(
    tags: { nome: string; comResumo: boolean }[],
    resumo: string,
    codigo = 0,
  ) {
    const cwd = path.join(dir, 'repo');
    mkdirSync(cwd, { recursive: true });
    git(cwd, 'init', '-q');
    writeFileSync(
      path.join(cwd, 'package.json'),
      '{"packageManager":"npm@10.9.9"}\n',
    );
    git(cwd, 'add', '-A');
    git(cwd, 'commit', '-q', '-m', 'raiz');
    for (const t of tags) {
      mkdirSync(path.join(cwd, 'scripts/release'), { recursive: true });
      const alvo = path.join(cwd, 'scripts/release/resumo-release.ts');
      if (t.comResumo) writeFileSync(alvo, `// ${t.nome}\n`);
      else rmSync(alvo, { force: true });
      git(cwd, 'add', '-A');
      git(cwd, 'commit', '-q', '--allow-empty', '-m', `release ${t.nome}`);
      git(cwd, 'tag', t.nome);
    }
    git(
      cwd,
      'commit',
      '-q',
      '--allow-empty',
      '-m',
      'feat: [x](http://y) <b>|`z` (#9)',
    );
    writeFileSync(path.join(dir, 'resumo'), `${resumo}\n`);
    stub(
      'gh',
      `echo "gh $*" >> "${dir}/gh"
case "$*" in
  *"/actions/workflows/release-deploy.yml/runs?"*)
    [ ! -f "${dir}/gh-falha" ] || exit 1
    p="$(printf '%s' "$*" | sed 's#.*[?&]page=\\([0-9]*\\).*#\\1#')"
    if [ -f "${dir}/runs-$p" ]; then cat "${dir}/runs-$p"; else echo FIM; fi ;;
  *"/actions/runs/"*"/jobs"*) id="$(printf '%s' "$*" | sed 's#.*/actions/runs/\\([0-9]*\\)/jobs.*#\\1#')"; cat "${dir}/jobs-$id" ;;
  *) exit 9 ;;
esac`,
    );
    const bin = stub(
      'npm',
      `echo "npm $* @ $(basename "$PWD")" >> "${dir}/npm"
if [ "$1" = ci ]; then
  mkdir -p node_modules/.bin
  printf '#!/usr/bin/env bash\\necho "tsx $* @ $(cat scripts/release/resumo-release.ts)" > "${dir}/tsx"\\ncat "${dir}/resumo"\\nexit ${codigo}\\n' > node_modules/.bin/tsx
  chmod +x node_modules/.bin/tsx
fi`,
    );
    const de = (ref: string) => git(cwd, 'rev-parse', `${ref}^{commit}`);
    return { cwd, sha: git(cwd, 'rev-parse', 'HEAD'), bin, de };
  }

  const env = (
    sha: string,
    VERSION: string,
    ANCORA: string,
    DRY_RUN = 'false',
  ) => ({
    SHA: sha,
    DRY_RUN,
    VERSION,
    ANCORA,
    GH_REPO: 'dono/repo',
    RUNNER_TEMP: dir,
  });
  const lerOu = (f: string) => {
    try {
      return readFileSync(path.join(dir, f), 'utf8');
    } catch {
      return '';
    }
  };
  const runs = (linhas: string[], jobs: Record<string, string>, pagina = 1) => {
    writeFileSync(path.join(dir, `runs-${pagina}`), `${linhas.join('\n')}\n`);
    for (const [id, n] of Object.entries(jobs))
      writeFileSync(path.join(dir, `jobs-${id}`), `${n}\n`);
  };

  it('Dado o workflow, Quando lido, Então o producao espera o validar, que espera o resumo, e o resumo não tem segredo', () => {
    expect(bloco(release, 'producao')).toContain(
      'needs: [validar, validacao-logada]',
    );
    expect(bloco(release, 'validar')).toContain('needs: resumo-classe-3');
    expect(bloco(release, 'validacao-logada')).toContain(
      'needs: resumo-classe-3',
    );
    expect(job).not.toMatch(/secrets\.|environment:/);
    expect(job).toContain('persist-credentials: false');
    expect(job).toContain(`ref: ${'${{'} github.sha }}`);
    expect(job).not.toMatch(/npm ci(?! --ignore-scripts)/);
    expect(bloco(release, 'validar')).not.toContain('resumo-release');
    expect(job).toMatch(/permissions:\n\s+contents: read\n\s+actions: read\n/);
  });

  it('Dado o workflow, Quando lido, Então só o passo da âncora recebe o token e ele procura o job producao verde da main', () => {
    expect(job.match(/GH_TOKEN/g)).toHaveLength(1);
    expect(passoResumo).not.toContain('GH_TOKEN');
    expect(passoResumo).not.toMatch(/\bgh\b/);
    expect(passoAncora).toContain('select(.head_branch == "main")');
    expect(passoAncora).toContain('event=workflow_dispatch&status=completed');
    const nome = bloco(release, 'producao').match(/^ {4}name: (.+)$/m)?.[1];
    expect(nome).toBe('Produção (backup, tag e deploy)');
    expect(passoAncora).toContain(
      `select(.name == "${nome}" and .conclusion == "success")`,
    );
  });

  it('Dado runs de publicação, Quando acha a âncora, Então pula o que não é da linha da main e o producao que não ficou verde', () => {
    const { cwd, sha, bin, de } = repo(
      [
        { nome: 'v0.18.0', comResumo: true },
        { nome: 'v0.19.0', comResumo: true },
      ],
      'x',
    );
    // Um commit fora da linha de primeiro pai (outra branch), como uma tag forjada apontaria.
    git(cwd, 'checkout', '-q', '-b', 'lado', 'v0.19.0');
    git(cwd, 'commit', '-q', '--allow-empty', '-m', 'lado');
    const lado = git(cwd, 'rev-parse', 'HEAD');
    git(cwd, 'checkout', '-q', '-');
    runs(
      [
        `40 ${lado}`,
        `39 ${de('v0.19.0')}`,
        '38 nao-e-sha',
        `37 ${de('v0.18.0')}`,
      ],
      { '40': '1', '39': '0', '37': '1' },
    );
    const r = rodar(passoAncora, cwd, env(sha, '0.20.0', ''), bin);
    expect(r.status).toBe(0);
    expect(r.saida).toBe(`sha=${de('v0.18.0')}\n`);
    expect(lerOu('gh')).not.toContain('/runs/40/jobs');
    expect(lerOu('gh')).toContain('/runs/39/jobs');
  });

  it.each([
    ['nenhum producao verde', { '1': '0' }],
    ['gh falhando', null],
  ])('Dado %s, Quando acha a âncora, Então o job falha', (_, jobs) => {
    const { cwd, sha, bin, de } = repo(
      [{ nome: 'v1.0.0', comResumo: true }],
      'x',
    );
    if (jobs) runs([`1 ${de('v1.0.0')}`], jobs);
    else writeFileSync(path.join(dir, 'gh-falha'), '');
    const r = rodar(passoAncora, cwd, env(sha, '1.1.0', ''), bin);
    expect(r.status).not.toBe(0);
    expect(r.saida).toBe('');
  });

  it('Dado a publicação aprovada só na segunda página de runs, Quando acha a âncora, Então lê a página seguinte e acha', () => {
    const { cwd, sha, bin, de } = repo(
      [{ nome: 'v1.0.0', comResumo: true }],
      'x',
    );
    runs(
      Array.from({ length: 3 }, (_, i) => `${90 - i} ${de('v1.0.0')}`),
      { '90': '0', '89': '0', '88': '0', '7': '1' },
    );
    runs([`7 ${de('v1.0.0')}`], {}, 2);
    const r = rodar(passoAncora, cwd, env(sha, '1.1.0', ''), bin);
    expect(r.status).toBe(0);
    expect(r.saida).toBe(`sha=${de('v1.0.0')}\n`);
    expect(lerOu('gh')).toContain('page=2');
    expect(lerOu('gh')).not.toContain('page=3');
  });

  it.each([
    ['true', 0],
    ['false', 1],
  ])(
    'Dado nenhuma publicação aprovada e dry_run=%s, Quando acha a âncora, Então o ensaio segue e só a release de verdade para',
    (dry, status) => {
      const { cwd, sha, bin } = repo(
        [{ nome: 'v1.0.0', comResumo: true }],
        'x',
      );
      const r = rodar(passoAncora, cwd, env(sha, '1.1.0', '', dry), bin);
      expect(r.status).toBe(status);
      expect(r.saida).toBe('');
    },
  );

  it('Dado o workflow, Quando lido, Então o resumo só roda com a âncora achada', () => {
    expect(job).toContain(
      `name: Montar o resumo com o juiz da última publicação aprovada\n        if: steps.ancora.outputs.sha != ''\n`,
    );
    expect(job).toContain(`DRY_RUN: ${'${{'} inputs.dry_run }}`);
  });

  it('Dado a publicação aprovada com o resumo e uma tag forjada no SHA, Quando roda, Então o intervalo e o juiz vêm da publicação aprovada', () => {
    const { cwd, sha, bin, de } = repo(
      [
        { nome: 'v0.18.0', comResumo: false },
        { nome: 'v0.19.0', comResumo: true },
      ],
      '### x\n\nNada de classe 3 para você revisar nesta release.',
    );
    git(cwd, 'tag', 'v0.19.5', sha);
    const r = rodar(passoResumo, cwd, env(sha, '0.20.0', de('v0.19.0')), bin);
    expect(r.status).toBe(0);
    expect(lerOu('npm')).toContain(
      'npm ci --ignore-scripts --no-audit --no-fund @ juiz',
    );
    expect(lerOu('npm')).toContain('npm i -g npm@10.9.9 @ juiz');
    expect(lerOu('tsx').trim()).toBe(
      `tsx scripts/release/resumo-release.ts --desde v0.19.0 --ate ${sha} --repo dono/repo @ // v0.19.0`,
    );
    expect(r.resumo).toContain('Nada de classe 3');
    expect(r.stdout).not.toContain('::warning');
  });

  it.each([
    [999_000, 0],
    [1_000_100, 1],
  ])(
    'Dado um resumo de %i bytes, Quando roda, Então só o que cabe na página do run segue',
    (tamanho, status) => {
      const corpo = `**1 para você revisar antes de aprovar o Environment \`producao\`:**\n${'x'.repeat(tamanho)}`;
      const { cwd, sha, bin, de } = repo(
        [{ nome: 'v1.0.0', comResumo: true }],
        corpo,
      );
      const r = rodar(passoResumo, cwd, env(sha, '1.1.0', de('v1.0.0')), bin);
      expect(r.status).toBe(status);
      if (status === 0) expect(r.resumo.length).toBeGreaterThan(tamanho);
      else {
        expect(r.resumo).toBe('');
        expect(passoResumo).toContain('title=Resumo grande demais');
      }
    },
  );

  it('Dado a publicação aprovada sem tag, Quando roda, Então o rótulo é o SHA dela', () => {
    const { cwd, sha, bin, de } = repo(
      [{ nome: 'v1.0.0', comResumo: true }],
      'x',
    );
    const ancora = de('v1.0.0');
    git(cwd, 'tag', '-d', 'v1.0.0');
    expect(rodar(passoResumo, cwd, env(sha, '1.1.0', ancora), bin).status).toBe(
      0,
    );
    expect(lerOu('tsx')).toContain(`--desde ${ancora} --ate ${sha}`);
  });

  it('Dado itens a revisar, Quando roda, Então avisa na anotação do run', () => {
    const { cwd, sha, bin, de } = repo(
      [{ nome: 'v1.0.0', comResumo: true }],
      '### x\n\n**3 para você revisar antes de aprovar o Environment `producao`:**',
    );
    const r = rodar(passoResumo, cwd, env(sha, '1.1.0', de('v1.0.0')), bin);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain(
      '::warning title=Classe 3 para revisar::3 commit(s) de classe 3 ou sem classificação desde v1.0.0.',
    );
  });

  it('Dado a publicação aprovada sem o resumo, Quando roda, Então lista todo commit como não classificado, sem instalar nada', () => {
    const { cwd, sha, bin, de } = repo(
      [{ nome: 'v0.18.0', comResumo: false }],
      'x',
    );
    const r = rodar(passoResumo, cwd, env(sha, '0.19.0', de('v0.18.0')), bin);
    expect(r.status).toBe(0);
    expect(lerOu('npm')).toBe('');
    expect(r.resumo).toBe(
      [
        '### Classe 3 desde v0.18.0 (ADR-122)',
        '',
        'A publicação aprovada não tem o resumo: revise cada commit.',
        '',
        '**1 para você revisar antes de aprovar o Environment `producao`:**',
        '',
        `- [\`${sha.slice(0, 8)}\`](https://github.com/dono/repo/commit/${sha}) feat:  x (http://y)  b   z  (#9): **não classificado**, leia o diff do commit`,
        '',
      ].join('\n'),
    );
    expect(r.stdout).toContain(
      '::warning title=Classe 3 para revisar::1 commit(s)',
    );
  });

  it('Dado a publicação aprovada sem o resumo e mais de 5 commits, Quando roda, Então sugere publicar em partes; com 5, não', () => {
    const { cwd, bin, de } = repo([{ nome: 'v0.18.0', comResumo: false }], 'x');
    for (let i = 0; i < 4; i++)
      git(cwd, 'commit', '-q', '--allow-empty', '-m', `feat: c${i}`);
    const cinco = git(cwd, 'rev-parse', 'HEAD');
    const r5 = rodar(
      passoResumo,
      cwd,
      env(cinco, '0.19.0', de('v0.18.0')),
      bin,
    );
    expect(r5.resumo).toContain('**5 para você revisar');
    expect(r5.resumo).not.toContain('Release grande');
    git(cwd, 'commit', '-q', '--allow-empty', '-m', 'feat: c5');
    const seis = git(cwd, 'rev-parse', 'HEAD');
    const r6 = rodar(passoResumo, cwd, env(seis, '0.19.0', de('v0.18.0')), bin);
    expect(r6.status).toBe(0);
    expect(r6.resumo.trim().split('\n').at(-1)).toBe(
      'Release grande: 6 itens passam do limite de 5. Considere publicar em partes.',
    );
  });

  it('Dado uma âncora fora da linha de primeiro pai do SHA, Quando roda, Então o job falha sem instalar nada', () => {
    const { cwd, sha, bin } = repo([{ nome: 'v1.0.0', comResumo: true }], 'x');
    git(cwd, 'checkout', '-q', '-b', 'lado', 'v1.0.0');
    git(cwd, 'commit', '-q', '--allow-empty', '-m', 'lado');
    const lado = git(cwd, 'rev-parse', 'HEAD');
    git(cwd, 'checkout', '-q', '-');
    expect(
      rodar(passoResumo, cwd, env(sha, '1.1.0', lado), bin).status,
    ).not.toBe(0);
    expect(lerOu('npm')).toBe('');
  });

  it('Dado o resumo do juiz falhando, Quando roda, Então o job falha (falha fechada)', () => {
    const { cwd, sha, bin, de } = repo(
      [{ nome: 'v1.0.0', comResumo: true }],
      'erro',
      1,
    );
    expect(
      rodar(passoResumo, cwd, env(sha, '1.1.0', de('v1.0.0')), bin).status,
    ).not.toBe(0);
  });

  it.each([
    ['versão inválida', 'sha', '1.1.0;id', 'ancora'],
    ['SHA inválido', 'abc', '1.1.0', 'ancora'],
    ['âncora vazia', 'sha', '1.1.0', ''],
    ['âncora inválida', 'sha', '1.1.0', 'v1.0.0'],
  ])('Dado %s, Quando roda, Então o job falha', (_, s, versao, a) => {
    const { cwd, sha, bin, de } = repo(
      [{ nome: 'v1.0.0', comResumo: true }],
      'x',
    );
    const ancora = a === 'ancora' ? de('v1.0.0') : a;
    expect(
      rodar(passoResumo, cwd, env(s === 'sha' ? sha : s, versao, ancora), bin)
        .status,
    ).not.toBe(0);
    expect(lerOu('npm')).toBe('');
  });
});
