import { describe, expect, it } from 'vitest';
import {
  alturaPara,
  blocoDoPr,
  cauda,
  corpoComEvidencia,
  lerArgumentos,
  MARCA_FIM,
  MARCA_INICIO,
  nomeDoPrint,
  type Resultado,
  resumoMarkdown,
  slug,
  veredito,
} from '../../scripts/verify/lib';

function resultado(parcial: Partial<Resultado> = {}): Resultado {
  return {
    titulo: 'Cadastrar paciente',
    branch: 'feat/skill-verify',
    commit: '0123456789abcdef0123',
    quando: '16/12/2026, 20:00:00',
    testes: [
      {
        nome: 'Tipos',
        comando: 'npm run typecheck',
        ok: true,
        segundos: 12,
        log: 'testes/tipos.log',
        cauda: '',
      },
    ],
    larguras: [
      {
        largura: 360,
        prints: ['prints/360-01-lista.png'],
        video: 'video/fluxo-360.mp4',
        gif: 'video/fluxo-360.gif',
        erroDoFluxo: null,
        achados: [],
        transbordo: 0,
      },
      {
        largura: 1280,
        prints: ['prints/1280-01-lista.png'],
        video: 'video/fluxo-1280.mp4',
        gif: null,
        erroDoFluxo: null,
        achados: [],
        transbordo: 0,
      },
    ],
    ...parcial,
  };
}

describe('lerArgumentos', () => {
  it('lê fluxo, rotas, base, e2e e publicar, com build e testes ligados por padrão', () => {
    expect(lerArgumentos(['--fluxo', 'cadastro-de-paciente'])).toMatchObject({
      fluxo: 'cadastro-de-paciente',
      build: true,
      testes: true,
      base: 'origin/main',
      publicar: null,
    });
    expect(
      lerArgumentos([
        '--rotas',
        '/agenda, /pacientes',
        '--sem-build',
        '--sem-testes',
        '--base',
        'HEAD~1',
        '--e2e',
        'a.spec.ts,b.spec.ts',
        '--publicar',
        '42',
        '--saida',
        'x',
      ]),
    ).toMatchObject({
      rotas: ['/agenda', '/pacientes'],
      build: false,
      testes: false,
      base: 'HEAD~1',
      e2e: ['a.spec.ts', 'b.spec.ts'],
      publicar: 42,
      saida: 'x',
    });
  });

  it('recusa execução sem fluxo nem rotas, argumento desconhecido e opção sem valor', () => {
    expect(() => lerArgumentos([])).toThrow('--fluxo');
    expect(() => lerArgumentos(['--fluxo', 'a', '--x'])).toThrow(
      'desconhecido',
    );
    expect(() => lerArgumentos(['--fluxo'])).toThrow('precisa de um valor');
    expect(() => lerArgumentos(['--fluxo', '--sem-build'])).toThrow(
      'precisa de um valor',
    );
  });

  it('só aceita rota do próprio app e número de PR inteiro positivo', () => {
    expect(() => lerArgumentos(['--rotas', 'https://exemplo.com'])).toThrow(
      'rota',
    );
    expect(() => lerArgumentos(['--rotas', '//exemplo.com/x'])).toThrow('rota');
    expect(() => lerArgumentos(['--fluxo', 'a', '--publicar', '0'])).toThrow(
      'número do PR',
    );
    expect(() => lerArgumentos(['--fluxo', 'a', '--publicar', 'abc'])).toThrow(
      'número do PR',
    );
  });
});

describe('nomes', () => {
  it('slug tira acento e símbolo, e nunca fica vazio', () => {
    expect(slug('feat/Prontuário Ágil!')).toBe('feat-prontuario-agil');
    expect(slug('///')).toBe('sem-nome');
    expect(slug('a'.repeat(80))).toHaveLength(60);
  });

  it('print ordena por largura e ordem, e a altura segue a validação logada', () => {
    expect(nomeDoPrint(360, 3, 'Formulário salvo')).toBe(
      '360-03-formulario-salvo.png',
    );
    expect(alturaPara(360)).toBe(780);
    expect(alturaPara(1280)).toBe(900);
  });
});

describe('veredito', () => {
  it('aprova só com teste verde, fluxo inteiro, console limpo e sem rolagem lateral', () => {
    expect(veredito(resultado())).toBe('APROVADO');
    expect(
      veredito(
        resultado({ testes: [{ ...resultado().testes[0], ok: false }] }),
      ),
    ).toBe('REPROVADO');
    const [celular, notebook] = resultado().larguras;
    expect(
      veredito(
        resultado({
          larguras: [{ ...celular, erroDoFluxo: 'timeout' }, notebook],
        }),
      ),
    ).toBe('REPROVADO');
    expect(
      veredito(
        resultado({
          larguras: [{ ...celular, achados: ['GET /api/x 500'] }, notebook],
        }),
      ),
    ).toBe('REPROVADO');
    expect(
      veredito(
        resultado({ larguras: [celular, { ...notebook, transbordo: 12 }] }),
      ),
    ).toBe('REPROVADO');
  });
});

