// Guardian of the Grassland: game logic
// Levels 1–3 (Stage 1): offer food to creatures and map the 7 feeding links.
// Level 4: carry dead matter (detritus) to decomposers; nutrients return to the soil.
// Level 5 (Stage 2): remove a few / many / all of a species, watch the cascade, predict.
// The field is a <canvas> driven by a game loop: requestAnimationFrame → update(dt) → draw().
// Content (species, links, levels, notes) lives in data.js.

// ==================== 1. STATE ====================

let state;
function newState() {
  return {
    phase: 'menu',       // menu | intro | play | done
    level: 0,            // index into LEVELS
    score: 0, errors: 0, attempts: 0,
    built: [],           // confirmed links, e.g. "grass>rabbit"
    justBuilt: null,     // newest link (grow animation on the map)
    flash: null,         // wrong link shown briefly in red on the map
    decomposed: 0,       // Level 4 progress
    notes: [],           // unlocked science note ids (in unlock order)
    seenReversed: false,
    disturbance: null,   // Level 5: { sp, frac, sim, id }
    answered: false, predictionCorrect: false,
    startTime: 0, elapsed: 0,
    lastAction: Date.now(), remindStep: 0,   // idle reminders
    decompStrip: null,   // Level 4: the 5-step decomposition strip over the log
  };
}

let creatures = [];      // everything on the field (living + detritus)
let held = null;         // creature currently lifted by the player
let bubbles = [], floaters = [], sparks = [], minerals = [], clouds = [];
let hint = null;         // { sp, t }: pulsing ring around a species
let pointer = { x: 0, y: 0, inside: false, downX: 0, downY: 0, moved: false, pickedNow: false };
let nextId = 1, time = 0, timerId = null, soundOn = true, removing = null;

const canvas = document.getElementById('field');
const ctx = canvas.getContext('2d');
let W = 0, H = 0, DPR = 1, bg = null;

// ==================== 2. HELPERS ====================

const $ = (id) => document.getElementById(id);
const rand = (a, b) => a + Math.random() * (b - a);
const edgeKey = (food, eater) => food + '>' + eater;
const isValid = (food, eater) => VALID_EDGES.some((e) => e[0] === food && e[1] === eater);
const foodOf = (id) => VALID_EDGES.filter((e) => e[1] === id).map((e) => e[0]);   // what id eats
const eatersOf = (id) => VALID_EDGES.filter((e) => e[0] === id).map((e) => e[1]); // what eats id
const scale = () => Math.max(0.62, Math.min(1.15, W / 900));
const sizePx = (c) => (c.sp === 'detritus' ? SPECIES[c.src === 'leaves' ? 'grass' : c.src].size * 0.85 : SPECIES[c.sp].size) * scale();
const inStage2 = () => state.level === 4;
const activeSpecies = () => LEVELS.slice(0, state.level + 1).flatMap((l) => l.species);

function showFeedback(html, type) {
  const box = $('feedback');
  box.innerHTML = html;
  box.className = 'feedback ' + type;
  void box.offsetWidth;            // restart the CSS animation so repeats are visible
  box.classList.add('pop');
}
function setObjective(text) { $('objective').textContent = text; }
function formatTime(s) { return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }

function updateStats() {
  $('level').textContent = Math.min(state.level + 1, LEVELS.length) + '/' + LEVELS.length;
  $('score').textContent = state.score;
  $('links').textContent = state.built.length + '/' + VALID_EDGES.length;
  $('errors').textContent = state.errors;
  $('time').textContent = formatTime(state.elapsed);
  updateProgress();
}

// ==================== 3. SOUND (Web Audio, no files) ====================

let audioCtx = null;
function beep(freq, dur, type = 'sine', vol = 0.07) {
  if (!soundOn) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
    osc.type = type; osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(); osc.stop(audioCtx.currentTime + dur);
  } catch (e) { /* no audio: ignore */ }
}
const sfx = {
  lift:  () => { beep(660, 0.08); setTimeout(() => beep(880, 0.08), 70); },
  good:  () => { beep(523, 0.12); setTimeout(() => beep(784, 0.2), 110); },
  bad:   () => beep(160, 0.25, 'sawtooth', 0.04),
  note:  () => { beep(988, 0.08, 'triangle', 0.05); setTimeout(() => beep(1319, 0.12, 'triangle', 0.05), 90); },
  level: () => [523, 659, 784].forEach((f, i) => setTimeout(() => beep(f, 0.18), i * 120)),
  win:   () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, 0.22), i * 140)),
};

// ==================== 4. IN-PLAY TEACHING: notes, energy pyramid, reminders ====================

const ENERGY = [10000, 1000, 100, 10];                 // kJ per trophic level (10% law)
const kJ = (n) => n.toLocaleString('en-IN') + ' kJ';

function toast(kicker, title, text, cls) {
  const t = document.createElement('div');
  t.className = 'toast ' + (cls || '');
  t.innerHTML = `<small>${kicker}</small><span class="tt">${title}</span>${text}`;
  const close = () => { t.classList.add('out'); setTimeout(() => t.remove(), 350); };
  t.addEventListener('click', close);
  const box = $('toasts');
  box.appendChild(t);
  while (box.children.length > 2) box.firstChild.remove();   // keep at most 2 on screen (don't cover the field)
  setTimeout(close, cls === 'remind' ? 7000 : 8000);
}

// Short science notes pop up at the moment the idea happens in the game
function unlockNote(id) {
  if (!id || state.notes.includes(id)) return;
  state.notes.push(id);
  toast('Science note', NOTES[id].title, NOTES[id].short);
  sfx.note();
}

// Live energy pyramid: a level lights up once a mapped link involves it
function renderPyramid() {
  const lit = new Set();
  state.built.forEach((k) => k.split('>').forEach((sp) => lit.add(SPECIES[sp].level)));
  [0, 1, 2, 3].forEach((l) => $('tier' + l).classList.toggle('lit', lit.has(l)));
  $('tierx').classList.toggle('lit', state.decomposed > 0);
}

// Every meal: pulse the two levels, show the heat loss and the actual numbers
function pulseEnergy(food, eater) {
  const fl = SPECIES[food].level, el = SPECIES[eater].level;
  renderPyramid();
  [fl, el].forEach((l) => {
    const t = $('tier' + l);
    t.classList.remove('pulse'); void t.offsetWidth; t.classList.add('pulse');
    setTimeout(() => t.classList.remove('pulse'), 700);
  });
  const loss = $('loss' + Math.min(fl, 2));
  loss.classList.remove('show'); void loss.offsetWidth; loss.classList.add('show');
  setTimeout(() => loss.classList.remove('show'), 1800);
  $('pyramidNote').innerHTML = `<b>${SPECIES[food].name} → ${SPECIES[eater].name}:</b> of about ${kJ(ENERGY[fl])} stored at the ${SPECIES[food].name.toLowerCase()}'s level, only about <b>${kJ(ENERGY[fl] / 10)}</b> reaches the next level. The other 90% is used for life processes and lost as heat.`;
}

// ---- Reminders: if the player is idle, hints get stronger step by step ----
// 1st: what the level is about and the goal. 2nd: circle the right creature. 3rd+: the exact move.
function markAction() { state.lastAction = Date.now(); state.remindStep = 0; }

function checkIdle() {
  if (state.phase !== 'play' || held) return;
  if (!$('removeModal').hidden || !$('winScreen').hidden || !$('howScreen').hidden) return;
  const wait = 6000 + state.remindStep * 8000;            // 6 s, then every 8 s more
  if (Date.now() - state.lastAction < wait) return;
  remind(Math.min(state.remindStep, 2));
  state.remindStep++;
}

function remind(step) {
  const i = state.level, L = LEVELS[i];
  const head = `Level ${i + 1} of ${LEVELS.length} · ${L.title}`;
  let text;
  if (i <= 2) {
    const missing = L.links.find((k) => !state.built.includes(k));
    if (!missing) return;
    const [food, eater] = missing.split('>');
    const done = L.links.length - L.links.filter((k) => !state.built.includes(k)).length;
    if (step === 0) text = `${L.objective}: ${done}/${L.links.length} found. Lift a creature and drop it on the one you think eats it.`;
    else if (step === 1) { hint = { sp: eater, t: 5 }; text = `The circled <b>${SPECIES[eater].name}</b> is hungry. Which creature on the field does it eat?`; }
    else { hint = { sp: food, t: 5 }; text = `Lift a <b>${SPECIES[food].name}</b> (circled) and drop it on the <b>${SPECIES[eater].name}</b>.`; }
  } else if (i === 3) {
    if (step === 0) text = `Recycle dead matter: ${Math.min(state.decomposed, DETRITUS_TO_CLEAR)}/${DETRITUS_TO_CLEAR} done. Who breaks down the dead?`;
    else { hint = { sp: 'detritus', t: 5 }; text = 'Drag the circled brown <b>dead matter</b> onto the <b>Fungi &amp; Bacteria</b> on the fallen log (bottom right).'; }
  } else {
    if (state.answered) text = 'Press <b>View Guardian Report</b> in the Ecosystem Monitor to finish.';
    else if (!$('question').hidden) text = 'Answer the <b>prediction question</b> in the Ecosystem Monitor: what happens after all the Snakes are gone?';
    else if (step === 0) text = 'Remove creatures to see how the web reacts. Your goal: remove <b>ALL the Snakes</b>, then predict what happens.';
    else { hint = { sp: 'snake', t: 5 }; text = 'Tap any circled <b>Snake</b>, then choose <b>Remove all</b>.'; }
  }
  toast('Reminder · what to do now', head, text, 'remind');
  beep(740, 0.08, 'triangle', 0.04);
}

