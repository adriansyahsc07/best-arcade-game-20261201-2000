// Prismstorm Arena — the simulation. Everything about the game that is not
// drawing or device input lives here: the player prism, five enemy kinds,
// bullets both ways, particles, pickups, waves, the combo multiplier and the
// boss. The world advances in fixed steps and draws all of its randomness
// from one seeded generator, so a seed plus an input script always replays
// the same game — that is what makes the screenshot scenes deterministic.
import { makeRng, range, intRange, pick } from './rng.js';
import { sfx } from './audio.js';

export const FIELD = { width: 1280, height: 800 };
export const STEP = 1 / 60;

const PLAYER_SPEED = 330;
const PLAYER_RADIUS = 14;
const BULLET_SPEED = 760;
const FIRE_INTERVAL = 0.13;
const RAPID_INTERVAL = 0.06;
const CHAIN_WINDOW = 2.5;

export const KIND = {
  SHARD: 'shard',   // plain chaser triangle
  DART: 'dart',     // fast, lunges in bursts
  BLOOM: 'bloom',   // slow tank, splits into shards when it dies
  ORB: 'orb',       // weaves and spits aimed shots
  TITAN: 'titan',   // the wave-5 boss: radial bursts and shard spawns
};

const ENEMY_STATS = {
  shard: { radius: 13, hp: 1, speed: 108, score: 50 },
  dart: { radius: 11, hp: 1, speed: 158, score: 80 },
  bloom: { radius: 25, hp: 3, speed: 52, score: 120 },
  orb: { radius: 16, hp: 2, speed: 96, score: 100 },
  titan: { radius: 62, hp: 70, speed: 36, score: 1500 },
};

export function createWorld(seed) {
  const rng = makeRng(seed);
  const world = {
    rng,
    mode: 'title', // 'title' | 'playing' | 'over'
    paused: false,
    time: 0,
    score: 0,
    best: 0,
    lives: 3,
    wave: 0,
    kills: 0,
    chain: 0,
    chainT: 0,
    mult: 1,
    shake: 0,
    flash: 0,
    flashColor: '255,80,80',
    banner: '',
    bannerT: 0,
    clearT: 0,
    spawnQueue: [],
    spawnTimer: 0,
    boss: null,
    player: freshPlayer(),
    bullets: [],
    ebullets: [],
    enemies: [],
    parts: [],
    pickups: [],
    floats: [],
    stars: [],
  };
  // Three parallax star layers, fixed for the whole session.
  for (let layer = 0; layer < 3; layer += 1) {
    const count = [70, 46, 26][layer];
    for (let i = 0; i < count; i += 1) {
      world.stars.push({
        x: rng() * FIELD.width,
        y: rng() * FIELD.height,
        layer,
        size: layer + 1,
        drift: 6 + layer * 9,
      });
    }
  }
  return world;
}

function freshPlayer() {
  return {
    x: FIELD.width / 2,
    y: FIELD.height / 2 + 120,
    vx: 0,
    vy: 0,
    angle: -Math.PI / 2,
    fireCd: 0,
    invuln: 0,
    rapid: 0,
    alive: true,
    thrust: 0,
  };
}

export function resetWorld(world) {
  world.mode = 'title';
  world.paused = false;
  world.score = 0;
  world.lives = 3;
  world.wave = 0;
  world.kills = 0;
  world.chain = 0;
  world.chainT = 0;
  world.mult = 1;
  world.shake = 0;
  world.flash = 0;
  world.banner = '';
  world.bannerT = 0;
  world.clearT = 0;
  world.spawnQueue = [];
  world.boss = null;
  world.player = freshPlayer();
  world.bullets = [];
  world.ebullets = [];
  world.enemies = [];
  world.parts = [];
  world.pickups = [];
  world.floats = [];
}

export function startGame(world) {
  resetWorld(world);
  world.mode = 'playing';
  beginWave(world, 1);
}

