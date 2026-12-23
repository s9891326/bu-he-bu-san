// 音效全部即時合成，不需要音檔。
let ctx;
let muted = localStorage.getItem('bhbs.mute') === '1';

export const isMuted = () => muted;
export function toggleMute() { muted = !muted; localStorage.setItem('bhbs.mute', muted ? '1' : '0'); return muted; }
export function unlock() { ctx ||= new AudioContext(); if (ctx.state === 'suspended') ctx.resume(); }

function tone(freq, at, len, { type = 'triangle', vol = 0.18, to } = {}) {
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + len + 0.02);
}

const FX = {
  tap: () => tone(520, 0, 0.07, { vol: 0.08 }),
  join: () => { tone(520, 0, 0.1); tone(780, 0.09, 0.14); },
  cover: () => { tone(1900, 0, 0.12, { type: 'sine', vol: 0.07 }); tone(180, 0, 0.09, { vol: 0.14 }); },
  lift: () => { tone(1500, 0, 0.5, { type: 'sine', vol: 0.08 }); tone(2230, 0, 0.4, { type: 'sine', vol: 0.05 }); },
  deal: () => { tone(330, 0, 0.1); tone(440, 0.08, 0.12); },
  hurry: () => tone(880, 0, 0.06, { type: 'square', vol: 0.05 }),
  match: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.1, 0.3)); tone(1319, 0.42, 0.6); tone(120, 0, 0.35, { to: 60, vol: 0.3 }); },
  miss: () => { tone(220, 0, 0.25, { type: 'sawtooth', to: 150, vol: 0.09 }); tone(160, 0.22, 0.5, { type: 'sawtooth', to: 80, vol: 0.1 }); },
  finish: () => [523, 523, 523, 698, 880, 784, 698, 880, 1047].forEach((f, i) => tone(f, i * 0.14, 0.32)),
};

export function play(name) { if (!muted && ctx?.state === 'running') FX[name](); }