// Level progress bar under the objective
function updateProgress() {
  const i = state.level, L = LEVELS[i];
  let p = 0;
  if (state.phase === 'menu') p = 0;
  else if (state.phase === 'done') p = 1;
  else if (i <= 2) p = L.links.filter((k) => state.built.includes(k)).length / L.links.length;
  else if (i === 3) p = Math.min(state.decomposed, DETRITUS_TO_CLEAR) / DETRITUS_TO_CLEAR;
  else p = state.answered ? 1 : (state.disturbance && state.disturbance.sp === 'snake' && state.disturbance.frac === 1 ? 0.6 : 0.2);
  $('progressFill').style.width = Math.round(p * 100) + '%';
}

// ==================== 5. IMAGES (SVG drawings from art.js, drawn on the canvas) ====================

const IMG = {};
LIVING.forEach((sp) => {
  const svg = ART[sp].replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ');
  IMG[sp] = new Image();
  IMG[sp].src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
});

// ==================== 6. CREATURES ====================

function randomIn(sp) { const z = ZONES[sp]; return { x: rand(z.x[0], z.x[1]), y: rand(z.y[0], z.y[1]) }; }
function clampToZone(sp, x, y) {
  const z = ZONES[sp];
  return { x: Math.min(z.x[1], Math.max(z.x[0], x)), y: Math.min(z.y[1], Math.max(z.y[0], y)) };
}

function makeCreature(sp, arriving, src) {
  const p = randomIn(sp);
  return {
    id: nextId++, sp, src, x: p.x, y: p.y, tx: p.x, ty: p.y, dir: Math.random() < 0.5 ? 1 : -1,
    alpha: arriving ? 0 : 1, state: arriving ? 'arriving' : 'roam', beam: 0,
    wait: rand(0, 2), phase: rand(0, 6.28), moving: false, glow: 0, timer: 0, eater: null,
    orbit: sp === 'eagle' ? { cx: rand(0.28, 0.72), cy: rand(0.14, 0.2), r: rand(0.1, 0.18), a: rand(0, 6.28), w: (Math.random() < 0.5 ? -1 : 1) * rand(0.25, 0.4) } : null,
  };
}

// A new species descends into the field on beams of light
function introduceSpecies(sp) {
  for (let i = 0; i < SPECIES[sp].base; i++) {
    const c = makeCreature(sp, true);
    c.beam = 1.6;
    creatures.push(c);
  }
}

// Dead matter appears where an organism died
function addDetritus(src, quiet) {
  const c = makeCreature('detritus', true, src);
  creatures.push(c);
  return c;
}

const present = (sp) => creatures.filter((c) => c.sp === sp && !['leaving', 'fading', 'decomposing'].includes(c.state));

function setPopulation(sp, target) {
  const list = present(sp);
  if (target > list.length) for (let i = list.length; i < target; i++) creatures.push(makeCreature(sp, true));
  else list.slice(0, list.length - target).forEach((c) => { c.state = 'fading'; });
}

// ==================== 7. GAME LOOP: UPDATE ====================

function update(dt) {
  time += dt;
  clouds.forEach((c) => { c.x += c.v * dt; if (c.x > 1.2) c.x = -0.2; });

  creatures.forEach((c) => {
    c.glow = Math.max(0, c.glow - dt);
    c.beam = Math.max(0, c.beam - dt);
    switch (c.state) {
      case 'held':     c.x = pointer.x; c.y = pointer.y; break;
      case 'roam':     roam(c, dt); break;
      case 'arriving': c.alpha = Math.min(1, c.alpha + dt * 1.2); if (c.alpha >= 1) c.state = 'roam'; roam(c, dt); break;
      case 'dropping':
        c.x += (c.tx - c.x) * Math.min(1, dt * 6);
        c.y += (c.ty - c.y) * Math.min(1, dt * 6);
        if (Math.abs(c.ty - c.y) < 0.003 && Math.abs(c.tx - c.x) < 0.003) c.state = 'roam';
        break;
      case 'eaten': {                 // pulled into the consumer as energy
        const e = creatures.find((k) => k.id === c.eater);
        if (e) { c.x += (e.x - c.x) * Math.min(1, dt * 7); c.y += (e.y - c.y) * Math.min(1, dt * 7); }
        c.alpha -= dt * 2.2;
        if (c.alpha <= 0) { c.alpha = 0; c.state = 'gone'; c.timer = 1.4; }
        break;
      }
      case 'gone':                    // respawn so populations stay steady while mapping links
        c.timer -= dt;
        if (c.timer <= 0) { const p = randomIn(c.sp); Object.assign(c, { x: p.x, y: p.y, tx: p.x, ty: p.y, state: 'arriving' }); }
        break;
      case 'decomposing': {           // broken down slowly by the decomposers
        const e = creatures.find((k) => k.id === c.eater);
        if (e) { c.x += (e.x - c.x) * Math.min(1, dt * 2); c.y += (e.y - 0.03 - c.y) * Math.min(1, dt * 2); }
        c.alpha -= dt * 0.42;
        if (c.alpha <= 0) c.dead = true;
        break;
      }
      case 'leaving':  c.y -= dt * 0.35; c.alpha -= dt * 0.8; if (c.alpha <= 0) c.dead = true; break;
      case 'fading':   c.alpha -= dt * 0.7; if (c.alpha <= 0) c.dead = true; break;
    }
  });
  creatures = creatures.filter((c) => !c.dead);

  // minerals travel from the decomposers to grass roots along an arc
  minerals.forEach((m) => {
    m.p += dt / m.dur;
    if (m.p >= 1) { const g = creatures.find((k) => k.id === m.target); if (g) g.glow = 1.2; }
  });
  minerals = minerals.filter((m) => m.p < 1);

  bubbles.forEach((b) => { b.t -= dt; });
  bubbles = bubbles.filter((b) => b.t > 0);
  floaters.forEach((f) => { f.t -= dt; f.y -= 26 * dt; });
  floaters = floaters.filter((f) => f.t > 0);
  // glowing light trail behind a carried creature
  if (held && Math.random() < 0.6) {
    sparks.push({ x: held.x * W + rand(-8, 8), y: held.y * H + rand(-8, 8), vx: rand(-15, 15), vy: rand(-25, -5), t: rand(0.3, 0.6), color: '#ffe9a6', g: 0 });
  }
  sparks.forEach((s) => { s.t -= dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vy += (s.g === undefined ? 40 : s.g) * dt; });
  sparks = sparks.filter((s) => s.t > 0);
  if (hint) { hint.t -= dt; if (hint.t <= 0) hint = null; }
}

function roam(c, dt) {
  if (c.sp === 'eagle') {
    const o = c.orbit;
    o.a += o.w * dt;
    const nx = o.cx + o.r * Math.cos(o.a), ny = o.cy + o.r * 0.45 * Math.sin(o.a);
    c.dir = nx > c.x ? 1 : -1;
    c.x += (nx - c.x) * Math.min(1, dt * 2);
    c.y += (ny - c.y) * Math.min(1, dt * 2);
    return;
  }
  const speed = SPECIES[c.sp].speed;
  if (speed === 0) return;                    // grass, decomposers and detritus stay put
  if (c.wait > 0) { c.wait -= dt; c.moving = false; return; }
  const dx = c.tx - c.x, dy = c.ty - c.y, d = Math.hypot(dx, dy);
  if (d < 0.005) {
    c.wait = rand(0.6, 2.6);
    const t = clampToZone(c.sp, c.x + rand(-0.15, 0.15), c.y + rand(-0.08, 0.08));
    c.tx = t.x; c.ty = t.y; c.moving = false;
    return;
  }
  const step = Math.min(d, speed * dt);
  c.x += (dx / d) * step; c.y += (dy / d) * step;
  c.dir = dx >= 0 ? 1 : -1; c.moving = true; c.phase += dt;
}

// ==================== 8. GAME LOOP: DRAW ====================

function resize() {
  const rect = canvas.getBoundingClientRect();
  DPR = window.devicePixelRatio || 1;
  W = rect.width; H = rect.height;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  bg = buildBackground();
  // foreground grass blades that sway in front of everything (depth)
  fgBlades = [];
  for (let x = 0; x < W; x += 9) fgBlades.push({ x: x + rand(-3, 3), h: rand(10, 26), ph: rand(0, 6.28), c: Math.random() < 0.5 ? '#3f6b28' : '#4f7d31' });
  drawMapLines();
}
let fgBlades = [];