/** Build the spawn queue for wave `n` and announce it. Boss waves are every fifth. */
export function beginWave(world, n) {
  world.wave = n;
  world.spawnQueue = [];
  world.spawnTimer = 0.9;
  world.clearT = 0;
  const rng = world.rng;
  if (n % 5 === 0) {
    world.banner = `WAVE ${n} — THE PRISM TITAN`;
    // A light escort trickle; the titan itself arrives with the banner.
    const escort = 4 + n / 5;
    for (let i = 0; i < escort; i += 1) world.spawnQueue.push(i % 3 === 2 ? KIND.DART : KIND.SHARD);
    spawnEnemy(world, KIND.TITAN);
  } else {
    world.banner = `WAVE ${n}`;
    const count = 5 + n * 3;
    for (let i = 0; i < count; i += 1) {
      const roll = rng();
      if (n >= 3 && roll < 0.16) world.spawnQueue.push(KIND.ORB);
      else if (n >= 2 && roll < 0.36) world.spawnQueue.push(KIND.BLOOM);
      else if (n >= 2 && roll < 0.62) world.spawnQueue.push(KIND.DART);
      else world.spawnQueue.push(KIND.SHARD);
    }
  }
  world.bannerT = 2.2;
  sfx.wave();
}

/** A point on a field edge at least 260px from the player, so nothing spawns on top of them. */
function spawnPoint(world) {
  const rng = world.rng;
  const p = world.player;
  for (let tries = 0; tries < 12; tries += 1) {
    const edge = intRange(rng, 0, 3);
    let x;
    let y;
    if (edge === 0) { x = range(rng, 30, FIELD.width - 30); y = 30; }
    else if (edge === 1) { x = range(rng, 30, FIELD.width - 30); y = FIELD.height - 30; }
    else if (edge === 2) { x = 30; y = range(rng, 30, FIELD.height - 30); }
    else { x = FIELD.width - 30; y = range(rng, 30, FIELD.height - 30); }
    if (Math.hypot(x - p.x, y - p.y) > 260) return { x, y };
  }
  return { x: 40, y: 40 };
}

export function spawnEnemy(world, kind, at) {
  const stats = ENEMY_STATS[kind];
  const pos = at ?? spawnPoint(world);
  const enemy = {
    kind,
    x: pos.x,
    y: pos.y,
    vx: 0,
    vy: 0,
    radius: stats.radius,
    hp: stats.hp + (kind === KIND.TITAN ? world.wave * 6 : 0),
    maxHp: stats.hp + (kind === KIND.TITAN ? world.wave * 6 : 0),
    speed: stats.speed + (kind === KIND.SHARD ? world.wave * 3 : 0),
    score: stats.score,
    angle: 0,
    spin: range(world.rng, -1.4, 1.4),
    phase: range(world.rng, 0, Math.PI * 2),
    lungeT: range(world.rng, 1.2, 2.4),
    lunging: 0,
    shotT: range(world.rng, 1.6, 2.8),
    burstT: 2.2,
    spawnT: 2.8,
    hitT: 0,
    age: 0,
  };
  world.enemies.push(enemy);
  if (kind === KIND.TITAN) world.boss = enemy;
  burst(world, pos.x, pos.y, colorOf(kind), 10, 130, 0.35, 2);
  return enemy;
}

export function colorOf(kind) {
  switch (kind) {
    case KIND.SHARD: return '#39d5f0';
    case KIND.DART: return '#f052c8';
    case KIND.BLOOM: return '#63e08a';
    case KIND.ORB: return '#ffa63d';
    case KIND.TITAN: return '#a678ff';
    default: return '#ffffff';
  }
}

/** Spawn `count` short-lived spark particles at a point. */
export function burst(world, x, y, color, count, speed, life, size) {
  for (let i = 0; i < count; i += 1) {
    if (world.parts.length > 420) return;
    const a = world.rng() * Math.PI * 2;
    const v = speed * (0.25 + world.rng() * 0.95);
    world.parts.push({
      x, y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      life: life * (0.5 + world.rng() * 0.8),
      maxLife: life,
      color,
      size: size * (0.6 + world.rng() * 0.8),
    });
  }
}

function addFloat(world, x, y, text, color) {
  world.floats.push({ x, y, text, color, life: 0.9 });
}

function dropPickup(world, x, y) {
  const roll = world.rng();
  let type = null;
  if (roll < 0.035 && world.lives < 5) type = 'life';
  else if (roll < 0.11) type = 'bomb';
  else if (roll < 0.2) type = 'rapid';
  if (type === null) return;
  world.pickups.push({ x, y, type, age: 0, life: 9 });
}

