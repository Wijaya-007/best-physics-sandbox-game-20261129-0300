// QUAKEWRIGHT — Build. Shake. Survive.
// An original physics sandbox: place joints, span beams, stack blocks, pin
// anchors, then hit the town with a quake (or drop a wrecking ball) and see
// what is still standing. Vanilla canvas + a small verlet solver written here.
// No libraries, no network, desktop keyboard + mouse.
'use strict';

const W = 1280, H = 720, GROUND_Y = 628;
const cv = document.getElementById('cv');
const ctx = cv.getContext('2d');

// --- deterministic RNG (seeded, so scripted screenshots are reproducible) ---
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20261129);

// --- world state ---
let points = [];   // {x,y,px,py,pinned,dead}
let sticks = [];   // {a,b,rest,broken,kind}  kind: 'wood' | 'steel'
let balls = [];    // {x,y,px,py,r}
let debris = [];   // {x,y,vx,vy,life,color} visual chips
let pins = 0;
let tool = 'beam';
let quake = { t: 0, dur: 0, amp: 0 };
let wind = 0;              // -1..1, decays
let windGust = 0;
let quakesUsed = 0;
let ballsDropped = 0;
let partsBuilt = 0;
let resultShown = false;
let resultText = '';
let resultGood = false;
let drag = null;           // {x0,y0,x1,y1,from} live beam ghost
let mouse = { x: 0, y: 0, down: false };
let shakeX = 0;
let simTime = 0;
let paused = false;