function drawSunRays() {
  ctx.save();
  ctx.translate(W * 0.88, H * 0.1);
  ctx.rotate(time * 0.04);
  ctx.fillStyle = 'rgba(255,244,200,.04)';
  for (let i = 0; i < 12; i++) {
    ctx.rotate(Math.PI / 6);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-9, H * 0.4); ctx.lineTo(9, H * 0.4); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

function drawForeground() {
  ctx.lineWidth = 2; ctx.lineCap = 'round';
  fgBlades.forEach((b) => {
    const sway = Math.sin(time * 1.6 + b.ph) * 4;
    ctx.strokeStyle = b.c;
    ctx.beginPath(); ctx.moveTo(b.x, H + 2); ctx.quadraticCurveTo(b.x + sway * 0.4, H - b.h * 0.5, b.x + sway, H - b.h); ctx.stroke();
  });
}

// Level 4: five decomposition steps light up one after another above the log
const DECOMP_CAPTIONS = [
  'Detritivores like earthworms break it into small pieces',
  'Water-soluble nutrients seep down into the soil',
  'Bacterial and fungal enzymes break it into simple substances',
  'Dark, nutrient-rich humus forms (it decays very slowly)',
  'Humus breaks down, releasing minerals for plant roots',
];
function drawDecompStrip() {
  const s = state.decompStrip;
  if (!s) return;
  const el = time - s.t0;
  if (el > 3.6) { state.decompStrip = null; return; }
  const chipW = Math.min(104, (W - 20) / 5 - 4), gap = 4, total = 5 * chipW + 4 * gap;
  const x0 = Math.max(6, Math.min(W - total - 6, s.x * W - total / 2)), y0 = Math.max(8, s.y * H - 128);
  const current = Math.min(4, Math.floor(Math.max(0, el - 0.3) / 0.5));
  ctx.globalAlpha = Math.min(1, (3.6 - el) * 2);
  ctx.fillStyle = 'rgba(14,23,18,.9)'; roundRect(ctx, x0 - 6, y0 - 6, total + 12, 60, 10); ctx.fill();
  ctx.font = '700 10.5px Segoe UI, sans-serif'; ctx.textAlign = 'center';
  DECOMP_STEPS.forEach((step, i) => {
    const on = el > 0.3 + i * 0.5, x = x0 + i * (chipW + gap);
    ctx.fillStyle = on ? (i === current ? '#e5b84b' : '#7a6337') : '#2c4334';
    roundRect(ctx, x, y0, chipW, 22, 6); ctx.fill();
    ctx.fillStyle = on ? '#1b1405' : '#9db3a4';
    ctx.fillText(`${i + 1}. ${step}`, x + chipW / 2, y0 + 15);
  });
  ctx.fillStyle = '#e6eee7'; ctx.font = '600 11.5px Segoe UI, sans-serif';
  ctx.fillText(DECOMP_CAPTIONS[current], x0 + total / 2, y0 + 42);
  ctx.globalAlpha = 1;
}

// Static scenery is painted once into an off-screen canvas
function buildBackground() {
  const off = document.createElement('canvas');
  off.width = canvas.width; off.height = canvas.height;
  const g = off.getContext('2d');
  g.scale(DPR, DPR);

  const sky = g.createLinearGradient(0, 0, 0, H * 0.46);
  sky.addColorStop(0, '#7fb2d9'); sky.addColorStop(1, '#dcedf2');
  g.fillStyle = sky; g.fillRect(0, 0, W, H * 0.5);

  const sun = g.createRadialGradient(W * 0.88, H * 0.1, 0, W * 0.88, H * 0.1, H * 0.14);
  sun.addColorStop(0, 'rgba(255,246,210,1)'); sun.addColorStop(0.3, 'rgba(255,236,170,.9)'); sun.addColorStop(1, 'rgba(255,236,170,0)');
  g.fillStyle = sun; g.fillRect(0, 0, W, H * 0.3);

  g.fillStyle = '#a3bf8e';
  g.beginPath(); g.moveTo(0, H * 0.42);
  g.bezierCurveTo(W * 0.2, H * 0.32, W * 0.35, H * 0.44, W * 0.55, H * 0.37);
  g.bezierCurveTo(W * 0.75, H * 0.31, W * 0.9, H * 0.41, W, H * 0.37);
  g.lineTo(W, H); g.lineTo(0, H); g.fill();

  [[0.1, 0.45, 1], [0.64, 0.44, 0.8], [0.93, 0.455, 0.6]].forEach(([tx, ty, s]) => {
    g.fillStyle = '#4c6a3c';
    g.fillRect(W * tx - 2 * s, H * ty - 38 * s, 4 * s, 38 * s);
    g.beginPath(); g.ellipse(W * tx, H * ty - 42 * s, 42 * s, 10 * s, 0, 0, Math.PI * 2); g.fill();
  });

  const ground = g.createLinearGradient(0, H * 0.44, 0, H);
  ground.addColorStop(0, '#93b35e'); ground.addColorStop(1, '#5a7f34');
  g.fillStyle = ground;
  g.beginPath(); g.moveTo(0, H * 0.47);
  g.bezierCurveTo(W * 0.3, H * 0.43, W * 0.6, H * 0.49, W, H * 0.45);
  g.lineTo(W, H); g.lineTo(0, H); g.fill();

  g.fillStyle = '#4f86a8';
  g.beginPath(); g.ellipse(W * 0.17, H * 0.71, W * 0.13, H * 0.055, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 2;
  g.beginPath(); g.ellipse(W * 0.15, H * 0.70, W * 0.07, H * 0.02, 0, 0, Math.PI * 2); g.stroke();

  g.fillStyle = '#6b4a2f';
  roundRect(g, W * 0.81, H * 0.9, W * 0.16, H * 0.045, 10); g.fill();
  g.fillStyle = '#8b6744';
  g.beginPath(); g.ellipse(W * 0.81, H * 0.9 + H * 0.0225, 7, H * 0.0225, 0, 0, Math.PI * 2); g.fill();

  let seed = 7;
  const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  g.strokeStyle = 'rgba(60,90,30,.45)'; g.lineWidth = 1.5;
  for (let i = 0; i < 160; i++) {
    const x = rnd() * W, y = H * (0.5 + rnd() * 0.5), h = 6 + rnd() * 10;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x - 2, y - h); g.moveTo(x, y); g.lineTo(x + 3, y - h * 0.8); g.stroke();
  }
  return off;
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
  g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
  g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y);
  g.closePath();
}

function draw() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);
  if (bg) ctx.drawImage(bg, 0, 0, W, H);
  drawSunRays();

  ctx.fillStyle = 'rgba(255,255,255,.8)';
  clouds.forEach((c) => {
    const x = c.x * W, y = c.y * H, s = c.s * scale();
    [[0, 0, 30], [24, -8, 24], [46, 2, 26], [20, 8, 22]].forEach(([dx, dy, r]) => {
      ctx.beginPath(); ctx.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 2); ctx.fill();
    });
  });

  // light beams: creatures being lifted away, and new species arriving
  creatures.forEach((c) => {
    if (c.state === 'leaving') drawBeam(c.x * W, c.y * H, c.alpha * 0.8);
    else if (c.beam > 0) drawBeam(c.x * W, c.y * H, Math.min(1, c.beam));
  });

  const playing = state.phase === 'play';
  const hover = !held && playing ? creatureAt(pointer) : null;
  const target = held ? creatureAt(pointer, held) : null;

  creatures.filter((c) => c !== held).sort((a, b) => a.y - b.y)
    .forEach((c) => drawCreature(c, c === hover || c === target, c === target));

  drawForeground();
  drawMinerals();
  if (hint) drawHint();
  drawDecompStrip();
  if (held) { drawBeam(held.x * W, held.y * H, 1); drawCreature(held, false, false, true); }
  if (target) drawOfferLabel(target);
  else if (hover && pointer.inside) drawLabel(hover);

  sparks.forEach((s) => {
    ctx.globalAlpha = Math.max(0, s.t / 0.8);
    ctx.fillStyle = s.color; ctx.beginPath(); ctx.arc(s.x, s.y, 3, 0, Math.PI * 2); ctx.fill();
  });
  ctx.globalAlpha = 1;
  floaters.forEach((f) => {
    ctx.globalAlpha = Math.min(1, f.t);
    ctx.font = `800 ${f.size || 20}px Segoe UI, sans-serif`; ctx.textAlign = 'center';
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.strokeText(f.text, f.x, f.y);
    ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
  });
  ctx.globalAlpha = 1;
  bubbles.forEach(drawBubble);
}

