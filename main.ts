// Prismstorm Arena — the hand-in program (Node 22, standard library only).
//
// The game itself is the static site in game/: plain files a desktop browser
// opens offline, no build step and no network. This program packages it for
// the judges. It copies game/ and screenshots/ from beside this file into
// $MAKEFUN_OUTPUT_DIR (which stands in for /output outside the grader) and
// writes dossier.json there — the summary of the entry the judge reads —
// using the vendored make.fun dossier library in vendor/makefun-game.ts.
//
// Run it the way the grader does:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play the game locally with `node serve.ts`, then http://localhost:8080.
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps for this competition, mirrored so a local run refuses
// exactly what the scorer would refuse: the dossier's text budget, at most
// four screenshots of at most 256 KiB each, and the game tree's file count,
// total bytes and longest path.
const CAPS: DossierCaps = {
  text_max_bytes: 163_840,
  screenshots: { max: 4, max_bytes: 262_144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1_000,
};

mkdirSync(outDir, { recursive: true });
cpSync(join(here, 'game'), join(outDir, 'game'), { recursive: true });
mkdirSync(join(outDir, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
}

try {
  const dossier = buildDossier(outDir, CAPS);
  writeFileSync(join(outDir, 'dossier.json'), dossier);
  console.log(`Prismstorm Arena: dossier.json written to ${outDir} (${dossier.length} bytes)`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at the first refusal; the scan below walks the same
  // ground and names every problem it finds, so one local run is enough to
  // fix them all. The grader never shows a run's output — this is for us.
  console.error(`Prismstorm Arena: dossier refused — ${err.message}`);
  for (const problem of scanForProblems(outDir)) console.error(`  - ${problem}`);
  process.exit(1);
}

/**
 * Every way the copied entry in `dir` breaks the caps, in plain words: the
 * game tree's entry count, byte total and over-long paths, a missing or
 * oversize index.html, and each screenshot's count, size and file type
 * (PNG or JPEG, by magic bytes). An empty result means the scan is happy;
 * buildDossier remains the authority.
 */
function scanForProblems(dir: string): string[] {
  const problems: string[] = [];
  const fmt = (v: number): string => v.toLocaleString('en-US');

  const gameDir = join(dir, 'game');
  if (!existsSync(gameDir)) {
    problems.push('game/ is missing (the static game, its index.html at its root)');
  } else {
    let entries = 0;
    let bytes = 0;
    let indexBytes = -1;
    const pending = [''];
    while (pending.length > 0) {
      const rel = pending.pop()!;
      let names: string[];
      try {
        names = readdirSync(rel === '' ? gameDir : join(gameDir, rel));
      } catch {
        problems.push(`game/${rel} cannot be read`);
        continue;
      }
      for (const name of names) {
        const path = rel === '' ? name : `${rel}/${name}`;
        if (Buffer.byteLength(path) > CAPS.game_path_max_bytes!) {
          problems.push(`game/${path} is a path over ${fmt(CAPS.game_path_max_bytes!)} bytes`);
        }
        entries += 1;
        const st = lstatSync(join(gameDir, path));
        if (st.isDirectory()) pending.push(path);
        else if (st.isFile()) {
          bytes += st.size;
          if (path === 'index.html') indexBytes = st.size;
        } else problems.push(`game/${path} is not a plain file or directory`);
      }
    }
    if (entries > CAPS.game_max_files!) problems.push(`game/ holds ${fmt(entries)} entries (max ${fmt(CAPS.game_max_files!)})`);
    if (bytes > CAPS.game_max_bytes!) problems.push(`game/ totals ${fmt(bytes)} bytes (max ${fmt(CAPS.game_max_bytes!)})`);
    if (indexBytes < 0) problems.push('game/index.html is missing (the page a browser opens)');
    else if (indexBytes > 1024 * 1024) problems.push(`game/index.html is ${fmt(indexBytes)} bytes (max ${fmt(1024 * 1024)})`);
  }

  const shotsDir = join(dir, 'screenshots');
  if (!existsSync(shotsDir)) {
    problems.push('screenshots/ is missing (3 or 4 PNG or JPEG renders of the game)');
  } else {
    const shots = readdirSync(shotsDir).filter((name) => !name.startsWith('.')).sort();
    if (shots.length === 0) problems.push('screenshots/ holds no image (the first by name is the cover)');
    if (shots.length > CAPS.screenshots!.max) {
      problems.push(`screenshots/ holds ${shots.length} files (max ${CAPS.screenshots!.max}): ${shots.join(', ')}`);
    }
    const pngMagic = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    for (const name of shots) {
      const path = join(shotsDir, name);
      const size = lstatSync(path).size;
      if (size > CAPS.screenshots!.max_bytes) {
        problems.push(`screenshots/${name} is ${fmt(size)} bytes (max ${fmt(CAPS.screenshots!.max_bytes)})`);
      }
      const head = Buffer.alloc(8);
      const fd = openSync(path, 'r');
      try {
        readSync(fd, head, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      const isPng = pngMagic.every((b, i) => head[i] === b);
      const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
      if (!isPng && !isJpeg) problems.push(`screenshots/${name} is neither a PNG nor a JPEG`);
    }
  }
  return problems;
}