/** One fixed simulation step. `input` is {mx, my, aimX, aimY, fire}. */
export function stepWorld(world, input, dt) {
  world.time += dt;
  updateStars(world, dt);
  updateParticles(world, dt);
  updateFloats(world, dt);
  if (world.bannerT > 0) world.bannerT -= dt;
  if (world.shake > 0) world.shake = Math.max(0, world.shake - dt * 26);
  if (world.flash > 0) world.flash = Math.max(0, world.flash - dt * 1.6);

  if (world.mode !== 'playing' || world.paused) {
    // Title and game-over screens still drift their ambient sparks.
    if (world.mode === 'title' && world.rng() < 0.06) {
      burst(world, world.rng() * FIELD.width, world.rng() * FIELD.height, pick(world.rng, ['#39d5f0', '#a678ff', '#f052c8']), 1, 24, 1.4, 2);
    }
    return;
  }

  const p = world.player;
  if (p.invuln > 0) p.invuln -= dt;
  if (p.rapid > 0) p.rapid -= dt;
  if (p.fireCd > 0) p.fireCd -= dt;

  // Movement: snappy velocity with a little smoothing, clamped to the field.
  const ease = 1 - Math.pow(0.0001, dt);
  p.vx += (input.mx * PLAYER_SPEED - p.vx) * ease;
  p.vy += (input.my * PLAYER_SPEED - p.vy) * ease;
  p.x = clamp(p.x + p.vx * dt, PLAYER_RADIUS, FIELD.width - PLAYER_RADIUS);
  p.y = clamp(p.y + p.vy * dt, PLAYER_RADIUS, FIELD.height - PLAYER_RADIUS);
  p.thrust = Math.hypot(p.vx, p.vy) / PLAYER_SPEED;
  p.angle = Math.atan2(input.aimY - p.y, input.aimX - p.x);

  // Firing.
  if (input.fire && p.fireCd <= 0) {
    p.fireCd = p.rapid > 0 ? RAPID_INTERVAL : FIRE_INTERVAL;
    const nx = p.x + Math.cos(p.angle) * (PLAYER_RADIUS + 6);
    const ny = p.y + Math.sin(p.angle) * (PLAYER_RADIUS + 6);
    world.bullets.push({
      x: nx, y: ny,
      vx: Math.cos(p.angle) * BULLET_SPEED,
      vy: Math.sin(p.angle) * BULLET_SPEED,
      life: 0.9,
    });
    burst(world, nx, ny, '#ffe97a', 2, 90, 0.16, 2);
    sfx.shoot();
  }

  // Combo decay.
  if (world.chainT > 0) {
    world.chainT -= dt;
    if (world.chainT <= 0) {
      world.chain = 0;
      world.mult = 1;
    }
  }

  spawnFromQueue(world, dt);
  updateEnemies(world, dt);
  updateBullets(world, dt);
  updateEnemyBullets(world, dt);
  updatePickups(world, dt);
  collide(world);

  // Wave clear → a breath, then the next wave.
  if (world.spawnQueue.length === 0 && world.enemies.length === 0 && world.mode === 'playing') {
    world.clearT += dt;
    if (world.clearT > 1.6) beginWave(world, world.wave + 1);
  } else {
    world.clearT = 0;
  }
}

function spawnFromQueue(world, dt) {
  if (world.spawnQueue.length === 0 || world.bannerT > 1.2) return;
  world.spawnTimer -= dt;
  if (world.spawnTimer <= 0) {
    world.spawnTimer = Math.max(0.28, 0.75 - world.wave * 0.03);
    spawnEnemy(world, world.spawnQueue.shift());
  }
}