function drawCreature(c, highlight, isTarget, isHeld) {
  if (c.alpha <= 0) return;
  const w = sizePx(c) * (isHeld ? 1.15 : 1), h = w * 0.6;
  let x = c.x * W, y = c.y * H;
  if (c.moving && (c.sp === 'grasshopper' || c.sp === 'frog')) y -= Math.abs(Math.sin(c.phase * 9)) * h * 0.6;
  if (c.moving && c.sp === 'rabbit') y -= Math.abs(Math.sin(c.phase * 7)) * h * 0.25;

  ctx.save();
  ctx.globalAlpha = c.alpha;
  if (c.sp !== 'eagle' && !isHeld) {
    ctx.fillStyle = c.sp === 'detritus' ? 'rgba(70,45,20,.35)' : 'rgba(0,0,0,.18)';
    ctx.beginPath(); ctx.ellipse(c.x * W, c.y * H + h * 0.38, w * 0.42, h * 0.14, 0, 0, Math.PI * 2); ctx.fill();
  }
  if (c.sp === 'detritus' && !isHeld) {
    // dark soil patch + dashed marker so dead matter stands out on the grass
    ctx.fillStyle = 'rgba(80,52,26,.55)';
    ctx.beginPath(); ctx.ellipse(x, y + h * 0.1, w * 0.55, h * 0.45, 0, 0, Math.PI * 2); ctx.fill();
    if (state.level === 3) {
      ctx.save();
      ctx.setLineDash([5, 4]); ctx.lineDashOffset = -time * 20;
      ctx.strokeStyle = 'rgba(229,184,75,.9)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(x, y + h * 0.1, w * 0.62, h * 0.55, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  }
  if (c.glow > 0 || isHeld) {
    const r = w * 0.75, gr = ctx.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(255,230,140,${isHeld ? 0.7 : Math.min(1, c.glow) * 0.8})`); gr.addColorStop(1, 'rgba(255,230,140,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  if (highlight) {
    ctx.strokeStyle = isTarget ? '#7bd389' : 'rgba(255,255,255,.9)';
    ctx.lineWidth = isTarget ? 3 : 2;
    ctx.beginPath(); ctx.ellipse(x, y, w * 0.6, h * 0.75, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.translate(x, y);
  if (c.dir < 0) ctx.scale(-1, 1);
  let img = IMG[c.sp];
  if (c.sp === 'detritus') {
    // dead matter: brown, faded, lying down (leaves = dead grass)
    img = IMG[c.src === 'leaves' ? 'grass' : c.src];
    ctx.filter = 'sepia(0.9) saturate(0.6) brightness(0.7)';
    if (c.src !== 'leaves') ctx.rotate(Math.PI * 0.5 * (c.dir < 0 ? -1 : 1) * 0.9);
    else ctx.scale(1, 0.55);
  }
  if (c.sp === 'grass') ctx.rotate(Math.sin(time * 1.5 + c.phase) * 0.04);
  if (c.sp === 'eagle') ctx.rotate(Math.sin(time * 2 + c.phase) * 0.06);
  if (img && img.complete) ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.restore();
}

function drawBeam(x, y, a) {
  const gr = ctx.createLinearGradient(x, 0, x, y);
  gr.addColorStop(0, `rgba(255,240,180,${0.05 * a})`); gr.addColorStop(1, `rgba(255,240,180,${0.45 * a})`);
  ctx.fillStyle = gr;
  ctx.beginPath(); ctx.moveTo(x - 10, 0); ctx.lineTo(x + 10, 0); ctx.lineTo(x + 30, y); ctx.lineTo(x - 30, y); ctx.closePath(); ctx.fill();
}

function drawMinerals() {
  minerals.forEach((m) => {
    const p = Math.min(1, Math.max(0, m.p));
    const x = m.x0 + (m.x1 - m.x0) * p, y = m.y0 + (m.y1 - m.y0) * p - Math.sin(Math.PI * p) * 50;
    ctx.fillStyle = '#9fdcff';
    ctx.shadowColor = '#9fdcff'; ctx.shadowBlur = 8;
    ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
  });
}

function drawHint() {
  const pulse = 1 + Math.sin(time * 6) * 0.12;
  ctx.strokeStyle = '#e5b84b'; ctx.lineWidth = 3;
  present(hint.sp).forEach((c) => {
    const w = sizePx(c);
    ctx.beginPath(); ctx.ellipse(c.x * W, c.y * H, w * 0.7 * pulse, w * 0.5 * pulse, 0, 0, Math.PI * 2); ctx.stroke();
  });
}

// Info card under a hovered creature: name, trophic level and the energy stored at that level
function drawLabel(c) {
  const s = SPECIES[c.sp];
  let line1, line2;
  if (c.sp === 'detritus') {
    line1 = `Dead matter (${c.src === 'leaves' ? 'leaf litter' : 'remains of a ' + SPECIES[c.src].name.toLowerCase()})`;
    line2 = 'Nutrients locked inside until decomposed';
  } else if (c.sp === 'fungi') {
    line1 = `${s.name} · ${s.role}`;
    line2 = 'Feed on dead matter from every level';
  } else {
    line1 = `${s.name} · ${s.role}`;
    line2 = `Trophic level ${s.level + 1} · energy here ≈ ${kJ(ENERGY[s.level])}`;
  }
  ctx.font = '700 12px Segoe UI, sans-serif';
  const w1 = ctx.measureText(line1).width;
  ctx.font = '500 11px Segoe UI, sans-serif';
  const w = Math.max(w1, ctx.measureText(line2).width) + 16;
  const x = Math.min(W - w - 4, Math.max(4, c.x * W - w / 2));
  const y = Math.min(H - 42, c.y * H + sizePx(c) * 0.38 + 6);
  ctx.fillStyle = 'rgba(14,23,18,.9)'; roundRect(ctx, x, y, w, 36, 7); ctx.fill();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#e6eee7'; ctx.font = '700 12px Segoe UI, sans-serif'; ctx.fillText(line1, x + 8, y + 15);
  ctx.fillStyle = '#e5b84b'; ctx.font = '500 11px Segoe UI, sans-serif'; ctx.fillText(line2, x + 8, y + 29);
}

// While carrying something: "Offer to Rabbit?" over the creature under the light
function drawOfferLabel(c) {
  const text = `Offer to ${SPECIES[c.sp].name}?`;
  ctx.font = '800 13px Segoe UI, sans-serif';
  const w = ctx.measureText(text).width + 18, x = Math.min(W - w - 4, Math.max(4, c.x * W - w / 2));
  const y = Math.min(H - 30, c.y * H + sizePx(c) * 0.38 + 6);
  ctx.fillStyle = 'rgba(31,120,60,.95)'; roundRect(ctx, x, y, w, 24, 12); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText(text, x + w / 2, y + 16);
}

function drawBubble(b) {
  const c = creatures.find((k) => k.id === b.id);
  const ax = c ? c.x * W : b.x, ay = c ? c.y * H - sizePx(c) * 0.32 : b.y;
  ctx.font = '600 13px Segoe UI, sans-serif';
  const lines = wrapText(b.text, Math.min(220, W * 0.5));
  const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 20, h = lines.length * 17 + 12;
  const x = Math.min(W - w - 4, Math.max(4, ax - w / 2));
  let y = ay - h - 12, below = false;
  if (y < 4) { y = ay + 50; below = true; }
  const colors = { good: ['#e9f8ec', '#2f9e57'], bad: ['#fdeaea', '#d64545'], info: ['#fff7e0', '#c9a227'] }[b.kind];
  ctx.globalAlpha = Math.min(1, b.t / 0.4);
  ctx.fillStyle = colors[0]; ctx.strokeStyle = colors[1]; ctx.lineWidth = 2;
  roundRect(ctx, x, y, w, h, 8); ctx.fill(); ctx.stroke();
  ctx.beginPath();
  if (below) { ctx.moveTo(ax - 7, y); ctx.lineTo(ax, y - 9); ctx.lineTo(ax + 7, y); }
  else { ctx.moveTo(ax - 7, y + h); ctx.lineTo(ax, y + h + 9); ctx.lineTo(ax + 7, y + h); }
  ctx.fill();
  ctx.fillStyle = '#1d2a1f'; ctx.textAlign = 'left';
  lines.forEach((l, i) => ctx.fillText(l, x + 10, y + 19 + i * 17));
  ctx.globalAlpha = 1;
}

function wrapText(text, maxW) {
  const words = text.split(' '), lines = [];
  let line = '';
  words.forEach((wd) => {
    const test = line ? line + ' ' + wd : wd;
    if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = wd; } else line = test;
  });
  lines.push(line);
  return lines;
}

function say(creature, text, kind) {
  bubbles = bubbles.filter((b) => b.id !== creature.id);
  bubbles.push({ id: creature.id, x: creature.x * W, y: creature.y * H, text: `${SPECIES[creature.sp].name}: "${text}"`, kind, t: 2.8 });
}
function floatText(c, text, color, size, dy) { floaters.push({ x: c.x * W, y: c.y * H - 30 - (dy || 0), text, color, size, t: 1.4 }); }
function burst(c, color) {
  for (let i = 0; i < 18; i++) sparks.push({ x: c.x * W, y: c.y * H, vx: rand(-90, 90), vy: rand(-120, -20), t: rand(0.4, 0.8), color });
}

// Minerals flow from a point to several grass tufts
function releaseMinerals(fromX, fromY, count) {
  const grass = present('grass');
  for (let i = 0; i < count && grass.length; i++) {
    const g = grass[Math.floor(Math.random() * grass.length)];
    minerals.push({ x0: fromX * W, y0: fromY * H, x1: g.x * W, y1: g.y * H, p: -i * 0.15, dur: rand(1.1, 1.6), target: g.id });
  }
}

function loop(now) {
  const dt = Math.min(0.05, (now - (loop.last || now)) / 1000);
  loop.last = now;
  update(dt);
  draw();
  requestAnimationFrame(loop);
}

// ==================== 9. INPUT (mouse + touch via pointer events) ====================

function toField(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
}

// Nearest creature under a point (at least 22px tap radius for small creatures)
function creatureAt(p, exclude) {
  let best = null, bestD = Infinity;
  creatures.forEach((c) => {
    if (c === exclude || !['roam', 'arriving', 'dropping'].includes(c.state) || c.alpha < 0.4) return;
    const r = Math.max(22, sizePx(c) * 0.5);
    const d = Math.hypot((c.x - p.x) * W, (c.y - p.y) * H);
    if (d < r && d < bestD) { best = c; bestD = d; }
  });
  return best;
}

canvas.addEventListener('pointerdown', (e) => {
  const p = toField(e);
  Object.assign(pointer, p, { inside: true, downX: p.x, downY: p.y, moved: false, pickedNow: false });
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  onPress(p);
});
canvas.addEventListener('pointermove', (e) => {
  const p = toField(e);
  Object.assign(pointer, p, { inside: true });
  if (Math.hypot((p.x - pointer.downX) * W, (p.y - pointer.downY) * H) > 12) pointer.moved = true;
  canvas.style.cursor = held ? 'grabbing' : creatureAt(p) && state.phase === 'play' ? 'grab' : 'default';
});
canvas.addEventListener('pointerup', (e) => {
  Object.assign(pointer, toField(e));
  if (held && pointer.pickedNow && pointer.moved) release(pointer);   // drag-and-drop
  pointer.pickedNow = false;
});
canvas.addEventListener('pointerleave', () => { pointer.inside = false; });

function onPress(p) {
  if (state.phase === 'menu') { openHowTo(); return; }
  if (state.phase === 'done') { showFeedback('Mission complete. Press <b>Restart</b> to play again.', 'info'); return; }
  if (state.phase !== 'play') return;
  markAction();                         // any interaction resets the idle reminder
  const c = creatureAt(p, held);

  if (inStage2()) {
    if (!c) return;
    if (c.sp === 'detritus') showFeedback('<b>Dead matter.</b> It can only be broken down by decomposers. If they are missing, it simply piles up.', 'info');
    else openRemoval(c.sp);
    return;
  }
  if (held) { release(p); return; }   // tap-to-give
  if (c) pick(c);
}

function pick(c) {
  held = c;
  c.state = 'held';
  pointer.pickedNow = true;
  bubbles = bubbles.filter((b) => b.id !== c.id);
  sfx.lift();
  const what = c.sp === 'detritus' ? 'some <b>dead matter</b>' : `a <b>${SPECIES[c.sp].name}</b>`;
  showFeedback(`You lifted ${what}. Drag it onto (or tap) the creature you think <b>${c.sp === 'detritus' ? 'breaks it down' : 'eats it'}</b>. Tap empty ground to put it back.`, 'info');
}

function release(p) {
  const target = creatureAt(p, held);
  if (target) offer(held, target);
  else { putBack(held); showFeedback('Put back in its habitat.', 'info'); }
}

function putBack(c) {
  const t = clampToZone(c.sp, c.x, c.y);
  Object.assign(c, { state: 'dropping', tx: t.x, ty: t.y });
  held = null;
}

// ==================== 10. LEVELS 1–4: OFFERING FOOD ====================

function offer(foodC, eaterC) {
  const f = foodC.sp, t = eaterC.sp, F = SPECIES[f], T = SPECIES[t];

  if (t === 'detritus') { putBack(foodC); showFeedback('That is <b>dead matter</b>; it does not eat anything. Offer food to a living creature.', 'info'); return; }
  if (f === 'detritus') {
    if (t === 'fungi') { decompose(foodC, eaterC); return; }
    say(eaterC, "I don't feed on dead matter. That's the decomposers' job.", 'info');
    showFeedback('Dead matter is broken down by <b>decomposers</b>: carry it to the Fungi &amp; Bacteria on the fallen log.', 'info');
    putBack(foodC); return;
  }
  if (f === t) { say(eaterC, "That's my own kind!", 'info'); putBack(foodC); return; }
  if (t === 'fungi' || f === 'fungi') {
    say(eaterC, t === 'fungi' ? 'We feed on dead remains (detritus), not living creatures.' : "I don't eat decomposers.", 'info');
    showFeedback('<b>Decomposers are not part of the 7 feeding links.</b> They feed on <i>dead</i> matter from every level.', 'info');
    putBack(foodC); return;
  }

  const key = edgeKey(f, t);
  if (isValid(f, t)) {
    say(eaterC, YES_LINES[key], 'good');
    foodC.state = 'eaten'; foodC.eater = eaterC.id; held = null;
    eaterC.glow = 1.2;
    burst(eaterC, '#ffd76a');
    sfx.good();
    // The 10% law, shown at the moment of feeding: a little energy rises into the eater,
    // most of it escapes as heat (orange wisps) from where the food was.
    floatText(eaterC, '+10% energy', '#ffd76a', 14, 18);
    floaters.push({ x: foodC.x * W, y: foodC.y * H - 20, text: '−90% lost as heat', color: '#ff9a6b', size: 12, t: 1.6 });
    for (let i = 0; i < 14; i++) sparks.push({ x: foodC.x * W + rand(-12, 12), y: foodC.y * H, vx: rand(-12, 12), vy: rand(-70, -35), t: rand(0.6, 1.1), color: '#ff9a6b', g: -10 });
    pulseEnergy(f, t);
    const fl = F.level;
    if (!state.built.includes(key)) {
      state.attempts++;
      state.built.push(key); state.justBuilt = key;
      renderPyramid();                  // light up the levels this new link connects
      state.score += POINTS.valid;
      floatText(eaterC, '+10 pts', '#7bd389', 16, 38);
      showFeedback(`<b>+10 · Link confirmed: ${F.name} → ${T.name}.</b> The arrow points to the ${T.name.toLowerCase()} because energy flows <i>into</i> the eater. Of about ${kJ(ENERGY[fl])} at the ${F.name.toLowerCase()}'s level, only about <b>${kJ(ENERGY[fl] / 10)}</b> reaches the next level; the rest is used for life processes and lost as heat.`, 'good');
      if (f === 'grass') unlockNote('herbivores');
      if (t === 'snake') unlockNote('food-web');
      checkLevelDone();
    } else {
      showFeedback(`${F.name} → ${T.name} is already on your map. Find a new feeding link.`, 'info');
    }
  } else if (isValid(t, f)) {
    state.attempts++; state.errors++;
    state.score += POINTS.reversed;
    say(eaterC, `No! I don't eat ${F.plural}. The ${F.name.toLowerCase()} eats ME.`, 'bad');
    floatText(eaterC, '−3', '#e0605a');
    flashMap(f, t);
    showFeedback(`<b>−3 · Reversed.</b> ${REVERSED_HINT} The ${F.name.toLowerCase()} eats the ${T.name.toLowerCase()}, so energy goes ${T.name} → ${F.name}: offer the <b>${T.name}</b> to the <b>${F.name}</b>. <i>Common mistake: the arrow does not mean "eats"; it means "energy goes to".</i>`, 'bad');
    unlockNote('energy-flow');
    putBack(foodC);
  } else {
    state.attempts++; state.errors++;
    say(eaterC, `No, I don't eat ${F.plural}.`, 'bad');
    flashMap(f, t);
    showFeedback(`<b>No feeding link.</b> In this grassland the ${T.name.toLowerCase()} does not eat ${F.plural}. Think about what each creature really eats.`, 'bad');
    putBack(foodC);
  }
  updateStats();
  drawMapLines();
}

// Level 4: decomposers break dead matter down in five steps, then release minerals
function decompose(d, fungiC) {
  d.state = 'decomposing'; d.eater = fungiC.id; held = null;
  say(fungiC, 'Yes! We break down dead matter.', 'good');
  fungiC.glow = 2.5;
  sfx.good();
  // the 5-step strip above the log lights up step by step (drawn in drawDecompStrip)
  state.decompStrip = { t0: time, x: fungiC.x, y: fungiC.y };
  DECOMP_STEPS.forEach((s, i) => setTimeout(() => beep(400 + i * 80, 0.08, 'triangle', 0.04), 300 + i * 500));
  setTimeout(() => releaseMinerals(fungiC.x, fungiC.y, 5), 2800);

  state.decomposed++;
  renderPyramid();
  unlockNote('decomposition');
  const n = Math.min(state.decomposed, DETRITUS_TO_CLEAR);
  showFeedback(`<b>Decomposition ${n}/${DETRITUS_TO_CLEAR}.</b> Fungi and bacteria break the dead matter down: fragmentation → leaching → catabolism → humification → <b>mineralisation</b>. Watch the minerals (blue) return to the grass roots.`, 'good');
  setObjective(`Level 4 · The Recyclers: carry dead matter to the Fungi & Bacteria (${n}/${DETRITUS_TO_CLEAR})`);
  updateProgress();
  if (state.decomposed === DETRITUS_TO_CLEAR) setTimeout(completeLevel, 3600);
}

function checkLevelDone() {
  const L = LEVELS[state.level];
  const done = L.links.filter((k) => state.built.includes(k)).length;
  if (L.links.length) setObjective(`Level ${state.level + 1} · ${L.title}: ${L.objective} (${done}/${L.links.length})`);
  updateProgress();
  if (L.links.length && done === L.links.length) setTimeout(completeLevel, 1800);
}

function completeLevel() {
  if (state.phase !== 'play') return;
  state.phase = 'transition';          // between levels: no input, no reminders
  const i = state.level;
  if (i === 0) unlockNote('energy-flow');           // make sure every player gets the core idea
  if (i === 3) unlockNote('nutrient-cycling');
  toast(`Level ${i + 1} complete`, LEVELS[i].title, i < 3 ? 'All feeding links for this level are mapped.' : 'Nutrients are cycling back to the producers.', 'level');
  sfx.level();
  if (held) putBack(held);
  setTimeout(() => showLevelIntro(i + 1), 1400);
}

function giveHint() {
  if (state.phase === 'menu') { openHowTo(); return; }
  if (state.phase !== 'play') return;
  const L = LEVELS[state.level];
  if (state.level <= 2) {
    const missing = L.links.find((k) => !state.built.includes(k));
    if (!missing) return;
    const eater = missing.split('>')[1];
    hint = { sp: eater, t: 4 };
    showFeedback(`<b>Hint:</b> the <b>${SPECIES[eater].name}</b> (circled) is hungry. What does it eat? Lift that food and offer it.`, 'info');
  } else if (state.level === 3) {
    hint = { sp: 'detritus', t: 4 };
    showFeedback('<b>Hint:</b> lift the brown <b>dead matter</b> (circled) and drop it on the <b>Fungi &amp; Bacteria</b> on the fallen log.', 'info');
  } else {
    hint = { sp: 'snake', t: 4 };
    showFeedback('<b>Hint:</b> tap a <b>Snake</b> (circled) and choose <b>Remove all</b>. Its prey lose a predator; what happens to them, and to what <i>they</i> eat?', 'info');
  }
}

// ==================== 11. LEVEL FLOW ====================

function showLevelIntro(i) {
  state.phase = 'intro';
  state.level = i;
  const L = LEVELS[i];
  $('levelEyebrow').textContent = `Level ${i + 1} of ${LEVELS.length}${i === 4 ? ' · Stage 2' : i < 3 ? ' · Stage 1' : ''}`;
  $('levelTitle').textContent = L.title;
  $('levelIntro').innerHTML = L.intro;
  $('levelObjective').textContent = L.objective + (L.links.length ? ` (${L.links.length} links)` : i === 3 ? ` (${DETRITUS_TO_CLEAR} pieces)` : '');
  $('levelBtn').textContent = `Start Level ${i + 1}`;
  $('levelScreen').hidden = false;
  updateStats();
  updateMapLocks();
}

function beginLevel() {
  $('levelScreen').hidden = true;
  const i = state.level, L = LEVELS[i];
  state.phase = 'play';
  markAction();
  L.species.forEach(introduceSpecies);
  unlockNote(L.note);
  updateMapLocks();

  if (i <= 2) {
    checkLevelDone();
    const names = L.species.map((s) => SPECIES[s].name);
    const list = names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] : names[0];
    showFeedback(`<b>${list}</b> ${names.length > 1 ? 'have' : 'has'} arrived. ${i === 0 ? 'Lift some <b>Grass</b> and offer it to an animal you think eats it.' : 'Offer prey to the newcomers to find out what they eat.'}`, 'info');
  } else if (i === 3) {
    // natural deaths: remains and leaf litter appear across the field
    ['leaves', 'rabbit', 'leaves', 'grasshopper', 'frog'].forEach((src, k) => setTimeout(() => addDetritus(src), 400 + k * 350));
    setObjective(`Level 4 · The Recyclers: carry dead matter to the Fungi & Bacteria (0/${DETRITUS_TO_CLEAR})`);
    showFeedback('Organisms have died of old age and leaves have fallen. Their remains are <b>detritus</b>. Carry each piece to the <b>Fungi &amp; Bacteria</b> on the fallen log.', 'info');
  } else {
    startStage2();
  }
  updateStats();
}