describe('resumoMarkdown', () => {
  it('fica entre as marcas, mostra veredito, testes, gif, vídeo e prints pelo endereço dado', () => {
    const md = resumoMarkdown(resultado(), (arquivo) => `https://x/${arquivo}`);
    expect(md.startsWith(MARCA_INICIO)).toBe(true);
    expect(md.endsWith(MARCA_FIM)).toBe(true);
    expect(md).toContain('✅ APROVADO');
    expect(md).toContain(
      '| ✅ | Tipos | `npm run typecheck` | 12 s | [log](https://x/testes/tipos.log) |',
    );
    expect(md).toContain('![Fluxo em 360 px](https://x/video/fluxo-360.gif)');
    expect(md).toContain(
      '[Vídeo do fluxo em 1280 px](https://x/video/fluxo-1280.mp4)',
    );
    expect(md).toContain(
      '<img src="https://x/prints/360-01-lista.png" width="180"',
    );
    expect(md).toContain(
      '<img src="https://x/prints/1280-01-lista.png" width="420"',
    );
    expect(md).toContain('sintéticos');
  });

  it('mostra o motivo da reprovação e o fim da saída do teste que falhou', () => {
    const [celular, notebook] = resultado().larguras;
    const md = resumoMarkdown(
      resultado({
        testes: [
          {
            nome: 'Lint',
            comando: 'npm run lint',
            ok: false,
            segundos: 3,
            log: 'testes/lint.log',
            cauda: 'erro na linha 9',
          },
        ],
        larguras: [
          {
            ...celular,
            erroDoFluxo: 'botão sumiu',
            achados: ['pageerror: x'],
            transbordo: 40,
          },
          notebook,
        ],
      }),
      (arquivo) => arquivo,
    );
    expect(md).toContain('❌ REPROVADO');
    expect(md).toContain('erro na linha 9');
    expect(md).toContain('O fluxo quebrou: `botão sumiu`');
    expect(md).toContain('40 px a mais');
    expect(md).toContain('- `pageerror: x`');
  });

  it('avisa quando os testes não rodaram', () => {
    expect(resumoMarkdown(resultado({ testes: [] }), (a) => a)).toContain(
      '--sem-testes',
    );
  });
});

describe('blocoDoPr', () => {
  it('leva veredito, testes e larguras sem nenhum link nem HTML, e aponta o RESUMO.md publicado', () => {
    const md = blocoDoPr(resultado(), 'pr-7/feat-x-cadastro');
    expect(md.startsWith(MARCA_INICIO)).toBe(true);
    expect(md.endsWith(MARCA_FIM)).toBe(true);
    expect(md).toContain('✅ APROVADO');
    expect(md).toContain('| ✅ | Tipos | `npm run typecheck` | 12 s |');
    expect(md).toContain('- ✅ **360 px:** 1 print(s) e vídeo, sem achados.');
    expect(md).toContain('`pr-7/feat-x-cadastro/RESUMO.md`');
    expect(md).not.toMatch(/https?:\/\/|\]\(|<img/);
  });

  it('diz o que falhou em cada largura', () => {
    const [celular, notebook] = resultado().larguras;
    const md = blocoDoPr(
      resultado({
        larguras: [
          { ...celular, erroDoFluxo: 'botão sumiu', transbordo: 40 },
          { ...notebook, achados: ['pageerror: x'] },
        ],
      }),
      'pr-7/x',
    );
    expect(md).toContain('❌ REPROVADO');
    expect(md).toContain(
      'o fluxo quebrou (`botão sumiu`); a tela rola na horizontal (40 px a mais)',
    );
    expect(md).toContain(
      '- ❌ **1280 px:** 1 print(s) e vídeo; 1 achado(s) no navegador.',
    );
  });
});

describe('corpoComEvidencia', () => {
  const bloco = `${MARCA_INICIO}\nnovo\n${MARCA_FIM}`;

  it('acrescenta ao fim quando o corpo ainda não tem evidência', () => {
    expect(corpoComEvidencia('## O que muda\n\nx\n\n', bloco)).toBe(
      `## O que muda\n\nx\n\n${bloco}\n`,
    );
    expect(corpoComEvidencia('', bloco)).toBe(`${bloco}\n`);
  });

  it('troca só o bloco anterior e preserva o resto do corpo', () => {
    const corpo = `antes\n${MARCA_INICIO}\nvelho\n${MARCA_FIM}\ndepois`;
    expect(corpoComEvidencia(corpo, bloco)).toBe(`antes\n${bloco}\ndepois`);
  });
});

describe('cauda', () => {
  it('guarda as últimas linhas não vazias, sem cor de terminal', () => {
    expect(cauda('a\n\n\u001b[31mb\u001b[0m\nc\n', 2)).toBe('b\nc');
  });
});
