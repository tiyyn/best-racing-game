// main.ts — hand the Ember Coast Grand Prix entry in.
//
// Copies game/ and screenshots/ from this repository into the output
// directory (MAKEFUN_OUTPUT_DIR, or /output) and writes dossier.json with
// buildDossier from vendor/makefun-game.ts. Standard library only, no
// network, no timestamps, no randomness: two runs write the same bytes.

import { copyFileSync, lstatSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)));
const OUTPUT_DIR = resolve(process.env.MAKEFUN_OUTPUT_DIR || '/output');

const DOSSIER_CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/** Copy a directory tree in sorted order; refuse symlinks and special files. */
function copyTree(srcDir: string, destDir: string): void {
  mkdirSync(destDir, { recursive: true });
  const entries = readdirSync(srcDir).sort();
  for (const name of entries) {
    const src = join(srcDir, name);
    const dest = join(destDir, name);
    const stat = lstatSync(src);
    if (stat.isSymbolicLink() || (!stat.isFile() && !stat.isDirectory())) {
      throw new Error(`refusing non-regular entry: ${src}`);
    }
    if (stat.isDirectory()) {
      copyTree(src, dest);
    } else {
      copyFileSync(src, dest);
    }
  }
}

function main(): void {
  rmSync(OUTPUT_DIR, { recursive: true, force: true });
  mkdirSync(OUTPUT_DIR, { recursive: true });
  copyTree(join(REPO_ROOT, 'game'), join(OUTPUT_DIR, 'game'));
  copyTree(join(REPO_ROOT, 'screenshots'), join(OUTPUT_DIR, 'screenshots'));
  const dossier = buildDossier(OUTPUT_DIR, DOSSIER_CAPS);
  writeFileSync(join(OUTPUT_DIR, 'dossier.json'), dossier);
  // Self-check: building the dossier again from the same output must give
  // the same bytes, or the hand-in is not reproducible and must not ship.
  // (buildDossier returns bytes, so compare them byte for byte.)
  const again = buildDossier(OUTPUT_DIR, DOSSIER_CAPS);
  const same =
    dossier.length === again.length &&
    dossier.every((byte, i) => byte === again[i]);
  if (!same) {
    throw new Error('dossier is not reproducible: two builds differ');
  }
}

main();