function updateMapLocks() {
  const active = activeSpecies();
  LIVING.forEach((sp) => $('map-' + sp).classList.toggle('locked', !active.includes(sp)));
}

// ==================== 12. FOOD WEB MAP (SVG arrows behind HTML cards) ====================

function createMap() {
  LIVING.forEach((sp) => {
    const s = SPECIES[sp], [x, y] = MAP_POS[sp];
    const card = document.createElement('button');
    card.className = 'map-card ' + (s.level === -1 ? 'lvlx' : 'lvl' + s.level);
    card.id = 'map-' + sp;
    card.style.left = x + '%'; card.style.top = y + '%';
    card.setAttribute('aria-label', `${s.name}, ${s.role}`);
    card.innerHTML = `${ART[sp]}<span class="name">${s.name}</span>`;
    card.addEventListener('click', () => onMapCard(sp));
    $('map').appendChild(card);
  });
}

function onMapCard(sp) {
  const s = SPECIES[sp];
  if (!activeSpecies().includes(sp)) {
    const lvl = LEVELS.findIndex((l) => l.species.includes(sp)) + 1;
    showFeedback(`<b>${s.name}</b> has not arrived yet. It joins the grassland in <b>Level ${lvl}</b>.`, 'info');
    return;
  }
  if (inStage2() && state.phase === 'play') { openRemoval(sp); return; }
  hint = { sp, t: 2.5 };
  showFeedback(`<b>${s.name}</b> (<i>${s.sci}</i>) · ${s.role}. It is circled on the field.`, 'info');
}

