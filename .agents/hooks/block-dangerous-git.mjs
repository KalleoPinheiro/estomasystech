import { readFileSync } from 'node:fs';

function respond(decision, reason) {
  const out = reason ? { decision, reason } : { decision };
  process.stdout.write(`${JSON.stringify(out)}\n`);
  process.exit(0);
}

let payload;
try {
  payload = JSON.parse(readFileSync(0, 'utf8'));
} catch {
  respond(
    'deny',
    'BLOCKED: falha ao interpretar entrada do hook (JSON malformado). Bloqueando por segurança.',
  );
}

const command = String(
  payload?.toolCall?.args?.CommandLine ??
    payload?.toolCall?.args?.command ??
    payload?.tool_input?.command ??
    '',
);

const DANGEROUS_PATTERNS = [
  /push\s+.*--force/,
  /push\s+(?:.*\s)?-f(?:\s|$)/,
  /reset\s+.*--hard/,
  /clean\s+-f/,
  /branch\s+-D/,
  /checkout\s+(--\s+)?\./,
  /restore\s+(--\s+)?\./,
  /rm\s+-rf\s/,
  /no-verify/,
  /no-gpg-sign/,
];

for (const pattern of DANGEROUS_PATTERNS) {
  if (pattern.test(command)) {
    respond(
      'deny',
      `BLOCKED: comando bate com padrão destrutivo '${pattern.source}'. Confirme com o usuário antes de rodar isso manualmente.`,
    );
  }
}

respond('allow');