function addPoint(x, y, pinned) {
  const p = { x, y, px: x, py: y, pinned: !!pinned, dead: false };
  points.push(p);
  return p;
}
function addStick(a, b, kind) {
  const rest = Math.hypot(a.x - b.x, a.y - b.y);
  if (rest < 8) return null;
  const s = { a, b, rest, broken: false, kind: kind || 'wood' };
  sticks.push(s);
  partsBuilt++;
  return s;
}
function addBlock(cx, cy, s, kind) {
  const h = s / 2;
  const p1 = addPoint(cx - h, cy - h, false);
  const p2 = addPoint(cx + h, cy - h, false);
  const p3 = addPoint(cx + h, cy + h, false);
  const p4 = addPoint(cx - h, cy + h, false);
  addStick(p1, p2, kind); addStick(p2, p3, kind);
  addStick(p3, p4, kind); addStick(p4, p1, kind);
  addStick(p1, p3, kind); addStick(p2, p4, kind);
  return [p1, p2, p3, p4];
}
function addBall(x, y, r) {
  balls.push({ x, y, px: x - 2, py: y, r: r || 22 });
  ballsDropped++;
}
function nearestPoint(x, y, maxD) {
  let best = null, bd = maxD;
  for (const p of points) {
    if (p.dead) continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}
function breakStick(s) {
  if (s.broken) return;
  s.broken = true;
  const mx = (s.a.x + s.b.x) / 2, my = (s.a.y + s.b.y) / 2;
  for (let i = 0; i < 4; i++) {
    debris.push({
      x: mx, y: my,
      vx: (rng() - 0.5) * 4, vy: -rng() * 3,
      life: 40 + rng() * 30, color: s.kind === 'steel' ? '#8b98a8' : '#a9803e'
    });
  }
}

// --- starter town: two towers + a beam bridge over the bay ---
function buildStarter() {
  points = []; sticks = []; balls = []; debris = [];
  pins = 0; partsBuilt = 0; resultShown = false; quake = { t: 0, dur: 0, amp: 0 };
  // left tower (3 storeys) on the west pier
  const baseL = [];
  for (let f = 0; f < 3; f++) {
    const y0 = GROUND_Y - f * 62, y1 = GROUND_Y - (f + 1) * 62;
    const x0 = 150, x1 = 262;
    const a = f === 0 ? addPoint(x0, y0, true) : baseL[f - 1][0];
    const b = f === 0 ? addPoint(x1, y0, true) : baseL[f - 1][1];
    const c = addPoint(x1, y1, false);
    const d = addPoint(x0, y1, false);
    addStick(a, b, 'steel'); addStick(b, c, 'wood'); addStick(c, d, 'wood');
    addStick(d, a, 'wood'); addStick(a, c, 'wood'); addStick(b, d, 'steel');
    baseL.push([d, c]);
  }
  addBlock(206, GROUND_Y - 220, 44, 'wood'); // rooftop crate
  // right tower (2 storeys) on the east pier
  const baseR = [];
  for (let f = 0; f < 2; f++) {
    const y0 = GROUND_Y - f * 62, y1 = GROUND_Y - (f + 1) * 62;
    const x0 = 1020, x1 = 1132;
    const a = f === 0 ? addPoint(x0, y0, true) : baseR[f - 1][0];
    const b = f === 0 ? addPoint(x1, y0, true) : baseR[f - 1][1];
    const c = addPoint(x1, y1, false);
    const d = addPoint(x0, y1, false);
    addStick(a, b, 'steel'); addStick(b, c, 'wood'); addStick(c, d, 'wood');
    addStick(d, a, 'wood'); addStick(a, c, 'steel'); addStick(b, d, 'wood');
    baseR.push([d, c]);
  }
  // beam bridge across the bay: deck joints + truss triangles
  const deckY = GROUND_Y - 92;
  let prev = null;
  for (let i = 0; i <= 8; i++) {
    const x = 262 + i * 95;
    const p = addPoint(x, deckY, false);
    if (prev) addStick(prev, p, 'steel');
    if (i % 2 === 0) {
      const top = addPoint(x, deckY - 58, false);
      addStick(p, top, 'wood');
      if (prev) addStick(prev, top, 'wood');
    }
    prev = p;
  }
  // anchor the bridge ends to the towers
  const towerTopL = points[5], towerTopR = points[points.length - 13];
  sticks[sticks.length - 1].a.pinned = false;
  // a couple of hanging lantern balls for motion
  addBall(560, deckY - 130, 12);
  addBall(760, deckY - 130, 12);
  balls[balls.length - 1].px = 762; balls[balls.length - 2].px = 562;
  pins = 6;
}

// --- physics: verlet integration + stick constraints ---
function step() {
  simTime++;
  const q = quake.t > 0 ? quake : null;
  const qAmp = q ? q.amp * (q.t / q.dur) : 0;
  shakeX = q ? Math.sin(simTime * 0.9) * qAmp : 0;
  if (q) { quake.t--; if (quake.t === 0) finishQuake(); }
  if (windGust > 0) { windGust -= 0.002; if (windGust < 0) windGust = 0; }
  const w = wind * windGust * 0.35;

  for (const p of points) {
    if (p.dead || p.pinned) {
      if (p.pinned && q) p.x += shakeX * 0.3; // anchors shear against the ground
      continue;
    }
    const vx = (p.x - p.px) * 0.998, vy = (p.y - p.py) * 0.998;
    p.px = p.x; p.py = p.y;
    // quake shove goes into VELOCITY (not position): each height sways on its
    // own phase, so joints pull apart and beams take real strain
    const shove = q ? Math.sin(simTime * 0.9 + p.y * 0.012) * qAmp * 0.30 : 0;
    const jolt = q ? Math.abs(Math.sin(simTime * 1.3)) * qAmp * 0.03 : 0;
    p.x += vx + w + shove; p.y += vy + 0.5 + jolt;
  }
  for (const b of balls) {
    const vx = (b.x - b.px) * 0.995, vy = (b.y - b.py) * 0.995;
    b.px = b.x; b.py = b.y;
    b.x += vx + w * 0.5; b.y += vy + 0.55;
    if (q) b.x += Math.sin(simTime * 0.9) * qAmp * 0.10;
    if (b.y + b.r > GROUND_Y) { b.y = GROUND_Y - b.r; b.py = b.y + vy * -0.35; }
    if (b.x < b.r) { b.x = b.r; } if (b.x > W - b.r) { b.x = W - b.r; }
  }
  // constraints — during a quake the joints go soft (fewer solver passes),
  // so strain lingers and the most-stressed beams fatigue and snap
  const iters = quake.t > 0 ? 2 : 4;
  for (let it = 0; it < iters; it++) {
    for (const s of sticks) {
      if (s.broken) continue;
      const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y;
      const d = Math.hypot(dx, dy) || 0.001;
      const strain = d / s.rest;
      const lim = s.kind === 'steel' ? 1.32 : 1.18; // wood snaps first
      if (strain > lim || strain < 0.55) { breakStick(s); continue; }
      if (q && strain > 1.07) {
        s.fatigue = (s.fatigue || 0) + (strain - 1.07) * 6;
        if (s.fatigue > 1.0) { breakStick(s); continue; }
      }
      const diff = (d - s.rest) / d;
      const offx = dx * 0.5 * diff, offy = dy * 0.5 * diff;
      if (!s.a.pinned) { s.a.x += offx; s.a.y += offy; }
      if (!s.b.pinned) { s.b.x -= offx; s.b.y -= offy; }
      // wrecking-ball impact snaps beams it slams into
      for (const b of balls) {
        if (b.r < 18) continue;
        const t = Math.max(0, Math.min(1, ((b.x - s.a.x) * dx + (b.y - s.a.y) * dy) / (d * d)));
        const cx = s.a.x + dx * t, cy = s.a.y + dy * t;
        if (Math.hypot(b.x - cx, b.y - cy) < b.r + 4 && Math.abs(b.y - b.py) + Math.abs(b.x - b.px) > 2.2) {
          breakStick(s);
        }
      }
    }
    // ground + point separation
    for (const p of points) {
      if (p.dead || p.pinned) continue;
      if (p.y > GROUND_Y - 3) { p.y = GROUND_Y - 3; p.px = p.x + (p.x - p.px) * -0.4; }
      if (p.x < 4) p.x = 4; if (p.x > W - 4) p.x = W - 4;
    }
    for (const b of balls) {
      for (const p of points) {
        if (p.dead || p.pinned) continue;
        const dx = p.x - b.x, dy = p.y - b.y;
        const d = Math.hypot(dx, dy), min = b.r + 5;
        if (d > 0.01 && d < min) { p.x = b.x + dx / d * min; p.y = b.y + dy / d * min; }
      }
    }
  }
  // debris drift
  for (const d of debris) {
    d.x += d.vx; d.y += d.vy; d.vy += 0.25; d.life--;
    if (d.y > GROUND_Y - 2) { d.y = GROUND_Y - 2; d.vy *= -0.3; d.vx *= 0.7; }
  }
  debris = debris.filter(d => d.life > 0);
}

function integrity() {
  const total = sticks.length;
  if (!total) return 100;
  const intact = sticks.filter(s => !s.broken).length;
  return Math.round(intact / total * 100);
}
function topHeight() {
  let top = GROUND_Y;
  for (const p of points) if (!p.dead && !p.pinned) top = Math.min(top, p.y);
  return Math.max(0, Math.round((GROUND_Y - top) / 10));
}
function startQuake(mag) {
  if (quake.t > 0) return;
  quake = { t: 150, dur: 150, amp: mag || 13 };
  quakesUsed++;
  resultShown = false;
  hideBanner();
}
function finishQuake() {
  const ig = integrity();
  resultGood = ig >= 70;
  resultText = resultGood
    ? 'STRUCTURE HELD!  ' + ig + '% INTACT  ·  TOP ' + topHeight() + 'm'
    : 'COLLAPSED!  ONLY ' + ig + '% INTACT  ·  REBUILD AND TRY AGAIN';
  resultShown = true;
  showBanner(resultText, resultGood);
}
function gust(dir) { wind = dir; windGust = 1; }

// --- rendering ---
function drawSky() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#7ec8f2'); g.addColorStop(0.55, '#cfeefb'); g.addColorStop(1, '#ffe9b8');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath(); ctx.arc(1120, 96, 44, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  for (const [cx, cy, s] of [[220, 110, 1], [640, 70, 1.4], [940, 150, 0.8]]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 26 * s, 0, 7); ctx.arc(cx + 30 * s, cy - 8, 22 * s, 0, 7);
    ctx.arc(cx + 58 * s, cy, 24 * s, 0, 7); ctx.fill();
  }
  // skyline
  ctx.fillStyle = '#9db8cc';
  let x = 0;
  const skyRng = mulberry32(7);
  while (x < W) { const bw = 60 + skyRng() * 90, bh = 60 + skyRng() * 130; ctx.fillRect(x, 430 - bh, bw, bh); x += bw + 8; }
  // bay water between the piers
  ctx.fillStyle = '#3f8fc4'; ctx.fillRect(262, GROUND_Y + 2, 758, H - GROUND_Y);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  for (let i = 0; i < 10; i++) {
    const wx = 300 + i * 72 + Math.sin(simTime * 0.03 + i) * 8;
    ctx.fillRect(wx, GROUND_Y + 22 + (i % 3) * 14, 34, 3);
  }
}
function drawGround() {
  ctx.fillStyle = '#7a5a34'; ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);
  ctx.fillStyle = '#8fae5d'; ctx.fillRect(0, GROUND_Y, W, 10);
  ctx.fillStyle = '#6b4c2a';
  ctx.fillRect(0, GROUND_Y, 262, 4); ctx.fillRect(1020, GROUND_Y, 260, 4);
  ctx.fillStyle = '#5d4126';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText('WEST PIER', 96, GROUND_Y + 46);
  ctx.fillText('EAST PIER', 1064, GROUND_Y + 46);
  ctx.fillText('THE BAY', 590, GROUND_Y + 46);
}
function render() {
  ctx.save();
  ctx.clearRect(0, 0, W, H);
  ctx.translate(shakeX, 0);
  drawSky();
  drawGround();
  // sticks
  for (const s of sticks) {
    if (s.broken) continue;
    ctx.strokeStyle = s.kind === 'steel' ? '#5c6b7a' : '#a9803e';
    ctx.lineWidth = s.kind === 'steel' ? 7 : 9;
    ctx.beginPath(); ctx.moveTo(s.a.x, s.a.y); ctx.lineTo(s.b.x, s.b.y); ctx.stroke();
    ctx.strokeStyle = s.kind === 'steel' ? '#7d8ea0' : '#c9a45c';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(s.a.x, s.a.y); ctx.lineTo(s.b.x, s.b.y); ctx.stroke();
  }
  // joints
  for (const p of points) {
    if (p.dead) continue;
    ctx.fillStyle = p.pinned ? '#d23b2e' : '#2f3a45';
    ctx.beginPath(); ctx.arc(p.x, p.y, p.pinned ? 7 : 5, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(p.x - 1.5, p.y - 1.5, 1.8, 0, 7); ctx.fill();
    if (p.pinned) {
      ctx.fillStyle = '#d23b2e';
      ctx.beginPath(); ctx.moveTo(p.x - 8, p.y + 8); ctx.lineTo(p.x + 8, p.y + 8); ctx.lineTo(p.x, p.y + 18); ctx.closePath(); ctx.fill();
    }
  }
  // balls
  for (const b of balls) {
    ctx.fillStyle = b.r >= 18 ? '#3a3f46' : '#e8b13c';
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7); ctx.fill();
    ctx.strokeStyle = '#22262b'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r - 2, 0, 7); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath(); ctx.arc(b.x - b.r * 0.3, b.y - b.r * 0.3, b.r * 0.25, 0, 7); ctx.fill();
  }
  // debris
  for (const d of debris) {
    ctx.globalAlpha = Math.min(1, d.life / 30);
    ctx.fillStyle = d.color;
    ctx.fillRect(d.x - 3, d.y - 2, 6, 4);
  }
  ctx.globalAlpha = 1;
  // ghost beam while dragging
  if (drag) {
    ctx.strokeStyle = '#1f7a3a'; ctx.lineWidth = 3; ctx.setLineDash([8, 6]);
    ctx.beginPath(); ctx.moveTo(drag.x0, drag.y0); ctx.lineTo(drag.x1, drag.y1); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#1f7a3a';
    ctx.beginPath(); ctx.arc(drag.x1, drag.y1, 6, 0, 7); ctx.fill();
  }
  // quake warning flash
  if (quake.t > 0) {
    ctx.fillStyle = 'rgba(210,59,46,' + (0.10 + 0.08 * Math.sin(simTime * 0.6)) + ')';
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
  updateHUD();
}