function mapPos(sp) {
  const m = $('map'), [x, y] = MAP_POS[sp];
  return { x: (x / 100) * m.clientWidth, y: (y / 100) * m.clientHeight };
}

function addMapLine(a, b, cls, marker) {
  const p = mapPos(a), q = mapPos(b);
  const dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy);
  if (len === 0) return;
  const hw = $('map').clientWidth < 330 ? 36 : 42, hh = 32;
  const ux = dx / len, uy = dy / len;
  const gap = Math.min(hw / Math.max(Math.abs(ux), 0.01), hh / Math.max(Math.abs(uy), 0.01)) + 3;
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  line.setAttribute('x1', p.x + ux * gap); line.setAttribute('y1', p.y + uy * gap);
  line.setAttribute('x2', q.x - ux * gap); line.setAttribute('y2', q.y - uy * gap);
  line.setAttribute('class', cls);
  line.style.setProperty('--len', Math.max(0, len - 2 * gap));
  if (marker) line.setAttribute('marker-end', marker);
  $('mapLines').appendChild(line);
}

function drawMapLines() {
  const svg = $('mapLines'), m = $('map');
  svg.setAttribute('viewBox', `0 0 ${m.clientWidth} ${m.clientHeight}`);
  svg.querySelectorAll('line').forEach((l) => l.remove());
  const gone = state.disturbance && state.disturbance.frac === 1 ? state.disturbance.sp : null;
  state.built.forEach((key) => {
    const [a, b] = key.split('>');
    if (a === gone || b === gone) { addMapLine(a, b, 'edge off', null); return; }
    addMapLine(a, b, key === state.justBuilt ? 'edge grow' : 'edge', 'url(#arrowGreen)');
    addMapLine(a, b, 'flow', null);
  });
  state.justBuilt = null;
  if (state.flash) addMapLine(state.flash[0], state.flash[1], 'edge wrong', 'url(#arrowRed)');
}

function flashMap(a, b) {
  sfx.bad();
  state.flash = [a, b];
  setTimeout(() => { state.flash = null; drawMapLines(); }, 1300);
}

function showBanner(title, sub) {
  const b = $('banner');
  b.innerHTML = `${title}<small>${sub}</small>`;
  b.hidden = false;
  b.style.animation = 'none'; void b.offsetWidth; b.style.animation = '';
  clearTimeout(showBanner.t);
  showBanner.t = setTimeout(() => { b.hidden = true; }, 2600);
}

// ==================== 13. LEVEL 5 (STAGE 2): DISTURBANCE ====================