function updateEnemies(world, dt) {
  const p = world.player;
  for (const e of world.enemies) {
    e.age += dt;
    if (e.hitT > 0) e.hitT -= dt;
    e.angle += e.spin * dt;
    const dx = p.x - e.x;
    const dy = p.y - e.y;
    const dist = Math.max(1, Math.hypot(dx, dy));
    const ux = dx / dist;
    const uy = dy / dist;
    let speed = e.speed;

    if (e.kind === KIND.DART) {
      e.lungeT -= dt;
      if (e.lungeT <= 0 && e.lunging <= 0) {
        e.lunging = 0.34;
        e.lungeT = range(world.rng, 1.7, 2.6);
      }
      if (e.lunging > 0) {
        e.lunging -= dt;
        speed = 400;
      }
    } else if (e.kind === KIND.ORB) {
      // Weave side to side while closing in, and spit aimed shots.
      const sway = Math.sin(e.age * 3.1 + e.phase) * 0.75;
      const px = -uy * sway;
      const py = ux * sway;
      e.vx = (ux + px) * speed;
      e.vy = (uy + py) * speed;
      e.shotT -= dt;
      if (e.shotT <= 0 && world.wave >= 3 && dist < 560) {
        e.shotT = range(world.rng, 2.2, 3.1);
        world.ebullets.push({ x: e.x, y: e.y, vx: ux * 215, vy: uy * 215, life: 3.4, radius: 5 });
      }
    } else if (e.kind === KIND.TITAN) {
      speed = e.hp < e.maxHp * 0.3 ? e.speed * 1.7 : e.speed;
      e.burstT -= dt;
      if (e.burstT <= 0) {
        e.burstT = e.hp < e.maxHp * 0.3 ? 1.7 : 2.4;
        const n = 12;
        const offset = world.rng() * Math.PI;
        for (let i = 0; i < n; i += 1) {
          const a = offset + (i / n) * Math.PI * 2;
          world.ebullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 168, vy: Math.sin(a) * 168, life: 4.2, radius: 5 });
        }
        sfx.enemyHit();
      }
      e.spawnT -= dt;
      if (e.spawnT <= 0 && world.enemies.length < 9) {
        e.spawnT = 3.1;
        spawnEnemy(world, KIND.SHARD, { x: e.x + range(world.rng, -70, 70), y: e.y + range(world.rng, -70, 70) });
      }
    }

    if (e.kind !== KIND.ORB) {
      e.vx = ux * speed;
      e.vy = uy * speed;
    }
    e.x += e.vx * dt;
    e.y += e.vy * dt;
    e.x = clamp(e.x, e.radius, FIELD.width - e.radius);
    e.y = clamp(e.y, e.radius, FIELD.height - e.radius);
  }
  // Gentle separation so enemies do not stack into one blob.
  const list = world.enemies;
  for (let i = 0; i < list.length; i += 1) {
    for (let j = i + 1; j < list.length; j += 1) {
      const a = list[i];
      const b = list[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = a.radius + b.radius + 2;
      if (d > 0.01 && d < min) {
        const push = ((min - d) / d) * 0.5;
        a.x -= dx * push * 0.5;
        a.y -= dy * push * 0.5;
        b.x += dx * push * 0.5;
        b.y += dy * push * 0.5;
      }
    }
  }
}

function updateBullets(world, dt) {
  for (const b of world.bullets) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.life -= dt;
  }
  world.bullets = world.bullets.filter((b) => b.life > 0 && b.x > -20 && b.x < FIELD.width + 20 && b.y > -20 && b.y < FIELD.height + 20);
}

function updateEnemyBullets(world, dt) {
  for (const b of world.ebullets) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.life -= dt;
  }
  world.ebullets = world.ebullets.filter((b) => b.life > 0 && b.x > -20 && b.x < FIELD.width + 20 && b.y > -20 && b.y < FIELD.height + 20);
}

function updatePickups(world, dt) {
  const p = world.player;
  for (const pk of world.pickups) {
    pk.age += dt;
    pk.life -= dt;
    const d = Math.hypot(p.x - pk.x, p.y - pk.y);
    if (d < 130) {
      pk.x += ((p.x - pk.x) / Math.max(1, d)) * 260 * dt;
      pk.y += ((p.y - pk.y) / Math.max(1, d)) * 260 * dt;
    }
  }
  world.pickups = world.pickups.filter((pk) => pk.life > 0);
}

function updateParticles(world, dt) {
  for (const pt of world.parts) {
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vx *= Math.pow(0.12, dt);
    pt.vy *= Math.pow(0.12, dt);
    pt.life -= dt;
  }
  world.parts = world.parts.filter((pt) => pt.life > 0);
}

function updateFloats(world, dt) {
  for (const f of world.floats) {
    f.y -= 42 * dt;
    f.life -= dt;
  }
  world.floats = world.floats.filter((f) => f.life > 0);
}

function updateStars(world, dt) {
  for (const s of world.stars) {
    s.y += s.drift * dt;
    if (s.y > FIELD.height + 2) {
      s.y = -2;
      s.x = world.rng() * FIELD.width;
    }
  }
}

