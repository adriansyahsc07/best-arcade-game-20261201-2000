// Prismstorm Arena — sound effects synthesized with WebAudio.
// No audio files: every blip is an oscillator with a short envelope, so the
// game stays fully offline and self-contained. The context is created lazily
// on the first user gesture (browsers refuse audio before one), and every
// call is a no-op until then — the screenshot scenes never make a sound.
let ctx = null;
let master = null;

export function unlockAudio() {
  if (ctx !== null) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0.16;
    master.connect(ctx.destination);
  } catch {
    ctx = null;
  }
}

function tone(freqFrom, freqTo, seconds, type, volume) {
  if (ctx === null || master === null) return;
  const t0 = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqFrom, t0);
  osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqTo), t0 + seconds);
  gain.gain.setValueAtTime(volume, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
  osc.connect(gain);
  gain.connect(master);
  osc.start(t0);
  osc.stop(t0 + seconds + 0.02);
}

function noiseBurst(seconds, volume) {
  if (ctx === null || master === null) return;
  const t0 = ctx.currentTime;
  const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(volume, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 900;
  src.connect(filter);
  filter.connect(gain);
  gain.connect(master);
  src.start(t0);
}

export const sfx = {
  shoot() { tone(880, 320, 0.07, 'square', 0.25); },
  enemyHit() { tone(300, 180, 0.05, 'triangle', 0.3); },
  explode(big) { noiseBurst(big ? 0.5 : 0.22, big ? 0.9 : 0.5); tone(big ? 160 : 220, 40, big ? 0.5 : 0.25, 'sawtooth', 0.35); },
  playerHit() { tone(420, 60, 0.4, 'sawtooth', 0.6); noiseBurst(0.3, 0.6); },
  pickup() { tone(620, 1240, 0.12, 'sine', 0.5); },
  wave() { tone(440, 440, 0.09, 'square', 0.3); setTimeout(() => tone(660, 660, 0.12, 'square', 0.3), 90); },
  gameOver() { tone(392, 392, 0.18, 'triangle', 0.5); setTimeout(() => tone(311, 311, 0.18, 'triangle', 0.5), 170); setTimeout(() => tone(262, 196, 0.4, 'triangle', 0.5), 340); },
};