function startStage2() {
  if (held) putBack(held);
  bubbles = []; hint = null;
  creatures.filter((c) => c.sp === 'detritus').forEach((c) => { c.state = 'fading'; });
  $('monitor').hidden = false;
  setObjective('Level 5 · Disturbance: tap any creature (sky or ground) and choose how many to remove. Objective: remove ALL the Snakes and predict the cascade.');
  showFeedback('As guardian, you can now remove creatures from the ecosystem. Try different species and amounts, then remove <b>all the Snakes</b>.', 'info');
  showBanner('STAGE 2 · DISTURBANCE EVENT', 'Remove a few, many, or all of a species');
  renderMonitor();
}

function openRemoval(sp) {
  removing = sp;
  const s = SPECIES[sp];
  $('removeTitle').textContent = `Remove ${s.plural}?`;
  $('removeInfo').innerHTML = `<b>${s.name}</b> (<i>${s.sci}</i>) · ${s.role}. Choose how many to lift out of the grassland. Any earlier disturbance is undone first.`;
  $('removeModal').hidden = false;
}

function applyRemoval(sp, frac) {
  $('removeModal').hidden = true;
  restoreEcosystem(true);
  const sim = simulate(sp);
  const id = Date.now();                        // older pending ripples check this and stop
  state.disturbance = { sp, frac, sim, id };
  const alive = () => state.disturbance && state.disturbance.id === id;
  markAction();
  updateProgress();

  const list = present(sp);
  const k = frac === 1 ? list.length : Math.max(1, Math.round(list.length * frac));
  list.slice(0, k).forEach((c) => { c.state = 'leaving'; });
  sfx.lift();

  LIVING.forEach((other) => {
    if (other === sp) return;
    setTimeout(() => {
      if (!alive()) return;
      setPopulation(other, Math.round(SPECIES[other].base * popValue(other) / 55));
      // show the change right on the field, above one of that species
      const [cls] = popStatus(other), c = present(other)[0];
      const arrow = { high: ['↑', '#7bd389'], rising: ['↑', '#7bd389'], crash: ['↓', '#ff7b72'], falling: ['↓', '#ffb36b'], uncertain: ['?', '#d0d0d0'] }[cls];
      if (arrow && c) floaters.push({ x: c.x * W, y: c.y * H - 34, text: `${arrow[0]} ${SPECIES[other].plural}`, color: arrow[1], size: 15, t: 2.4 });
    }, sim.delay(other));
  });

  if (sp === 'fungi') {
    // Without decomposers, the dead are not broken down: remains and leaf litter pile up
    const pile = Math.round(8 * frac);
    const srcs = ['leaves', 'rabbit', 'leaves', 'grasshopper', 'frog', 'leaves', 'snake', 'rabbit'];
    for (let n = 0; n < pile; n++) setTimeout(() => { if (alive()) addDetritus(srcs[n]); }, 700 + n * 650);
    [['Dead matter piles up', 'Bodies and fallen leaves are not broken down, so nutrients stay locked inside them.', 1200],
     ['Soil loses fertility', 'No mineralisation: nitrogen and phosphorus are not returned to the soil.', 3600],
     ['Producers decline first', 'Grass cannot grow without minerals, and every level above it feels the loss.', 6000]]
      .forEach(([t, txt, ms]) => setTimeout(() => { if (alive()) toast('Chain reaction', t, txt); }, ms));
    unlockNote('bottom-up');
  } else if (sp === 'grass') {
    unlockNote('bottom-up');
  } else {
    unlockNote('cascade');
  }

  renderMonitor();
  explainDisturbance(sp, frac);
  drawMapLines();
  LIVING.forEach((o) => {
    $('map-' + o).classList.toggle('off', o === sp && frac === 1);
    $('map-' + o).classList.toggle('reduced', o === sp && frac < 1);
  });

  if (sp === 'snake' && frac === 1 && !state.answered) setTimeout(() => { if (alive()) showQuestion(); }, 2600);
}

function restoreEcosystem(silent) {
  const hadDetritus = creatures.some((c) => c.sp === 'detritus' && c.state !== 'fading');
  state.disturbance = null;
  LIVING.forEach((id) => setPopulation(id, SPECIES[id].base));
  // returning decomposers clear the backlog of dead matter and release its minerals
  creatures.filter((c) => c.sp === 'detritus').forEach((c) => {
    if (c.state !== 'fading') releaseMinerals(c.x, c.y, 2);
    c.state = 'fading';
  });
  LIVING.forEach((id) => $('map-' + id).classList.remove('off', 'reduced'));
  renderMonitor();
  drawMapLines();
  if (!silent) showFeedback(`<b>Ecosystem restored.</b> ${hadDetritus ? 'Decomposers return and break down the backlog of dead matter; minerals flow back to the grass. ' : ''}All populations are back to normal.`, 'info');
}

// Cascade model.
// Removing a consumer (top-down): its prey go UP, its predators go DOWN, then one more ripple step.
//   A species pushed both ways is "uncertain" and passes nothing on.
// Removing decomposers (bottom-up): nutrients stop cycling, so decline spreads upward level by level, slowly.
function simulate(off) {
  if (off === 'fungi') {
    const effect = { grass: -1, grasshopper: -0.9, rabbit: -0.9, frog: -0.75, snake: -0.75, eagle: -0.6, fungi: 0 };
    const step = { grass: 1, grasshopper: 2, rabbit: 2, frog: 3, snake: 3, eagle: 4, fungi: 0 };
    return { effect, step, uncertain: new Set(), delay: (id) => 1500 + step[id] * 2000 };
  }
  const first = rippleModel(off, new Set());
  return rippleModel(off, first.uncertain);
}

function rippleModel(off, skip) {
  const effect = {}, step = {}, uncertain = new Set();
  LIVING.forEach((id) => { effect[id] = 0; step[id] = 0; });
  function push(id, change, s) {
    if (id === off || id === 'fungi') return;
    if (effect[id] !== 0 && effect[id] !== change) uncertain.add(id);
    if (effect[id] === 0) { effect[id] = change; step[id] = s; }
  }
  foodOf(off).forEach((prey) => push(prey, +1, 1));
  eatersOf(off).forEach((pred) => push(pred, -1, 1));
  const firstWave = LIVING.filter((id) => effect[id] !== 0).map((id) => [id, effect[id]]);
  firstWave.forEach(([id, change]) => {
    if (skip.has(id)) return;
    foodOf(id).forEach((prey) => push(prey, -change, 2));
    eatersOf(id).forEach((pred) => push(pred, change, 2));
  });
  return { effect, step, uncertain, delay: (id) => 900 + step[id] * 700 };
}

// Population index (55 = normal). Bigger removals → bigger changes.
function popValue(id) {
  const d = state.disturbance;
  if (!d) return 55;
  if (id === d.sp) return 55 * (1 - d.frac);
  if (d.sim.uncertain.has(id)) return 55;
  return 55 * (1 + 0.6 * d.sim.effect[id] * d.frac);
}

function popStatus(id) {
  const d = state.disturbance, v = popValue(id);
  if (d && id === d.sp) return d.frac === 1 ? ['removed', 'Removed'] : ['removed', 'Reduced'];
  if (d && d.sim.uncertain.has(id)) return ['uncertain', 'Unclear ?'];
  if (v >= 70) return ['high', 'High ↑'];
  if (v <= 30) return ['crash', 'Crash ↓'];
  if (v > 58) return ['rising', 'Rising ↑'];
  if (v < 52) return ['falling', 'Falling ↓'];
  return ['normal', 'Normal'];
}

function renderMonitor() {
  const bars = $('bars');
  if (!bars.children.length) {
    LIVING.forEach((id) => bars.insertAdjacentHTML('beforeend',
      `<div class="bar-row"><span class="bar-name">${SPECIES[id].name}</span>
       <div class="bar-track"><div class="bar-fill normal" id="bar-${id}" style="width:55%"></div></div>
       <span class="bar-label" id="label-${id}">Normal</span></div>`));
  }
  const d = state.disturbance, myId = d && d.id;
  LIVING.forEach((id) => {
    setTimeout(() => {
      if ((state.disturbance && state.disturbance.id) !== myId) return;   // a newer change took over
      const [cls, label] = popStatus(id);
      $('bar-' + id).style.width = Math.max(0, Math.min(100, popValue(id))) + '%';
      $('bar-' + id).className = 'bar-fill ' + cls;
      $('label-' + id).textContent = label;
      $('label-' + id).className = 'bar-label ' + cls;
    }, d && id !== d.sp ? d.sim.delay(id) : 0);
  });

  let health = 100;
  if (d) {
    const disturbed = LIVING.filter((id) => id !== d.sp && popStatus(id)[0] !== 'normal').length;
    health = Math.max(0, Math.round(100 - d.frac * (30 + disturbed * 10)));
  }
  const soil = d && d.sp === 'fungi' ? Math.round(100 - 75 * d.frac) : 100;
  setTimeout(() => {
    if ((state.disturbance && state.disturbance.id) !== myId) return;
    $('healthFill').style.width = health + '%';
    $('healthFill').style.background = health > 70 ? '#7bd389' : health > 40 ? '#e5b84b' : '#e0605a';
    $('healthText').textContent = health + '%';
  }, d ? (d.sp === 'fungi' ? 9500 : 2300) : 0);
  $('soilFill').style.width = soil + '%';
  $('soilText').textContent = soil + '%';
}

