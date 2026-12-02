// Prismstorm Arena — drawing. Pure canvas vector art in a neon palette: no
// images, no fonts to load, everything is stroked polygons and glow. The
// HUD keeps the arcade contract on one screen: score across the top,
// lives as little prisms in the top-left corner, the wave number top-right,
// and a game-over panel with the final score.
import { FIELD, KIND, colorOf } from './world.js';

const INK = '#e8ecff';
const DIM = '#8b93b8';

export function render(ctx, world) {
  const { width: W, height: H } = FIELD;
  ctx.save();
  if (world.shake > 0.2) {
    const s = world.shake;
    ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
  }

  drawBackground(ctx, world);
  for (const pk of world.pickups) drawPickup(ctx, world, pk);
  for (const b of world.ebullets) drawEnemyBullet(ctx, b);
  for (const e of world.enemies) drawEnemy(ctx, world, e);
  if (world.player.alive && world.mode !== 'title') drawPlayer(ctx, world);
  for (const b of world.bullets) drawBullet(ctx, b);
  drawParticles(ctx, world);
  drawFloats(ctx, world);

  if (world.flash > 0) {
    ctx.fillStyle = `rgba(${world.flashColor},${(world.flash * 0.35).toFixed(3)})`;
    ctx.fillRect(-20, -20, W + 40, H + 40);
  }

  if (world.mode === 'title') drawTitle(ctx, world);
  else {
    drawHud(ctx, world);
    if (world.bannerT > 0 && world.mode === 'playing') drawBanner(ctx, world);
    if (world.mode === 'over') drawGameOver(ctx, world);
    if (world.paused) drawPaused(ctx);
  }
  ctx.restore();
}

function drawBackground(ctx, world) {
  const { width: W, height: H } = FIELD;
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#0a0a1f');
  grad.addColorStop(0.6, '#070713');
  grad.addColorStop(1, '#0d0718');
  ctx.fillStyle = grad;
  ctx.fillRect(-20, -20, W + 40, H + 40);

  // Faint arena grid.
  ctx.strokeStyle = 'rgba(90,100,180,0.13)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 64) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
  for (let y = 0; y <= H; y += 64) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
  ctx.stroke();

  // Arena border.
  ctx.strokeStyle = 'rgba(120,140,255,0.4)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, W - 2, H - 2);

  // Starfield.
  for (const s of world.stars) {
    const tw = 0.55 + 0.45 * Math.sin(world.time * (1 + s.layer * 0.6) + s.x);
    ctx.fillStyle = `rgba(200,210,255,${(0.16 + s.layer * 0.16) * tw})`;
    ctx.fillRect(s.x, s.y, s.size, s.size);
  }
}

function poly(ctx, points) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i][0], points[i][1]);
  ctx.closePath();
}

function regularPoints(cx, cy, r, sides, rot) {
  const pts = [];
  for (let i = 0; i < sides; i += 1) {
    const a = rot + (i / sides) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}

function neon(ctx, color, fillAlpha, lineWidth) {
  ctx.shadowColor = color;
  ctx.shadowBlur = 14;
  ctx.fillStyle = color;
  ctx.globalAlpha = fillAlpha;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
  ctx.shadowBlur = 0;
}

function drawPlayer(ctx, world) {
  const p = world.player;
  // Invulnerability blink: skip every other slice of time.
  if (p.invuln > 0 && Math.floor(world.time * 14) % 2 === 0) return;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.angle);

  // Engine flame, sized by thrust.
  const flame = 10 + p.thrust * 16 + Math.sin(world.time * 31) * 3;
  poly(ctx, [[-12, 6], [-12 - flame, 0], [-12, -6]]);
  ctx.fillStyle = '#ff9c3d';
  ctx.shadowColor = '#ff9c3d';
  ctx.shadowBlur = 12;
  ctx.fill();
  ctx.shadowBlur = 0;

  // The prism hull.
  poly(ctx, [[18, 0], [-10, 11], [-5, 0], [-10, -11]]);
  neon(ctx, '#ffd166', 0.9, 2);
  ctx.restore();

  // Cockpit spark.
  ctx.fillStyle = '#fff6d8';
  ctx.beginPath();
  ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
  ctx.fill();
}

