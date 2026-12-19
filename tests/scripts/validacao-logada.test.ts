import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { avaliar } from '../../scripts/validacao-logada/lib.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');

const paginaLimpa = (role: string, route = '/', width = 360) => ({
  role,
  width,
  route,
  status: 200,
  overflow: 0,
  h1: 'Título',
  final: route,
  problems: [],
  apiFail: [],
});

describe('Feature: validação logada em container efêmero (DEV-240, ADR-124)', () => {
  describe('Cenário: avaliar resultados', () => {
    const roles = ['admin', 'atendente', 'profissional'];

    it('Dado todos os papéis sem achados, Então aprova', () => {
      const results = roles.map((role) => paginaLimpa(role));
      expect(avaliar(results, roles)).toEqual({ bad: [], erros: [] });
    });

    it('Dado console/CSP, falha de API, overflow, status >= 400 ou redirecionamento, Então reprova', () => {
      const results = [
        { ...paginaLimpa('admin', '/a'), problems: ['[console.error] falha'] },
        { ...paginaLimpa('admin', '/b'), apiFail: ['GET /api/x 500'] },
        { ...paginaLimpa('atendente', '/c'), overflow: 12 },
        { ...paginaLimpa('profissional', '/d'), status: 404 },
        { ...paginaLimpa('admin', '/e'), final: '/login' },
      ];
      const { bad, erros } = avaliar(results, roles);
      expect(bad).toHaveLength(5);
      expect(erros).toEqual([]);
    });

    it('Dado lista vazia ou papel ausente, Então registra erro', () => {
      expect(avaliar([], roles).erros).toContain(
        'nenhuma página foi percorrida',
      );
      expect(avaliar([paginaLimpa('admin')], roles).erros).toEqual([
        'o papel atendente não percorreu nenhuma rota',
        'o papel profissional não percorreu nenhuma rota',
      ]);
    });
  });

  describe('Cenário: script run.mjs sem acoplamento com a Vercel', () => {
    const run = read('scripts/validacao-logada/run.mjs');

    it('Dado o script portado, Então não usa bypass da Vercel e mantém os 3 papéis e 4 larguras', () => {
      expect(run).not.toContain('VERCEL_AUTOMATION_BYPASS_SECRET');
      expect(run).not.toContain('x-vercel-protection-bypass');
      expect(run).toContain('admin@homologacao.invalid');
      expect(run).toContain('atendente@homologacao.invalid');
      expect(run).toContain('profissional@homologacao.invalid');
      expect(run).toContain('const WIDTHS = [360, 390, 768, 1280];');
    });
  });

  describe('Cenário: script container.sh sobe e limpa o ambiente efêmero', () => {
    const script = read('scripts/validacao-logada/container.sh');

    it('Dado o script do container, Então usa fail-fast, limpa volumes no EXIT, espera migrações e passa as mesmas chaves ao seed', () => {
      expect(script).toContain('set -euo pipefail');
      expect(script).toContain('trap cleanup EXIT');
      expect(script).toContain('docker compose -p "$PROJECT" down -v');
      expect(script).toContain('/api/health/ready');
      expect(script).toContain('"migrations":"ok"');
      expect(script).toContain('APP_ENV=development');
      expect(script).toContain('DATA_ENCRYPTION_KEY="${DATA_ENCRYPTION_KEY}"');
      expect(script).toContain('BLIND_INDEX_PEPPER="${BLIND_INDEX_PEPPER}"');
      expect(script).toContain('AUTH_SECRET="${AUTH_SECRET}"');
      expect(script).toContain('STAGING_SEED_PASSWORD="${SEED_PASSWORD}"');
      expect(script).toContain('npx tsx scripts/seed/run.ts');
      expect(script).toContain('node scripts/validacao-logada/run.mjs');
    });
  });

  describe('Cenário: workflow validacao-logada.yml', () => {
    const workflow = read('.github/workflows/validacao-logada.yml');

    it('Dado o workflow, Então só tem leitura, não usa segredos, roda o container efêmero e guarda o artefato', () => {
      expect(workflow).toMatch(/\npermissions:\n {2}contents: read\n/);
      expect(workflow).not.toContain('secrets.');
      expect(workflow).toContain('push:\n    branches: [main]');
      expect(workflow).toContain('pull_request:\n    branches: [main]');
      expect(workflow).toContain('workflow_dispatch:');
      expect(workflow).toContain('bash scripts/validacao-logada/container.sh');
      expect(workflow).toContain('name: validacao-logada');
      expect(workflow).toContain('path: qa-validacao-logada/');
    });
  });
});
