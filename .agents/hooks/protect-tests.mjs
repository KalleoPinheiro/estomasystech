import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function respond(decision, reason) {
  const out = reason ? { decision, reason } : { decision };
  process.stdout.write(`${JSON.stringify(out)}\n`);
  process.exit(0);
}

if (process.env.GATE_OWNER_EDIT === '1') {
  respond('allow');
}

let payload;
try {
  payload = JSON.parse(readFileSync(0, 'utf8'));
} catch {
  respond('deny', 'BLOQUEADO (regra 8): protect-tests.mjs não conseguiu ler a entrada JSON.');
}

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const workdir =
  typeof payload?.cwd === 'string' && payload.cwd.length > 0 ? payload.cwd : repoRoot;

const toolName = String(payload?.toolCall?.name ?? payload?.tool_name ?? '');
const args = payload?.toolCall?.args ?? payload?.tool_input ?? {};
const rawPath = String(args.Path ?? args.TargetFile ?? args.file_path ?? '');
const candidates = [
  path.posix.normalize(rawPath.split('\\').join('/')),
  path.resolve(workdir, rawPath).split('\\').join('/'),
];

const PROTECTED_DIR =
  /(^|\/)(tests|e2e|scripts\/gate|\.claude\/hooks|\.agents\/hooks|\.husky)\//;
const PROTECTED_EXACT = /(^|\/)(\.claude\/settings\.json|\.agents\/hooks\.json)$/;
const PROTECTED_CONFIG = /(^|\/)(vitest(\.[^/]+)?\.config\.mts|playwright(\.[^/]+)?\.config\.ts)$/;
const SELF_GATE = /(^|\/)\.agents\/hooks(\/|$)|(^|\/)\.agents\/hooks\.json$/;

const isProtected = candidates.some(
  (p) => PROTECTED_DIR.test(p) || PROTECTED_EXACT.test(p) || PROTECTED_CONFIG.test(p),
);

if (!isProtected) {
  respond('allow');
}

if (candidates.some((p) => SELF_GATE.test(p))) {
  respond(
    'deny',
    'BLOQUEADO (regra 8): alteração direta nos hooks do gate (.agents/hooks) exige aprovação manual (GATE_OWNER_EDIT=1).',
  );
}

const tsx = path.join(repoRoot, 'node_modules', '.bin', 'tsx');
const analyzer = path.join(repoRoot, 'scripts', 'gate', 'protect-tests-hook.ts');

if (!existsSync(tsx) || !existsSync(analyzer)) {
  respond(
    'deny',
    `BLOQUEADO (regra 8): o analisador de testes não pode rodar (tsx ou protect-tests-hook.ts ausente em '${repoRoot}'). Rode npm ci ou peça ao dono (GATE_OWNER_EDIT=1).`,
  );
}

const isWriteTool =
  toolName === 'write_file' || toolName === 'write_to_file' || toolName === 'Write';
const isAppend = args.Append === true || args.append === true;

let translated;
if (isWriteTool && isAppend) {
  translated = {
    tool_name: 'Edit',
    tool_input: {
      file_path: rawPath,
      old_string: '',
      new_string: String(args.Content ?? args.CodeContent ?? args.content ?? ''),
    },
  };
} else if (isWriteTool) {
  translated = {
    tool_name: 'Write',
    tool_input: {
      file_path: rawPath,
      content: String(args.Content ?? args.CodeContent ?? args.content ?? ''),
    },
  };
} else if (toolName === 'multi_replace_file_content' || toolName === 'MultiEdit') {
  const chunks = Array.isArray(args.ReplacementChunks)
    ? args.ReplacementChunks
    : Array.isArray(args.edits)
      ? args.edits
      : [];
  translated = {
    tool_name: 'MultiEdit',
    tool_input: {
      file_path: rawPath,
      edits: chunks.map((chunk) => ({
        old_string: String(chunk?.TargetContent ?? chunk?.old_string ?? ''),
        new_string: String(chunk?.ReplacementContent ?? chunk?.new_string ?? ''),
      })),
    },
  };
} else {
  translated = {
    tool_name: 'Edit',
    tool_input: {
      file_path: rawPath,
      old_string: String(args.Target ?? args.TargetContent ?? args.old_string ?? ''),
      new_string: String(args.Replacement ?? args.ReplacementContent ?? args.new_string ?? ''),
    },
  };
}

const result = spawnSync(tsx, [analyzer], {
  input: JSON.stringify(translated),
  cwd: workdir,
  encoding: 'utf8',
});

if (result.status === 0) {
  respond('allow');
}

const reason =
  (result.stderr || '').trim() ||
  `BLOQUEADO (regra 8): analisador de integridade de testes recusou a edição (exit ${result.status ?? 'unknown'}).`;
respond('deny', reason);