function collide(world) {
  const p = world.player;

  // Player bullets vs enemies.
  for (const b of world.bullets) {
    if (b.life <= 0) continue;
    for (const e of world.enemies) {
      if (e.hp <= 0) continue;
      if (Math.hypot(b.x - e.x, b.y - e.y) < e.radius + 3) {
        b.life = 0;
        e.hp -= 1;
        e.hitT = 0.09;
        burst(world, b.x, b.y, colorOf(e.kind), 3, 120, 0.25, 2);
        if (e.hp <= 0) killEnemy(world, e);
        else sfx.enemyHit();
        break;
      }
    }
  }
  world.bullets = world.bullets.filter((b) => b.life > 0);
  world.enemies = world.enemies.filter((e) => e.hp > 0);
  if (world.boss !== null && world.boss.hp <= 0) world.boss = null;

  if (!p.alive) return;

  // Enemy bullets vs player.
  if (p.invuln <= 0) {
    for (const b of world.ebullets) {
      if (Math.hypot(b.x - p.x, b.y - p.y) < PLAYER_RADIUS + b.radius - 2) {
        b.life = 0;
        hitPlayer(world);
        break;
      }
    }
    world.ebullets = world.ebullets.filter((b) => b.life > 0);
  }

  // Enemies vs player.
  if (p.invuln <= 0 && p.alive) {
    for (const e of world.enemies) {
      if (Math.hypot(e.x - p.x, e.y - p.y) < e.radius + PLAYER_RADIUS - 3) {
        if (e.kind !== KIND.TITAN) {
          e.hp = 0;
          burst(world, e.x, e.y, colorOf(e.kind), 14, 220, 0.5, 3);
        }
        hitPlayer(world);
        break;
      }
    }
    world.enemies = world.enemies.filter((e) => e.hp > 0);
    if (world.boss !== null && world.boss.hp <= 0) world.boss = null;
  }

  // Pickups vs player.
  for (const pk of world.pickups) {
    if (Math.hypot(pk.x - p.x, pk.y - p.y) < PLAYER_RADIUS + 15) {
      pk.life = 0;
      applyPickup(world, pk);
    }
  }
  world.pickups = world.pickups.filter((pk) => pk.life > 0);
}

function killEnemy(world, e) {
  world.kills += 1;
  world.chain += 1;
  world.chainT = CHAIN_WINDOW;
  world.mult = Math.min(8, 1 + Math.floor(world.chain / 6));
  const gained = e.score * world.mult;
  world.score += gained;
  addFloat(world, e.x, e.y - e.radius - 4, `+${gained}`, colorOf(e.kind));
  burst(world, e.x, e.y, colorOf(e.kind), e.kind === KIND.TITAN ? 90 : 16, e.kind === KIND.TITAN ? 340 : 240, 0.7, 3);
  sfx.explode(e.kind === KIND.TITAN);
  if (e.kind === KIND.BLOOM) {
    for (let i = 0; i < 3; i += 1) {
      const child = spawnEnemy(world, KIND.SHARD, { x: e.x + range(world.rng, -18, 18), y: e.y + range(world.rng, -18, 18) });
      child.hp = 1;
    }
  }
  if (e.kind === KIND.TITAN) {
    world.shake = 18;
    world.flash = 0.55;
    world.flashColor = '166,120,255';
    addFloat(world, e.x, e.y - 80, 'TITAN DOWN', '#a678ff');
  } else {
    dropPickup(world, e.x, e.y);
  }
}

function hitPlayer(world) {
  const p = world.player;
  world.lives -= 1;
  world.chain = 0;
  world.mult = 1;
  world.chainT = 0;
  world.shake = 13;
  world.flash = 0.5;
  world.flashColor = '255,80,80';
  burst(world, p.x, p.y, '#ffd166', 30, 300, 0.7, 3);
  sfx.playerHit();
  if (world.lives <= 0) {
    p.alive = false;
    world.mode = 'over';
    world.best = Math.max(world.best, world.score);
    burst(world, p.x, p.y, '#ffffff', 50, 380, 1, 3);
    sfx.gameOver();
  } else {
    p.invuln = 2;
  }
}

function applyPickup(world, pk) {
  sfx.pickup();
  if (pk.type === 'life') {
    world.lives = Math.min(5, world.lives + 1);
    addFloat(world, pk.x, pk.y - 16, '+1 LIFE', '#7dff9a');
  } else if (pk.type === 'rapid') {
    world.player.rapid = 6;
    addFloat(world, pk.x, pk.y - 16, 'RAPID FIRE', '#ffe97a');
  } else if (pk.type === 'bomb') {
    addFloat(world, pk.x, pk.y - 16, 'PRISM BOMB', '#f052c8');
    world.flash = 0.6;
    world.flashColor = '240,82,200';
    world.shake = 10;
    for (const e of world.enemies) {
      if (e.kind !== KIND.TITAN && e.hp > 0) {
        e.hp = 0;
        world.score += e.score;
        burst(world, e.x, e.y, colorOf(e.kind), 12, 240, 0.6, 3);
      }
    }
    world.enemies = world.enemies.filter((e) => e.hp > 0);
    world.ebullets = [];
    sfx.explode(true);
  }
  burst(world, pk.x, pk.y, '#ffffff', 10, 150, 0.4, 2);
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