function drawEnemy(ctx, world, e) {
  const color = colorOf(e.kind);
  ctx.save();
  ctx.translate(e.x, e.y);
  // Hit flash whitens the smaller enemies; the titan is too big to flash
  // white without washing out, so it answers a hit with a brighter core.
  const flash = e.hitT > 0;
  const drawColor = flash && e.kind !== KIND.TITAN ? '#ffffff' : color;

  if (e.kind === KIND.SHARD) {
    ctx.rotate(e.angle);
    poly(ctx, [[e.radius, 0], [-e.radius * 0.8, e.radius * 0.75], [-e.radius * 0.8, -e.radius * 0.75]]);
    neon(ctx, drawColor, 0.75, 2);
  } else if (e.kind === KIND.DART) {
    ctx.rotate(Math.atan2(e.vy, e.vx));
    poly(ctx, [[e.radius + 4, 0], [0, e.radius * 0.5], [-e.radius - 4, 0], [0, -e.radius * 0.5]]);
    neon(ctx, drawColor, 0.8, 2);
  } else if (e.kind === KIND.BLOOM) {
    ctx.rotate(e.angle);
    poly(ctx, regularPoints(0, 0, e.radius, 5, 0));
    neon(ctx, drawColor, 0.55, 2.5);
    poly(ctx, regularPoints(0, 0, e.radius * 0.55, 5, Math.PI / 5));
    neon(ctx, drawColor, 0.8, 1.5);
    // Hit pips.
    ctx.fillStyle = '#0a0a1f';
    for (let i = 0; i < e.maxHp - e.hp; i += 1) {
      ctx.beginPath();
      ctx.arc(-8 + i * 8, 0, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (e.kind === KIND.ORB) {
    ctx.beginPath();
    ctx.arc(0, 0, e.radius, 0, Math.PI * 2);
    neon(ctx, drawColor, 0.5, 2);
    ctx.rotate(e.angle * 1.7);
    ctx.strokeStyle = drawColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, e.radius * 0.58, 0.3, Math.PI * 1.4);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 3.4, 0, Math.PI * 2);
    ctx.fillStyle = '#fff';
    ctx.fill();
  } else if (e.kind === KIND.TITAN) {
    const pulse = 1 + Math.sin(world.time * 2.4) * 0.03;
    ctx.scale(pulse, pulse);
    ctx.rotate(e.angle * 0.4);
    poly(ctx, regularPoints(0, 0, e.radius, 6, 0));
    neon(ctx, drawColor, 0.4, 3);
    ctx.rotate(-e.angle * 0.9);
    poly(ctx, regularPoints(0, 0, e.radius * 0.62, 6, Math.PI / 6));
    neon(ctx, drawColor, 0.55, 2);
    // Core, brighter as it weakens and flashing on a hit.
    const coreR = 13 + Math.sin(world.time * 5) * 2;
    ctx.beginPath();
    ctx.arc(0, 0, coreR, 0, Math.PI * 2);
    ctx.fillStyle = flash ? '#ffffff' : e.hp < e.maxHp * 0.3 ? '#ff5d5d' : '#e9dcff';
    ctx.shadowColor = drawColor;
    ctx.shadowBlur = 22;
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  ctx.restore();
}

function drawBullet(ctx, b) {
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(Math.atan2(b.vy, b.vx));
  ctx.fillStyle = '#ffe97a';
  ctx.shadowColor = '#ffe97a';
  ctx.shadowBlur = 10;
  ctx.fillRect(-7, -2, 14, 4);
  ctx.restore();
}

function drawEnemyBullet(ctx, b) {
  ctx.fillStyle = '#ff6b81';
  ctx.shadowColor = '#ff6b81';
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffd9de';
  ctx.beginPath();
  ctx.arc(b.x, b.y, 2, 0, Math.PI * 2);
  ctx.fill();
}

function drawPickup(ctx, world, pk) {
  const bob = Math.sin(world.time * 4 + pk.x) * 3;
  const blink = pk.life < 2.5 && Math.floor(world.time * 8) % 2 === 0;
  if (blink) return;
  ctx.save();
  ctx.translate(pk.x, pk.y + bob);
  if (pk.type === 'life') {
    poly(ctx, [[10, 0], [0, 9], [-10, 0], [0, -9]]);
    neon(ctx, '#7dff9a', 0.85, 2);
  } else if (pk.type === 'rapid') {
    poly(ctx, regularPoints(0, 0, 10, 4, Math.PI / 4));
    neon(ctx, '#ffe97a', 0.85, 2);
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    neon(ctx, '#f052c8', 0.7, 2);
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#fff';
    ctx.fill();
  }
  ctx.restore();
}

function drawParticles(ctx, world) {
  for (const pt of world.parts) {
    const a = Math.max(0, pt.life / pt.maxLife);
    ctx.globalAlpha = a;
    ctx.fillStyle = pt.color;
    ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
  }
  ctx.globalAlpha = 1;
}

function drawFloats(ctx, world) {
  ctx.textAlign = 'center';
  ctx.font = '700 15px "Segoe UI", system-ui, sans-serif';
  for (const f of world.floats) {
    ctx.globalAlpha = Math.min(1, f.life * 1.6);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
}

function drawHud(ctx, world) {
  const { width: W } = FIELD;
  ctx.textBaseline = 'top';

  // Lives: little prisms in the top-left corner.
  for (let i = 0; i < world.lives; i += 1) {
    const x = 30 + i * 30;
    const y = 30;
    poly(ctx, [[x + 10, y], [x - 6, y + 7], [x - 2, y], [x - 6, y - 7]]);
    ctx.fillStyle = '#ffd166';
    ctx.shadowColor = '#ffd166';
    ctx.shadowBlur = 8;
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  ctx.textAlign = 'left';
  ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = DIM;
  ctx.fillText('LIVES', 20, 48);

  // Score across the top centre, with the combo multiplier beside it.
  ctx.textAlign = 'center';
  ctx.font = '800 30px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = INK;
  ctx.shadowColor = '#6f7cff';
  ctx.shadowBlur = 12;
  ctx.fillText(String(world.score).padStart(7, '0'), W / 2, 14);
  ctx.shadowBlur = 0;
  if (world.mult > 1) {
    ctx.font = '800 19px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#ffe97a';
    ctx.fillText(`×${world.mult} COMBO`, W / 2, 48);
    // Chain timer bar.
    const frac = Math.max(0, world.chainT / 2.5);
    ctx.fillStyle = 'rgba(255,233,122,0.25)';
    ctx.fillRect(W / 2 - 50, 72, 100, 4);
    ctx.fillStyle = '#ffe97a';
    ctx.fillRect(W / 2 - 50, 72, 100 * frac, 4);
  }
  if (world.player.rapid > 0) {
    ctx.font = '700 14px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#ffe97a';
    ctx.textAlign = 'left';
    ctx.fillText(`RAPID ${world.player.rapid.toFixed(0)}s`, 20, 70);
  }

  // Wave number, top-right.
  ctx.textAlign = 'right';
  ctx.font = '800 24px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = INK;
  ctx.fillText(`WAVE ${world.wave}`, W - 22, 16);
  ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = DIM;
  ctx.fillText(world.best > 0 ? `BEST ${world.best}` : '', W - 22, 46);

  // Boss health bar under the score.
  if (world.boss) {
    const bw = 420;
    const frac = Math.max(0, world.boss.hp / world.boss.maxHp);
    ctx.fillStyle = 'rgba(166,120,255,0.2)';
    ctx.fillRect(W / 2 - bw / 2, 84, bw, 8);
    ctx.fillStyle = '#a678ff';
    ctx.fillRect(W / 2 - bw / 2, 84, bw * frac, 8);
    ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#cdb4ff';
    ctx.fillText('PRISM TITAN', W / 2, 96);
  }
}

function drawBanner(ctx, world) {
  const { width: W, height: H } = FIELD;
  const a = Math.min(1, world.bannerT / 0.5, (2.2 - world.bannerT) / 0.4 + 0.2);
  ctx.globalAlpha = Math.max(0, Math.min(1, a));
  ctx.textAlign = 'center';
  ctx.font = '900 44px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = '#6f7cff';
  ctx.shadowBlur = 24;
  ctx.fillText(world.banner, W / 2, H / 2 - 120);
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 1;
}

function panel(ctx, w, h) {
  const { width: W, height: H } = FIELD;
  const x = (W - w) / 2;
  const y = (H - h) / 2;
  ctx.fillStyle = 'rgba(8,8,24,0.82)';
  ctx.strokeStyle = 'rgba(130,150,255,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.fill();
  ctx.stroke();
  return { x, y };
}

function drawTitle(ctx, world) {
  const { width: W, height: H } = FIELD;
  panel(ctx, 640, 430);
  ctx.textAlign = 'center';

  const grad = ctx.createLinearGradient(W / 2 - 260, 0, W / 2 + 260, 0);
  grad.addColorStop(0, '#39d5f0');
  grad.addColorStop(0.5, '#a678ff');
  grad.addColorStop(1, '#f052c8');
  ctx.font = '900 64px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = grad;
  ctx.shadowColor = '#a678ff';
  ctx.shadowBlur = 26;
  ctx.fillText('PRISMSTORM', W / 2, H / 2 - 168);
  ctx.shadowBlur = 0;
  ctx.font = '800 30px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#ffd166';
  ctx.fillText('A R E N A', W / 2, H / 2 - 96);

  ctx.font = '500 17px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = INK;
  ctx.fillText('Blast the geometry storm. Chain kills to raise your combo,', W / 2, H / 2 - 40);
  ctx.fillText('grab the drops, and bring down the Prism Titan every fifth wave.', W / 2, H / 2 - 14);

  ctx.font = '600 16px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = DIM;
  ctx.fillText('WASD / arrows — move        Mouse — aim        Click / Space — fire', W / 2, H / 2 + 34);
  ctx.fillText('P — pause        Survive the wave, top the score', W / 2, H / 2 + 60);

  if (Math.floor(world.time * 1.6) % 2 === 0) {
    ctx.font = '800 21px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#7dff9a';
    ctx.fillText('CLICK OR PRESS ENTER TO START', W / 2, H / 2 + 118);
  }
  if (world.best > 0) {
    ctx.font = '700 15px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#ffe97a';
    ctx.fillText(`BEST ${world.best}`, W / 2, H / 2 + 152);
  }
}

function drawGameOver(ctx, world) {
  const { width: W, height: H } = FIELD;
  panel(ctx, 520, 340);
  ctx.textAlign = 'center';
  ctx.font = '900 52px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#ff6b81';
  ctx.shadowColor = '#ff6b81';
  ctx.shadowBlur = 22;
  ctx.fillText('GAME OVER', W / 2, H / 2 - 128);
  ctx.shadowBlur = 0;

  ctx.font = '600 17px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = DIM;
  ctx.fillText('FINAL SCORE', W / 2, H / 2 - 52);
  ctx.font = '900 46px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = INK;
  ctx.fillText(String(world.score), W / 2, H / 2 - 28);

  ctx.font = '600 17px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = INK;
  ctx.fillText(`Reached wave ${world.wave} · ${world.kills} kills`, W / 2, H / 2 + 42);
  ctx.fillStyle = '#ffe97a';
  ctx.fillText(`Best ${world.best}`, W / 2, H / 2 + 68);

  if (Math.floor(world.time * 1.6) % 2 === 0) {
    ctx.font = '800 19px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#7dff9a';
    ctx.fillText('CLICK OR PRESS ENTER TO PLAY AGAIN', W / 2, H / 2 + 116);
  }
}

function drawPaused(ctx) {
  const { width: W, height: H } = FIELD;
  ctx.fillStyle = 'rgba(5,5,16,0.6)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.font = '900 40px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = INK;
  ctx.fillText('PAUSED', W / 2, H / 2 - 20);
}
