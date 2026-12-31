import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

/**
 * DEV-259: em 2026-12-31 o `docker.yml` ficou mais de 1h25 preso no apt do passo "Instalar age", sem limite de
 * tempo no passo nem no job. O teste executa o `run:` do passo com um `apt-get` falso que trava, como o real travou.
 */
const root = path.resolve(import.meta.dirname, '../..');
const pasta = path.join(root, '.github/workflows');
const docker = readFileSync(path.join(pasta, 'docker.yml'), 'utf8');

/** Linhas depois de `inicio` até a próxima linha com recuo menor ou igual ao dele. */
function bloco(source: string, inicio: RegExp): string {
  const lines = source.split('\n');
  const start = lines.findIndex((line) => inicio.test(line));
  expect(start, String(inicio)).toBeGreaterThanOrEqual(0);
  const recuo = lines[start].search(/\S/);
  const rest = lines.slice(start + 1);
  const end = rest.findIndex(
    (line) => line.trim() !== '' && line.search(/\S/) <= recuo,
  );
  return rest.slice(0, end === -1 ? undefined : end).join('\n');
}

const passo = bloco(docker, /^ {6}- name: Instalar age$/);

function script(): string {
  const umaLinha = /^ {8}run: (?!\|)(.+)$/m.exec(passo);
  return umaLinha ? umaLinha[1] : bloco(passo, /^ {8}run: \|$/);
}

function minutos(source: string, recuo: number): number {
  const achado = new RegExp(`^ {${recuo}}timeout-minutes: (\\d+)$`, 'm').exec(
    source,
  );
  return Number(achado?.[1]);
}

describe('docker.yml: apt travado não prende o job (DEV-259)', () => {
  let bin: string;

  beforeEach(() => {
    bin = mkdtempSync(path.join(tmpdir(), 'apt-falso-'));
  });
  afterEach(() => rmSync(bin, { recursive: true, force: true }));

  /** Roda o passo com `sudo` transparente e um `apt-get` que trava nas chamadas de número `travas`. */
  function instalar(travas: number[]) {
    const chamadas = path.join(bin, 'chamadas.log');
    writeFileSync(chamadas, '');
    writeFileSync(path.join(bin, 'sudo'), '#!/bin/sh\nexec env "$@"\n');
    writeFileSync(
      path.join(bin, 'apt-get'),
      `#!/bin/sh
echo "$DEBIAN_FRONTEND|$*" >> "${chamadas}"
case " ${travas.join(' ')} " in *" $(($(wc -l < "${chamadas}"))) "*) exec sleep 3 ;; esac
`,
    );
    for (const nome of ['sudo', 'apt-get'])
      chmodSync(path.join(bin, nome), 0o755);
    const { status, stdout } = spawnSync('bash', ['-e', '-c', script()], {
      encoding: 'utf8',
      env: {
        ...process.env,
        DEBIAN_FRONTEND: '',
        PATH: `${bin}:${process.env.PATH}`,
        LIMITE_S: '0.3',
      },
    });
    return {
      status,
      stdout,
      chamadas: readFileSync(chamadas, 'utf8').trim().split('\n'),
    };
  }

  it('Dado o apt sempre travado, Então o passo desiste depois de 3 tentativas e reprova com erro', () => {
    const { status, stdout, chamadas } = instalar([1, 2, 3]);

    expect(status).toBe(1);
    expect(chamadas).toHaveLength(3);
    expect(stdout).toContain('::error title=');
  });

  it('Dado o apt travado só na primeira vez, Então a tentativa seguinte instala sem pergunta interativa', () => {
    const { status, chamadas } = instalar([1]);

    expect(status).toBe(0);
    expect(chamadas).toEqual([
      '|update',
      '|update',
      'noninteractive|install -y -qq age',
    ]);
  });

  it('Dado o apt travado na instalação, Então o limite corta e a tentativa seguinte instala', () => {
    const { status, chamadas } = instalar([2]);

    expect(status).toBe(0);
    expect(chamadas).toEqual([
      '|update',
      'noninteractive|install -y -qq age',
      '|update',
      'noninteractive|install -y -qq age',
    ]);
  });

  it('Dado o pior caso das tentativas, Então ele cabe no limite do passo, que cabe no do job', () => {
    const limite = Number(/^ {10}LIMITE_S: "(\d+)"$/m.exec(passo)?.[1]);
    const piorCaso = (3 * 2 * (limite + 10)) / 60;

    expect(minutos(passo, 8)).toBeGreaterThan(piorCaso);
    expect(minutos(bloco(docker, /^ {2}docker:$/), 4)).toBeGreaterThan(
      minutos(passo, 8),
    );
  });

  it('Todo job de todo workflow tem timeout-minutes: sem ele, o GitHub espera 6 h', () => {
    const semLimite = readdirSync(pasta)
      .filter((arquivo) => arquivo.endsWith('.yml'))
      .flatMap((arquivo) => {
        const jobs = bloco(
          readFileSync(path.join(pasta, arquivo), 'utf8'),
          /^jobs:$/,
        );
        return [...jobs.matchAll(/^ {2}([\w-]+):$/gm)]
          .map(([, nome]) => nome)
          .filter((nome) => {
            const job = bloco(jobs, new RegExp(`^ {2}${nome}:$`));
            // Job que só chama workflow reutilizável não aceita timeout-minutes.
            return !/^ {4}uses:/m.test(job) && !(minutos(job, 4) > 0);
          })
          .map((nome) => `${arquivo}: ${nome}`);
      });

    expect(semLimite).toEqual([]);
  });
});