// --- HUD / banner (DOM) ---
const el = id => document.getElementById(id);
function updateHUD() {
  el('hud-parts').textContent = partsBuilt;
  el('hud-int').textContent = integrity() + '%';
  el('hud-height').textContent = topHeight() + 'm';
  el('hud-quakes').textContent = quakesUsed;
  el('hud-tool').textContent = tool.toUpperCase();
  el('quake-meter').style.width = (quake.t > 0 ? (quake.t / quake.dur * 100) : 0) + '%';
}
function showBanner(text, good) {
  const b = el('banner');
  b.textContent = (good ? '★ ' : '✖ ') + text;
  b.className = 'show ' + (good ? 'good' : 'bad');
}
function hideBanner() { const b = el('banner'); b.className = ''; }
function setTool(t) {
  tool = t;
  document.querySelectorAll('#toolbar button[data-tool]').forEach(b =>
    b.classList.toggle('active', b.dataset.tool === t));
  el('hint').textContent = HINTS[t] || '';
}
const HINTS = {
  beam: 'BEAM: drag from one joint to another — joints snap together. Wood bends, steel holds.',
  block: 'BLOCK: click to drop a braced crate. Stack them into towers.',
  ball: 'BALL: click to drop a heavy wrecking ball. It smashes beams on impact.',
  pin: 'PIN: click a joint to anchor it to the ground (red). Click again to free it.',
  erase: 'ERASER: click a beam or joint to remove it.',
  quake: 'QUAKE: shake the whole town and see what survives.',
};