function explainDisturbance(sp, frac) {
  const amount = frac === 1 ? 'All' : frac >= 0.6 ? 'Many' : 'A few';
  if (sp === 'fungi') {
    showFeedback(`<b>${amount} decomposers removed: a slow, bottom-up collapse.</b><br>
      1. Dead bodies and leaf litter are no longer broken down; they <b>pile up</b> on the field.<br>
      2. Without mineralisation, nutrients stay locked in dead matter and the <b>soil loses fertility</b>.<br>
      3. <b>Grass declines first</b>, then the herbivores that eat it, then the frogs and snakes, and finally the eagle.<br>
      ${frac < 1 ? 'With some decomposers left, the collapse is slower and milder.' : 'With no decomposers at all, the whole web eventually starves.'}`, 'bad');
    return;
  }
  // wait for the ripple, then describe it from the final statuses
  const d = state.disturbance;
  setTimeout(() => {
    if (state.disturbance !== d) return;
    const names = (cls) => LIVING.filter((id) => id !== sp && popStatus(id)[0] === cls).map((id) => SPECIES[id].name);
    const up = [...names('high'), ...names('rising')], down = [...names('crash'), ...names('falling')], unsure = names('uncertain');
    let msg = `<b>${amount} ${SPECIES[sp].plural} removed: trophic cascade.</b> `;
    if (up.length) msg += `<b>↑ ${up.join(', ')}</b> increase. `;
    if (down.length) msg += `<b>↓ ${down.join(', ')}</b> decrease. `;
    if (unsure.length) msg += `<b>? ${unsure.join(', ')}</b>: unclear, gaining on one side and losing on another. `;
    if (sp === 'grass') msg += 'Without producers, no new energy enters the web. ';
    if (frac < 1) msg += 'A smaller removal gives a weaker ripple. ';
    if (!state.answered && !(sp === 'snake' && frac === 1)) msg += '<br>Objective: remove <b>all the Snakes</b> to make your prediction.';
    showFeedback(msg, 'bad');
  }, 2300);
  showFeedback(`<b>${amount} ${SPECIES[sp].plural} lifted out of the grassland.</b> Watch the populations respond…`, 'info');
}

// ==================== 14. PREDICTION ====================

function showQuestion() {
  if (!$('question').hidden) return;
  $('question').hidden = false;
  const box = $('options');
  box.innerHTML = '';
  OPTIONS.map((_, i) => i).sort(() => Math.random() - 0.5).forEach((i) => {
    const b = document.createElement('button');
    b.className = 'option'; b.dataset.index = i; b.textContent = OPTIONS[i].text;
    b.addEventListener('click', () => answer(i));
    box.appendChild(b);
  });
  toast('Prediction required', 'What happens next?', 'Answer the question in the Ecosystem Monitor.', 'level');
  $('question').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function answer(i) {
  if (state.answered) return;
  state.answered = true;
  state.predictionCorrect = OPTIONS[i].correct;
  markAction();
  [...$('options').children].forEach((b) => {
    const j = Number(b.dataset.index);
    b.disabled = true;
    if (OPTIONS[j].correct) b.classList.add('right');
    else if (j === i) b.classList.add('wrong');
  });
  if (state.predictionCorrect) {
    state.score += POINTS.prediction;
    sfx.good();
    $('answerText').innerHTML = '<b class="pos">+30 · Correct.</b> With their predator gone, Frog and Rabbit numbers rise. More rabbits graze more, so the Grass declines. The Eagle\'s response is ambiguous: it loses the Snake as food but gains extra Rabbits.';
  } else {
    sfx.bad();
    $('answerText').innerHTML = '<b class="neg">Incorrect.</b> Removing a predator <b>releases</b> its prey: Frog and Rabbit numbers rise, and more grazing rabbits mean the Grass <b>decreases</b>.';
  }
  $('finishBtn').hidden = false;
  updateStats();
}

// ==================== 15. REPORT / START / RESTART ====================

function showReport() {
  state.phase = 'done';
  stopTimer();
  sfx.win();
  const accuracy = state.attempts ? Math.round((state.built.length / state.attempts) * 100) : 0;
  const rank = state.score >= 90 ? 'Guardian of the Grassland' : state.score >= 60 ? 'Keeper of the Web' : 'Apprentice Guardian';
  $('report').innerHTML = `
    <p class="rank">Title earned: ${rank}</p>
    <div class="report-grid">
      <div><small>Score</small><b>${state.score} / ${MAX_SCORE}</b></div>
      <div><small>Time</small><b>${formatTime(state.elapsed)}</b></div>
      <div><small>Accuracy</small><b>${accuracy}%</b></div>
      <div><small>Links</small><b>${state.built.length} / ${VALID_EDGES.length}</b></div>
      <div><small>Errors</small><b>${state.errors}</b></div>
      <div><small>Prediction</small><b>${state.predictionCorrect ? 'Correct' : 'Incorrect'}</b></div>
      <div><small>Levels</small><b>5 / 5</b></div>
      <div><small>Dead matter recycled</small><b>${Math.min(state.decomposed, DETRITUS_TO_CLEAR)}</b></div>
      <div><small>Concepts met</small><b>${state.notes.length} / ${NOTE_ORDER.length}</b></div>
    </div>
    <h3>What you discovered</h3>
    <ul class="steps">
      ${state.notes.map((id) => `<li><b>${NOTES[id].title}:</b> ${NOTES[id].short}</li>`).join('')}
    </ul>
    ${state.notes.length < NOTE_ORDER.length ? '<p class="muted">Play again and try removing the Grass or the Decomposers in Level 5 to discover the remaining ideas.</p>' : ''}`;
  $('winScreen').hidden = false;
}

function startTimer() {
  stopTimer();
  state.startTime = Date.now();
  timerId = setInterval(() => {
    state.elapsed = Math.floor((Date.now() - state.startTime) / 1000);
    $('time').textContent = formatTime(state.elapsed);
  }, 500);
}
function stopTimer() { if (timerId) clearInterval(timerId); timerId = null; }

function startGame() {
  state = newState();
  held = null; bubbles = []; floaters = []; sparks = []; minerals = []; hint = null; creatures = [];
  ['monitor', 'question', 'finishBtn', 'winScreen', 'howScreen', 'removeModal'].forEach((id) => { $(id).hidden = true; });
  $('answerText').textContent = '';
  $('options').innerHTML = '';
  $('bars').innerHTML = '';
  $('toasts').innerHTML = '';
  LIVING.forEach((id) => $('map-' + id).classList.remove('off', 'reduced'));
  renderPyramid();
  $('pyramidNote').textContent = 'Map feeding links to light up each trophic level. Only about 10% of energy moves up each step.';
  drawMapLines();
  startTimer();
  showLevelIntro(0);
}

function openHowTo() {
  $('startBtn').textContent = state.phase === 'menu' || state.phase === 'done' ? 'Enter the Grassland' : 'Resume';
  $('howScreen').hidden = false;
}

// ==================== 16. START-UP ====================

state = newState();
clouds = [{ x: 0.1, y: 0.1, s: 1, v: 0.008 }, { x: 0.55, y: 0.06, s: 0.8, v: 0.012 }, { x: 0.85, y: 0.18, s: 0.6, v: 0.01 }];
createMap();
updateMapLocks();
renderPyramid();
resize();
setInterval(checkIdle, 1000);          // idle reminders ("what to do now")
updateStats();
setObjective('Read How to Play, then enter the grassland.');
// a preview of the grassland behind the How to Play screen
LIVING.forEach((sp) => { for (let i = 0; i < SPECIES[sp].base; i++) creatures.push(makeCreature(sp, false)); });
requestAnimationFrame(loop);

$('startBtn').addEventListener('click', () => {
  if (state.phase === 'menu' || state.phase === 'done') startGame();
  else $('howScreen').hidden = true;     // resume
});
$('levelBtn').addEventListener('click', beginLevel);
$('howBtn').addEventListener('click', openHowTo);
$('hintBtn').addEventListener('click', giveHint);
$('resetBtn').addEventListener('click', startGame);
$('againBtn').addEventListener('click', startGame);
$('finishBtn').addEventListener('click', showReport);
$('restoreBtn').addEventListener('click', () => restoreEcosystem(false));
$('cancelRemove').addEventListener('click', () => { $('removeModal').hidden = true; });
document.querySelectorAll('.btn.remove').forEach((b) =>
  b.addEventListener('click', () => applyRemoval(removing, Number(b.dataset.frac))));
$('soundBtn').addEventListener('click', () => {
  soundOn = !soundOn;
  $('soundBtn').textContent = 'Sound: ' + (soundOn ? 'On' : 'Off');
});
window.addEventListener('resize', resize);
