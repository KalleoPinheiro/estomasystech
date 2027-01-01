/**
 * Confere, antes do build, se a versão pedida ao Release deploy é a que o build vai anunciar (DEV-264).
 * O build soma ao `package.json` o maior nível dos changesets pendentes (ADR-066): um changeset que entra na
 * `main` depois do PR de release faz o build anunciar outra versão, e a fumaça só reprovaria depois do deploy.
 *
 * Uso: tsx scripts/release/conferir-versao-do-build.ts X.Y.Z   (sai 1 quando as versões divergem)
 */
import { readdirSync, readFileSync } from 'node:fs';
import { RELEASE_VERSION } from '../../next.config';
import { changesetBump } from '../../src/lib/release-version';

const pedida = process.argv[2];
if (!pedida) {
  console.error('uso: conferir-versao-do-build.ts X.Y.Z');
  process.exit(2);
}

if (RELEASE_VERSION !== pedida) {
  const sobem = readdirSync('.changeset')
    .filter((arquivo) => arquivo.endsWith('.md') && arquivo !== 'README.md')
    .filter((arquivo) => changesetBump(readFileSync(`.changeset/${arquivo}`, 'utf8')) !== null);
  console.log(
    `::error title=Changeset pendente na main::O build anunciaria a v${RELEASE_VERSION}, não a v${pedida}. Changesets que sobem a versão: ${sobem.join(', ') || 'nenhum'}. Prepare outra release com eles (npm run release:prepare) e dispare com a versão nova.`,
  );
  process.exit(1);
}
console.log(`O build anuncia a v${RELEASE_VERSION}, a versão pedida.`);