// --- input ---
function canvasPos(e) {
  const r = cv.getBoundingClientRect();
  return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
}
cv.addEventListener('mousedown', e => {
  const p = canvasPos(e); mouse.down = true; mouse.x = p.x; mouse.y = p.y;
  if (tool === 'beam') {
    const j = nearestPoint(p.x, p.y, 26) || addPoint(p.x, p.y, false);
    drag = { x0: j.x, y0: j.y, x1: p.x, y1: p.y, from: j };
  } else if (tool === 'block') {
    addBlock(p.x, p.y, 46, 'wood');
  } else if (tool === 'ball') {
    addBall(p.x, Math.max(40, p.y - 60), 22);
  } else if (tool === 'pin') {
    const j = nearestPoint(p.x, p.y, 26);
    if (j) { j.pinned = !j.pinned; pins += j.pinned ? 1 : -1; }
  } else if (tool === 'erase') {
    const j = nearestPoint(p.x, p.y, 20);
    if (j) {
      j.dead = true;
      for (const s of sticks) if (s.a === j || s.b === j) s.broken = true;
    } else {
      let best = null, bd = 18;
      for (const s of sticks) {
        if (s.broken) continue;
        const mx = (s.a.x + s.b.x) / 2, my = (s.a.y + s.b.y) / 2;
        const d = Math.hypot(mx - p.x, my - p.y);
        if (d < bd) { bd = d; best = s; }
      }
      if (best) best.broken = true;
    }
  }
});
cv.addEventListener('mousemove', e => {
  const p = canvasPos(e); mouse.x = p.x; mouse.y = p.y;
  if (drag) {
    const j = nearestPoint(p.x, p.y, 26);
    drag.x1 = j ? j.x : p.x; drag.y1 = j ? j.y : p.y;
  }
});
window.addEventListener('mouseup', e => {
  if (!drag) { mouse.down = false; return; }
  const p = canvasPos(e);
  const j = nearestPoint(p.x, p.y, 26) || addPoint(p.x, p.y, false);
  if (j !== drag.from) addStick(drag.from, j, e.shiftKey ? 'steel' : 'wood');
  drag = null; mouse.down = false;
});
document.querySelectorAll('#toolbar button[data-tool]').forEach(b =>
  b.addEventListener('click', () => setTool(b.dataset.tool)));
