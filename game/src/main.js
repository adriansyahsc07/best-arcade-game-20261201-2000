// Prismstorm Arena — boot and the frame loop.
// Two ways in: a normal visit runs the live game (fixed-step simulation,
// rendered every animation frame), and a visit with ?shot=<scene>&seed=<n>
// stages one deterministic frame for the screenshots and flags the page
// ready once it is drawn. The canvas is a fixed 1280x800 logical field,
// scaled by CSS to fit the window without distortion.
import { FIELD, STEP, createWorld, startGame, stepWorld } from './world.js';
import { render } from './render.js';
import { createInput } from './input.js';
import { stageShot } from './shots.js';
import { unlockAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');

const params = new URLSearchParams(location.search);
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) && seedParam > 0 ? seedParam : Math.floor(Math.random() * 1e9) + 1;
const world = createWorld(seed);

function fitCanvas() {
  const scale = Math.min(window.innerWidth / FIELD.width, window.innerHeight / FIELD.height);
  canvas.width = FIELD.width;
  canvas.height = FIELD.height;
  canvas.style.width = `${Math.floor(FIELD.width * scale)}px`;
  canvas.style.height = `${Math.floor(FIELD.height * scale)}px`;
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

function toLogical(relX, relY) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (relX / rect.width) * FIELD.width,
    y: (relY / rect.height) * FIELD.height,
  };
}

const input = createInput(canvas, toLogical);

function announce() {
  if (status === null) return;
  if (world.mode === 'title') status.textContent = 'Prismstorm Arena — title screen. Press Enter or click to start.';
  else if (world.mode === 'over') status.textContent = `Game over. Final score ${world.score}, reached wave ${world.wave}.`;
  else status.textContent = `Wave ${world.wave}. Score ${world.score}. Lives ${world.lives}.`;
}

const shot = params.get('shot');
if (shot !== null) {
  stageShot(shot, world);
  render(ctx, world);
  announce();
  // Draw once more on the next frame so the staged scene is fully painted
  // before the page flags itself ready for the screenshot.
  requestAnimationFrame(() => {
    render(ctx, world);
    window.__shotReady = true;
    document.title = `Prismstorm Arena — shot ${shot} — mode ${world.mode} score ${world.score} wave ${world.wave}`;
  });
} else {
  let last = performance.now();
  let accumulator = 0;
  let announcedMode = '';
  function frame(now) {
    requestAnimationFrame(frame);
    let elapsed = (now - last) / 1000;
    last = now;
    if (elapsed > 0.25) elapsed = 0.25;
    accumulator += elapsed;

    if (input.consumeStart()) {
      unlockAudio();
      if (world.mode === 'title' || world.mode === 'over') startGame(world);
    }
    if (input.consumePause() && world.mode === 'playing') world.paused = !world.paused;

    while (accumulator >= STEP) {
      stepWorld(world, input, STEP);
      accumulator -= STEP;
    }
    render(ctx, world);
    if (world.mode !== announcedMode) {
      announcedMode = world.mode;
      announce();
    }
  }
  requestAnimationFrame(frame);
}
