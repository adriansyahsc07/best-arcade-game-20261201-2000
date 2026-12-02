// Prismstorm Arena — the screenshot scenes behind ?shot=start|play|boss|gameover.
// Each scene replays the real simulation from the world's seed with a fixed
// step and a scripted pilot, so the same seed always stages the same frame:
// the title idling, a mid-wave firefight, the wave-5 boss, and a game over
// earned by a pilot who charges in without shooting.
import { FIELD, STEP, beginWave, resetWorld, startGame, stepWorld } from './world.js';

/** The twin-stick pilot: keeps a fighting distance, aims with a little lead, fires. */
function pilotInput(world) {
  const p = world.player;
  let target = null;
  let bestD = Infinity;
  for (const e of world.enemies) {
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d < bestD) {
      bestD = d;
      target = e;
    }
  }
  // Dodge the nearest incoming enemy bullet when one is close.
  let dodgeX = 0;
  let dodgeY = 0;
  for (const b of world.ebullets) {
    const d = Math.hypot(b.x - p.x, b.y - p.y);
    if (d < 90) {
      dodgeX += (p.x - b.x) / Math.max(1, d);
      dodgeY += (p.y - b.y) / Math.max(1, d);
    }
  }
  if (target === null) {
    return { mx: dodgeX, my: dodgeY, aimX: p.x + 40, aimY: p.y - 200, fire: false };
  }
  const lead = Math.min(0.35, bestD / 900);
  const aimX = target.x + target.vx * lead;
  const aimY = target.y + target.vy * lead;
  // Hold roughly 250px from the target: close in when far, back off when near.
  const dx = target.x - p.x;
  const dy = target.y - p.y;
  const d = Math.max(1, bestD);
  const want = d > 300 ? 1 : d < 190 ? -0.8 : 0.15;
  let mx = (dx / d) * want + (-dy / d) * 0.45 + dodgeX * 1.4;
  let my = (dy / d) * want + (dx / d) * 0.45 + dodgeY * 1.4;
  const len = Math.hypot(mx, my);
  if (len > 1) {
    mx /= len;
    my /= len;
  }
  // Drift toward a pickup when one is near and nothing is closer.
  for (const pk of world.pickups) {
    if (Math.hypot(pk.x - p.x, pk.y - p.y) < 200 && bestD > 240) {
      mx = (pk.x - p.x) / 200;
      my = (pk.y - p.y) / 200;
    }
  }
  return { mx, my, aimX, aimY, fire: true };
}

/** A pilot who runs at the nearest enemy and never fires: earns a game over. */
function recklessInput(world) {
  const p = world.player;
  let target = null;
  let bestD = Infinity;
  for (const e of world.enemies) {
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d < bestD) {
      bestD = d;
      target = e;
    }
  }
  if (target === null) return { mx: 0, my: -1, aimX: p.x, aimY: 0, fire: false };
  const d = Math.max(1, bestD);
  return { mx: (target.x - p.x) / d, my: (target.y - p.y) / d, aimX: target.x, aimY: target.y, fire: false };
}

function run(world, seconds, pilot) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    stepWorld(world, pilot(world), STEP);
    if (world.mode === 'over') break;
  }
}

/**
 * Stage the named scene in `world`. Names: start, play, boss, gameover
 * (anything else is start). The world is left exactly as the frame should
 * be drawn; main.js renders it once and flags the page ready.
 */
export function stageShot(name, world) {
  if (name === 'play') {
    startGame(world);
    run(world, 11, pilotInput);
    // Guarantee a lively frame: if the pilot cleared the field, top it up.
    if (world.enemies.length < 3 && world.mode === 'playing') run(world, 3, pilotInput);
    return;
  }
  if (name === 'boss') {
    startGame(world);
    // Skip the early waves: clear the field and open the titan's wave.
    world.enemies = [];
    world.bullets = [];
    world.ebullets = [];
    world.spawnQueue = [];
    world.score = 12450;
    world.kills = 61;
    beginWave(world, 5);
    run(world, 6.5, pilotInput);
    return;
  }
  if (name === 'gameover') {
    startGame(world);
    // A real run first — some score on the board — then the pilot turns
    // reckless and charges in without firing until the prism falls.
    run(world, 9, pilotInput);
    run(world, 150, recklessInput);
    // Let the explosion settle so the panel reads cleanly.
    const idle = { mx: 0, my: 0, aimX: FIELD.width / 2, aimY: 0, fire: false };
    for (let i = 0; i < 40; i += 1) stepWorld(world, idle, STEP);
    return;
  }
  // start: the title screen, idled a few seconds so the starfield breathes.
  resetWorld(world);
  const idle = { mx: 0, my: 0, aimX: FIELD.width / 2, aimY: 0, fire: false };
  for (let i = 0; i < 180; i += 1) stepWorld(world, idle, STEP);
}