el('btn-quake').addEventListener('click', () => startQuake(13));
el('btn-quake-big').addEventListener('click', () => startQuake(20));
el('btn-wind').addEventListener('click', () => gust(wind >= 0 ? -1 : 1));
el('btn-ball').addEventListener('click', () => { addBall(640 + (rng() - 0.5) * 200, 60, 26); });
el('btn-reset').addEventListener('click', () => { buildStarter(); hideBanner(); });
window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (k === '1') setTool('beam'); if (k === '2') setTool('block');
  if (k === '3') setTool('ball'); if (k === '4') setTool('pin');
  if (k === '5') setTool('erase');
  if (k === 'q') startQuake(13); if (k === 'e') startQuake(20);
  if (k === 'w') gust(1); if (k === 'r') { buildStarter(); hideBanner(); }
  if (k === ' ') { paused = !paused; e.preventDefault(); }
});

// --- scripted screenshot scenes (?shot=1..4): fixed steps, seeded, deterministic ---
function runShot(n) {
  buildStarter();
  if (n === 1) {
    // at rest: tower + bridge + toolbar, a beam mid-placement
    for (let i = 0; i < 40; i++) step();
    const a = nearestPoint(430, 536, 40) || points[10];
    drag = { x0: a.x, y0: a.y, x1: 560, y1: 470, from: a };
    setTool('beam');
  } else if (n === 2) {
    // mid-quake collapse: tower leaning, beams snapping, debris flying
    startQuake(20);
    for (let i = 0; i < 110; i++) step();
    setTool('quake');
  } else if (n === 3) {
    // build moment: fresh half-built tower + ghost beam + block in hand
    buildStarter();
    addBlock(206, GROUND_Y - 300, 46, 'wood');
    const a = nearestPoint(206, GROUND_Y - 300, 60) || points[0];
    drag = { x0: a.x, y0: a.y, x1: 330, y1: GROUND_Y - 330, from: a };
    for (let i = 0; i < 6; i++) step();
    setTool('block');
  } else {
    // result: quake finished, banner up, wreckage settled
    startQuake(16);
    for (let i = 0; i < 260; i++) step();
    setTool('beam');
  }
  render();
  window.__shotReady = true;
}

// --- boot ---
buildStarter();
setTool('beam');
const params = new URLSearchParams(location.search);
const shot = parseInt(params.get('shot') || '0', 10);
if (shot >= 1 && shot <= 4) {
  runShot(shot);
} else {
  render();
  (function loop() {
    if (!paused) step();
    render();
    requestAnimationFrame(loop);
  })();
}
