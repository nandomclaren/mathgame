'use strict';

/* ============================================================
   DADOS DO JOGO
   ============================================================ */
const STORAGE_KEY = 'tabuada-espacial:v1';

const PLAYERS = [
  { id: 'sarah', name: 'Sarah', color: '#ffb703' },
  { id: 'sophia', name: 'Sophia', color: '#4cc9f0' },
  { id: 'teste', name: 'TESTE', color: '#7fd8d8' },
];

// x,y em % dentro do map-wrap (mesmo layout em zigue-zague aprovado na prévia)
const PLANETS = [
  { id: 'mercurio', name: 'Mercúrio', phases: 3, x: 24, y: 10, node: '#9c9c9c',
    bg: ['#5c5c5c', '#3a3a3a', '#232323'],
    ball: { c: '#d6d6d6', t: '#222' } },
  { id: 'venus', name: 'Vênus', phases: 4, x: 58, y: 17, node: '#e8c07d',
    bg: ['#c99a4e', '#8a6a2e', '#5c4520'],
    ball: { c: '#ffe1a3', t: '#3a2c08' } },
  { id: 'terra', name: 'Terra', phases: 5, x: 22, y: 26, node: '#4c8bf5',
    bg: ['#2f7c4d', '#1c5233', '#123a24'],
    ball: { c: '#8fd6a8', t: '#0d3a20' } },
  { id: 'marte', name: 'Marte', phases: 6, x: 55, y: 35, node: '#e8623a',
    bg: ['#8a3618', '#5e2410', '#3a1608'],
    ball: { c: '#f2b774', t: '#2b1400' } },
  { id: 'jupiter', name: 'Júpiter', phases: 7, x: 26, y: 45, node: '#d9a066',
    bg: ['#b97a4a', '#8a5730', '#5c3a1e'],
    ball: { c: '#e8c9a0', t: '#3a2410' } },
  { id: 'saturno', name: 'Saturno', phases: 8, x: 61, y: 53, node: '#e8d9a0',
    bg: ['#c9b676', '#96813f', '#6b5c2a'],
    ball: { c: '#f5ecc9', t: '#3a3110' } },
  { id: 'urano', name: 'Urano', phases: 9, x: 28, y: 64, node: '#7fd8d8',
    bg: ['#4fb8b8', '#2f8a8a', '#1c5c5c'],
    ball: { c: '#b9f0f0', t: '#0d3a3a' } },
  { id: 'netuno', name: 'Netuno', phases: 10, x: 55, y: 74, node: '#4c6fe8',
    bg: ['#3450b8', '#1f3480', '#121f52'],
    ball: { c: '#a8bdf5', t: '#101a42' } },
];

const TOTAL_PHASES = PLANETS.reduce((s, p) => s + p.phases, 0); // 52

/* ============================================================
   ESTADO / PERSISTÊNCIA
   ============================================================ */
let state = { players: {} };

function loadState() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (raw && typeof raw === 'object') return raw;
  } catch (e) { /* ignore */ }
  return { players: {} };
}
function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}
function getPlayerData(playerId) {
  if (!state.players[playerId]) state.players[playerId] = { seenIntro: false, combos: {} };
  return state.players[playerId];
}
function getComboProgress(playerId, comboKey) {
  const pdata = getPlayerData(playerId);
  if (!pdata.combos[comboKey]) {
    pdata.combos[comboKey] = {
      planets: PLANETS.map(() => ({ completed: false, faseIndex: 0 })),
    };
  }
  return pdata.combos[comboKey];
}
function nodeStatus(progress, idx) {
  if (progress.planets[idx].completed) return 'completed';
  if (idx === 0 || progress.planets[idx - 1].completed) return 'current';
  return 'locked';
}

/* ============================================================
   MATEMÁTICA DO JOGO (contas, dificuldade, pontuação)
   ============================================================ */
function buildFactPool(tables) {
  const pool = [];
  tables.forEach(b => {
    for (let a = 1; a <= 10; a++) pool.push({ a, b, answer: a * b });
  });
  return pool;
}
function randomFact(pool) { return pool[Math.floor(Math.random() * pool.length)]; }

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function generateOptions(fact, count) {
  const { a, b, answer } = fact;
  const candidates = new Set();
  const push = v => { if (v > 0 && v !== answer) candidates.add(v); };
  push(answer + b); push(answer - b);
  push(answer + a); push(answer - a);
  push((a + 1) * b); push((a - 1) * b);
  push(a * (b + 1)); push(a * (b - 1));
  push(answer + 1); push(answer - 1);
  push(answer + 2); push(answer - 2);
  push(answer + b * 2); push(answer - b * 2);
  let arr = shuffle(Array.from(candidates));
  let guard = 0;
  while (arr.length < count - 1 && guard < 50) {
    guard++;
    const v = answer + (Math.floor(Math.random() * 12) - 6);
    if (v > 0 && v !== answer && !arr.includes(v)) arr.push(v);
  }
  const distractors = arr.slice(0, count - 1);
  return shuffle([...distractors, answer]);
}

function phasesBefore(planetIdx) {
  let n = 0;
  for (let i = 0; i < planetIdx; i++) n += PLANETS[i].phases;
  return n;
}
function absoluteFaseNumber(planetIdx, faseIdx) { return phasesBefore(planetIdx) + faseIdx + 1; }
function lerp(a, b, t) { return a + (b - a) * t; }
function neededCorrect(n) { return Math.round(lerp(5, 25, (n - 1) / (TOTAL_PHASES - 1))); }
function totalTimeFor(n) { return 60 + neededCorrect(n) * 6; } // segundos (fase 1: 60 + 5*6 = 90s)
function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
function roundDecisionTime(streak) { return clamp(6 - streak * 0.4, 2.2, 8); }

/* ============================================================
   AJUDANTES DE UI
   ============================================================ */
const app = document.getElementById('app');
const REDUCE_MOTION = matchMedia('(prefers-reduced-motion: reduce)').matches;

function flashBanner(text, ms) {
  ms = ms || 1500;
  const el = document.getElementById('flash-banner');
  el.querySelector('span').textContent = text;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), ms);
}

function flyRocket(cb) {
  if (REDUCE_MOTION) { cb(); return; }
  const overlay = document.getElementById('transition-overlay');
  overlay.hidden = false;
  overlay.classList.add('fly');
  setTimeout(() => { cb(); }, 420);
  setTimeout(() => { overlay.classList.remove('fly'); overlay.hidden = true; }, 820);
}

function fmtTime(sec) {
  sec = Math.max(0, Math.ceil(sec));
  const m = Math.floor(sec / 60), s = sec % 60;
  return m + ':' + String(s).padStart(2, '0');
}

/* ============================================================
   TELA 1/2: SELEÇÃO DE JOGADORA E TABUADAS
   ============================================================ */
let selState = { playerId: null, tables: new Set() };
const session = {};

function goToSelect() {
  selState = { playerId: null, tables: new Set() };
  renderSelect();
}

function renderSelect() {
  app.innerHTML = `
    <div class="screen select-wrap stars">
      <div class="sel-head">
        <div class="eyebrow">Tabuada Espacial</div>
        <h1>Quem vai pilotar hoje?</h1>
      </div>
      <div class="sel-section">
        <h3>Jogadora</h3>
        <div class="players">${PLAYERS.map(playerCardHtml).join('')}</div>
      </div>
      <div class="sel-section">
        <h3>Tabuadas desta missão</h3>
        <div class="tables-grid">${tableChipsHtml()}</div>
      </div>
      <div class="cta-row">
        <button class="btn-primary" id="start-btn" ${canStart() ? '' : 'disabled'}>Começar Missão 🚀</button>
        <div class="hint">Escolha 1 jogadora e pelo menos 1 tabuada</div>
      </div>
    </div>`;

  app.querySelectorAll('.player-card').forEach(el => {
    el.addEventListener('click', () => { selState.playerId = el.dataset.id; renderSelect(); });
  });
  app.querySelectorAll('.table-chip').forEach(el => {
    el.addEventListener('click', () => {
      const n = Number(el.dataset.n);
      if (selState.tables.has(n)) selState.tables.delete(n); else selState.tables.add(n);
      renderSelect();
    });
  });
  const startBtn = document.getElementById('start-btn');
  if (startBtn) startBtn.addEventListener('click', handleStart);
}

function playerCardHtml(p) {
  const selected = selState.playerId === p.id;
  const pdata = state.players[p.id];
  const progressLabel = pdata && pdata.seenIntro ? 'Já em missão' : 'Primeira missão';
  return `
    <div class="player-card${selected ? ' selected' : ''}" data-id="${p.id}">
      <div class="avatar" style="background:${p.color};">${p.name[0]}</div>
      <div class="name">${p.name}</div>
      <div class="progress">${progressLabel}</div>
    </div>`;
}
function tableChipsHtml() {
  let html = '';
  for (let n = 1; n <= 12; n++) {
    const selected = selState.tables.has(n);
    html += `<div class="table-chip${selected ? ' selected' : ''}" data-n="${n}">${n}</div>`;
  }
  return html;
}
function canStart() { return !!selState.playerId && selState.tables.size > 0; }

function handleStart() {
  if (!canStart()) return;
  const playerId = selState.playerId;
  const tables = Array.from(selState.tables).sort((a, b) => a - b);
  const comboKey = tables.join(',');
  session.playerId = playerId;
  session.comboKey = comboKey;
  session.tables = tables;
  session.factPool = buildFactPool(tables);

  const pdata = getPlayerData(playerId);
  const playerName = PLAYERS.find(p => p.id === playerId).name;
  if (!pdata.seenIntro) {
    renderStory(playerName, () => { pdata.seenIntro = true; saveState(); renderMap(); });
  } else {
    renderMap();
  }
}

/* ============================================================
   TELA: HISTÓRIA (primeira vez)
   ============================================================ */
function renderStory(playerName, onContinue) {
  app.innerHTML = `
    <div class="screen story-screen stars">
      <div class="story-bg"></div>
      <div class="story-content">
        <div class="earth"></div>
        <div class="story-rocket float">
          <svg width="92" height="116" viewBox="0 0 72 90">
            <ellipse cx="36" cy="82" rx="12" ry="16" fill="#ff9f4a"/>
            <path d="M36 4c14 12 18 34 14 54-1 7-4 13-14 18-10-5-13-11-14-18-4-20 0-42 14-54z" fill="#e7ecff"/>
            <path d="M36 4c14 12 18 34 14 54-1 7-4 13-14 18V4z" fill="#c7d0ff"/>
            <circle cx="36" cy="38" r="9" fill="#4cc9f0"/>
            <circle cx="36" cy="38" r="9" fill="none" stroke="#1a2156" stroke-width="2"/>
            <path d="M22 46c-8 2-11 12-11 22 8-3 14-9 16-16z" fill="#ff6b6b"/>
            <path d="M50 46c8 2 11 12 11 22-8-3-14-9-16-16z" fill="#ff6b6b"/>
            <path d="M28 74c1 7 4 11 8 13 4-2 7-6 8-13-3 3-13 3-16 0z" fill="#ffb703"/>
          </svg>
        </div>
        <div class="story-text">
          <div class="eyebrow">Missão Sistema Solar</div>
          <p>A exploradora <span class="name">${escapeHtml(playerName)}</span> parte para a aventura mais ousada da raça humana: chegar até Urano!</p>
        </div>
        <div class="story-hint">toque para continuar</div>
      </div>
    </div>`;
  app.querySelector('.story-screen').addEventListener('click', onContinue, { once: true });
}
function escapeHtml(s) { return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

/* ============================================================
   TELA: MAPA DO SISTEMA SOLAR
   ============================================================ */
function renderMap() {
  const progress = getComboProgress(session.playerId, session.comboKey);
  const playerName = PLAYERS.find(p => p.id === session.playerId).name;

  const sol = { x: 10, y: 4 };
  const points = [sol, ...PLANETS.map(p => ({ x: p.x, y: p.y }))];
  const polyline = points.map(pt => `${pt.x},${pt.y}`).join(' ');

  const nodesHtml = PLANETS.map((planet, idx) => {
    const status = nodeStatus(progress, idx);
    const entry = progress.planets[idx];
    const sub = status === 'completed' ? `${planet.phases}/${planet.phases} fases`
      : status === 'current' ? `${entry.faseIndex}/${planet.phases} fases`
      : `${planet.phases} fases`;
    const inner = status === 'completed'
      ? '<span class="check">✓</span>'
      : status === 'locked' ? '<span class="lock">🔒</span>' : '';
    const dotBg = status === 'locked' ? '' : `background:${planet.node};`;
    return `
      <button class="node ${status}" data-idx="${idx}" style="left:${planet.x}%; top:${planet.y}%;" ${status === 'locked' ? 'disabled' : ''}>
        ${status === 'current' ? '<span class="rocket-mini float">🚀</span>' : ''}
        <div class="dot${status === 'current' ? ' pulse' : ''}" style="${dotBg}">${inner}</div>
        <div class="label">${planet.name}</div>
        <div class="sub">${sub}</div>
      </button>`;
  }).join('');

  app.innerHTML = `
    <div class="screen map-screen stars">
      <div class="map-topbar">
        <button class="link-btn" id="back-select">← trocar jogadora / tabuadas</button>
      </div>
      <div class="map-head">
        <h1>Sistema Solar de ${escapeHtml(playerName)}</h1>
        <p>Tabuadas desta missão: ${session.tables.join(', ')}. Complete um planeta para liberar o próximo.</p>
      </div>
      <div class="map-wrap">
        <svg class="path-line" viewBox="0 0 100 100" preserveAspectRatio="none">
          <polyline points="${polyline}" fill="none" stroke="#3a4390" stroke-width="0.6" stroke-dasharray="2,2"/>
        </svg>
        <div class="sun" style="left:${sol.x}%; top:${sol.y}%;"></div>
        ${nodesHtml}
      </div>
    </div>`;

  document.getElementById('back-select').addEventListener('click', goToSelect);
  app.querySelectorAll('.node').forEach(el => {
    if (el.disabled) return;
    el.addEventListener('click', () => enterPlanet(Number(el.dataset.idx)));
  });
}

/* ============================================================
   FLUXO DO PLANETA: REVISÃO -> COLETA (várias fases) -> FIM
   ============================================================ */
function enterPlanet(idx) {
  const progress = getComboProgress(session.playerId, session.comboKey);
  const entry = progress.planets[idx];
  session.planetIdx = idx;
  session.faseIdx = entry.completed ? 0 : entry.faseIndex;
  flyRocket(() => beginReview(idx));
}

/* ---------- Parte 1: revisão ---------- */
let reviewLocked = false;
let reviewTimeout = null;
function beginReview(idx) {
  session.reviewPool = session.factPool;
  session.reviewIdx = 0;
  reviewLocked = false;
  flashBanner('HORA DA REVISÃO!');
  drawReviewStep();
}
function drawReviewStep() {
  if (session.reviewIdx >= session.reviewPool.length) {
    startCollectFase(session.planetIdx, session.faseIdx);
    return;
  }
  const fact = session.reviewPool[session.reviewIdx];
  const options = generateOptions(fact, 3);
  app.innerHTML = `
    <div class="screen review-view stars">
      <button class="pause-btn" id="pause-open" aria-label="Pausar">⏸</button>
      <div class="review-progress">Revisão · ${session.reviewIdx + 1} de ${session.reviewPool.length}</div>
      <div class="clipboard-scene">
        <div class="clipboard">
          <div class="clip-row" id="clip-row">${fact.a} × ${fact.b} = ?</div>
          <div class="answers">
            ${options.map(v => `<button class="bubble" data-v="${v}">${v}</button>`).join('')}
          </div>
          <div class="feedback-line" id="feedback"></div>
        </div>
        <svg class="glove" viewBox="0 0 130 70">
          <path d="M20 8c50-14 90 4 100 20 6 10 4 24-8 30-10-8-8-20-16-24-14 20-58 16-84 2-14-8-12-24 8-28z" fill="#e7ecff"/>
          <path d="M20 8c50-14 90 4 100 20" fill="none" stroke="#c7d0ff" stroke-width="3"/>
        </svg>
      </div>
    </div>`;
  app.querySelectorAll('.bubble').forEach(el => {
    el.addEventListener('click', () => onReviewAnswer(fact, Number(el.dataset.v), el));
  });
  const pauseBtn = document.getElementById('pause-open');
  if (pauseBtn) pauseBtn.addEventListener('click', () => openPause('review'));
}
function onReviewAnswer(fact, value, el) {
  if (reviewLocked) return;
  const feedback = document.getElementById('feedback');
  if (value === fact.answer) {
    reviewLocked = true;
    el.classList.add('correct');
    document.getElementById('clip-row').textContent = `${fact.a} × ${fact.b} = ${fact.answer}`;
    feedback.textContent = 'MUITO BEM!';
    feedback.className = 'feedback-line show good';
    reviewTimeout = setTimeout(() => { reviewLocked = false; session.reviewIdx++; drawReviewStep(); }, 900);
  } else {
    el.classList.add('wrong', 'shake');
    feedback.textContent = 'QUASE!';
    feedback.className = 'feedback-line show bad';
    reviewTimeout = setTimeout(() => {
      el.classList.remove('wrong', 'shake');
      feedback.className = 'feedback-line';
    }, 800);
  }
}

/* ---------- Parte 2: coleta ---------- */
const collect = {};

function startCollectFase(planetIdx, faseIdx) {
  const planet = PLANETS[planetIdx];
  const n = absoluteFaseNumber(planetIdx, faseIdx);
  collect.planet = planet;
  collect.planetIdx = planetIdx;
  collect.faseIdx = faseIdx;
  collect.needed = neededCorrect(n);
  collect.totalTime = totalTimeFor(n);
  collect.timeRemaining = collect.totalTime;
  collect.fuel = 0;
  collect.streak = 0;
  collect.roundLocked = false;
  clearAllCollectTimers();

  renderCollectShell();
  flashBanner('HORA DA COLETA!');
  collect.faseInterval = setInterval(tickFaseTimer, 100);
  collect.spawnTimeout = setTimeout(nextRound, 1200);
}

function clearAllCollectTimers() {
  clearInterval(collect.faseInterval);
  clearTimeout(collect.spawnTimeout);
  clearTimeout(collect.decisionTimeout);
  clearTimeout(collect.feedbackTimeout);
  clearTimeout(collect.rollOutTimeout);
  collect.roundLocked = true; // impede que uma bolinha clicada tardiamente ainda dispare algo
}

function renderCollectShell() {
  const planet = collect.planet;
  const craters = [
    { w: 60, h: 60, l: 8, t: 16 }, { w: 38, h: 38, l: 82, t: 20 },
    { w: 46, h: 46, l: 14, t: 74 }, { w: 70, h: 70, l: 86, t: 70 },
    { w: 30, h: 30, l: 50, t: 8 },
  ];
  const cratersHtml = craters.map((c, i) => `
    <div class="crater-top" style="width:${c.w}px; height:${c.h}px; left:${c.l}%; top:${c.t}%;
      background:radial-gradient(circle at 35% 32%, ${planet.bg[0]} 0%, ${planet.bg[1]} 55%, ${planet.bg[2]} 100%);
      box-shadow:inset 0 0 0 2px ${planet.bg[0]}80;"></div>`).join('');

  app.innerHTML = `
    <div class="screen collect-view" style="background:radial-gradient(ellipse 90% 70% at 50% 46%, ${planet.bg[0]} 0%, ${planet.bg[1]} 55%, ${planet.bg[2]} 100%);">
      ${cratersHtml}
      <button class="pause-btn" id="pause-open" aria-label="Pausar">⏸</button>
      <div class="fuel-bar-wrap">
        <div class="fuel-bar"><div class="fuel-fill" id="fuel-fill"></div></div>
        <div class="fuel-label" id="fuel-label">Combustível · 0 / ${collect.needed}</div>
      </div>
      <div class="timer-badge" id="timer-badge">${fmtTime(collect.timeRemaining)}</div>
      <div class="conta-top" id="conta-top">${planet.name}</div>
      <div class="round-timer-wrap hidden" id="round-timer-wrap"><div class="round-timer-fill" id="round-timer-fill"></div></div>
      <div class="collect-feedback" id="collect-feedback"></div>
      <div id="balls-holder"></div>
    </div>`;
  const pauseBtn = document.getElementById('pause-open');
  if (pauseBtn) pauseBtn.addEventListener('click', () => openPause('collect'));
}

function tickFaseTimer() {
  collect.timeRemaining -= 0.1;
  const badge = document.getElementById('timer-badge');
  if (badge) {
    badge.textContent = fmtTime(collect.timeRemaining);
    badge.classList.toggle('low', collect.timeRemaining <= 10);
  }
  if (collect.timeRemaining <= 0) {
    clearAllCollectTimers();
    finishFaseFail();
  }
}

function updateFuelBar() {
  const fill = document.getElementById('fuel-fill');
  const label = document.getElementById('fuel-label');
  if (fill) fill.style.width = clamp((collect.fuel / collect.needed) * 100, 0, 100) + '%';
  if (label) label.textContent = `Combustível · ${collect.fuel} / ${collect.needed}`;
}

const CORNERS = [{ x: 8, y: 20 }, { x: 92, y: 20 }, { x: 8, y: 88 }, { x: 92, y: 88 }];
// grade 2x2 com espaçamento generoso pra bola de 64px nunca sobrepor a vizinha
const CENTER_SLOTS = [{ x: 36, y: 44 }, { x: 64, y: 44 }, { x: 36, y: 64 }, { x: 64, y: 64 }];

function nextRound() {
  if (collect.fuel >= collect.needed) { finishFaseSuccess(); return; }
  const fact = randomFact(session.factPool);
  const options = generateOptions(fact, 4);
  collect.currentFact = fact;
  collect.currentOptions = options;
  collect.roundLocked = false;

  const conta = document.getElementById('conta-top');
  if (conta) conta.textContent = `${fact.a} × ${fact.b} = ?`;
  const feedback = document.getElementById('collect-feedback');
  if (feedback) feedback.className = 'collect-feedback';
  const wrap = document.getElementById('round-timer-wrap');
  if (wrap) wrap.classList.add('hidden');

  collect.spawnTimeout = setTimeout(() => spawnBalls(fact, options), 1600);
}

function spawnBalls(fact, options) {
  const holder = document.getElementById('balls-holder');
  if (!holder) return;
  holder.innerHTML = '';
  const corners = shuffle(CORNERS);
  const ball = collect.planet.ball;
  collect.ballEls = options.map((value, i) => {
    const corner = corners[i];
    const el = document.createElement('button');
    el.className = 'ball';
    el.textContent = value;
    el.style.background = ball.c;
    el.style.color = ball.t;
    el.style.left = corner.x + '%';
    el.style.top = corner.y + '%';
    el.style.transform = 'translate(-50%,-50%) scale(.5)';
    el.style.opacity = '.85';
    el.dataset.corner = JSON.stringify(corner);
    el.dataset.value = value;
    holder.appendChild(el);
    return el;
  });

  requestAnimationFrame(() => {
    collect.ballEls.forEach((el, i) => {
      const slot = CENTER_SLOTS[i];
      el.style.left = slot.x + '%';
      el.style.top = slot.y + '%';
      el.style.transform = 'translate(-50%,-50%) scale(1)';
      el.style.opacity = '1';
    });
  });

  collect.ballEls.forEach(el => {
    el.addEventListener('click', () => onBallClick(fact, Number(el.dataset.value), el));
  });

  setTimeout(startRoundTimer, 520);
}

function startRoundTimer() {
  const dt = roundDecisionTime(collect.streak);
  const wrap = document.getElementById('round-timer-wrap');
  const fill = document.getElementById('round-timer-fill');
  if (!wrap || !fill) return;
  wrap.classList.remove('hidden');
  fill.style.transition = 'none';
  fill.style.transform = 'scaleX(1)';
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      fill.style.transition = `transform ${dt}s linear`;
      fill.style.transform = 'scaleX(0)';
    });
  });
  collect.decisionTimeout = setTimeout(() => {
    if (!collect.roundLocked) onBallClick(collect.currentFact, null, null);
  }, dt * 1000);
}

function onBallClick(fact, value, el) {
  if (collect.roundLocked) return;
  collect.roundLocked = true;
  clearTimeout(collect.decisionTimeout);
  const timerWrap = document.getElementById('round-timer-wrap');
  if (timerWrap) timerWrap.classList.add('hidden');

  const feedback = document.getElementById('collect-feedback');
  if (!feedback) return; // tela já mudou (ex: fase acabou no meio da transição)
  const correct = value === fact.answer;

  if (correct) {
    el.classList.add('correct');
    feedback.textContent = 'MUITO BEM!';
    feedback.className = 'collect-feedback show good';
    collect.streak = Math.max(collect.streak, 0) + 1;
    collect.fuel++;
    updateFuelBar();
    spawnDust(el);
    const conta = document.getElementById('conta-top');
    if (conta) conta.textContent = `${fact.a} × ${fact.b} = ${fact.answer}`;
  } else if (value != null) {
    el.classList.add('wrong', 'shake');
    feedback.textContent = 'QUASE!';
    feedback.className = 'collect-feedback show bad';
    collect.streak = Math.min(collect.streak, 0) - 1;
  } else {
    feedback.textContent = 'PERDEU ESSA!';
    feedback.className = 'collect-feedback show bad';
    collect.streak = Math.min(collect.streak, 0) - 1;
  }

  collect.feedbackTimeout = setTimeout(() => {
    rollBallsOut();
    collect.rollOutTimeout = setTimeout(() => { nextRound(); }, 550);
  }, 700);
}

function rollBallsOut() {
  (collect.ballEls || []).forEach(el => {
    const corner = JSON.parse(el.dataset.corner || '{}');
    if (corner.x != null) { el.style.left = corner.x + '%'; el.style.top = corner.y + '%'; }
    el.classList.add('rolling-out');
  });
  setTimeout(() => {
    const holder = document.getElementById('balls-holder');
    if (holder) holder.innerHTML = '';
  }, 520);
}

function spawnDust(ballEl) {
  const fuelWrap = document.getElementById('fuel-bar-wrap') || document.querySelector('.fuel-bar-wrap');
  const collectView = document.querySelector('.collect-view');
  if (!ballEl || !fuelWrap || !collectView || REDUCE_MOTION) return;
  const viewRect = collectView.getBoundingClientRect();
  const ballRect = ballEl.getBoundingClientRect();
  const fuelRect = fuelWrap.getBoundingClientRect();
  const startX = ballRect.left + ballRect.width / 2 - viewRect.left;
  const startY = ballRect.top + ballRect.height / 2 - viewRect.top;
  const endX = fuelRect.left + fuelRect.width / 2 - viewRect.left;
  const endY = fuelRect.top + fuelRect.height / 2 - viewRect.top;

  for (let i = 0; i < 7; i++) {
    const dot = document.createElement('div');
    dot.className = 'dust';
    dot.style.left = startX + 'px';
    dot.style.top = startY + 'px';
    dot.style.transition = 'transform .6s ease, opacity .6s ease';
    collectView.appendChild(dot);
    const jitterX = (Math.random() - 0.5) * 30;
    const jitterY = (Math.random() - 0.5) * 30;
    requestAnimationFrame(() => {
      dot.style.transform = `translate(${endX - startX + jitterX}px, ${endY - startY + jitterY}px)`;
      dot.style.opacity = '0';
    });
    setTimeout(() => dot.remove(), 650);
  }
}

/* ---------- Fim de fase ---------- */
function finishFaseSuccess() {
  clearAllCollectTimers();
  const elapsed = collect.totalTime - collect.timeRemaining;
  const speedFraction = clamp(1 - elapsed / collect.totalTime, 0, 1);
  // pontuação = base garantida por completar a fase + bônus por velocidade (nunca 0 numa fase concluída)
  const score = collect.needed + Math.round(collect.needed * speedFraction);

  const progress = getComboProgress(session.playerId, session.comboKey);
  const entry = progress.planets[collect.planetIdx];
  entry.faseIndex = Math.max(entry.faseIndex, collect.faseIdx + 1);
  const planetDone = entry.faseIndex >= collect.planet.phases;
  if (planetDone) entry.completed = true;
  saveState();

  renderEndView({
    kind: 'success',
    title: 'BOA! DECOLANDO!',
    icon: '🚀',
    scoreLabel: `${score} pts`,
    scoreSub: `${collect.needed} acertos${planetDone ? ' · planeta concluído!' : ''}`,
    primaryLabel: 'Continuar',
    onPrimary: () => {
      if (planetDone) flyRocket(renderMap);
      else flyRocket(() => startCollectFase(collect.planetIdx, collect.faseIdx + 1));
    },
    onSecondary: goToSelect,
  });
}

function finishFaseFail() {
  renderEndView({
    kind: 'fail',
    title: 'QUE PENA, VAMOS DE NOVO?',
    icon: '🪨',
    scoreLabel: `${collect.fuel} / ${collect.needed}`,
    scoreSub: 'combustível coletado',
    primaryLabel: 'Recomeçar',
    onPrimary: () => startCollectFase(collect.planetIdx, collect.faseIdx),
    onSecondary: goToSelect,
  });
}

function renderEndView(cfg) {
  app.innerHTML = `
    <div class="screen end-view ${cfg.kind} stars">
      <div class="end-icon">${cfg.icon}</div>
      <h1>${cfg.title}</h1>
      <div class="score-box">
        <div class="num">${cfg.scoreLabel}</div>
        <div class="lbl">${cfg.scoreSub}</div>
      </div>
      <div class="end-btns">
        <button class="btn-primary" id="end-primary">${cfg.primaryLabel}</button>
        <button class="btn-secondary" id="end-secondary">Sair</button>
      </div>
    </div>`;
  document.getElementById('end-primary').addEventListener('click', cfg.onPrimary);
  document.getElementById('end-secondary').addEventListener('click', cfg.onSecondary);
}

/* ============================================================
   PAUSA
   ============================================================ */
let pauseContext = null; // 'review' | 'collect'

function openPause(context) {
  pauseContext = context;
  if (context === 'collect') {
    clearAllCollectTimers(); // congela o tempo da fase e cancela a rodada em andamento
  } else if (context === 'review') {
    clearTimeout(reviewTimeout);
    reviewLocked = true;
  }
  document.getElementById('pause-overlay').classList.remove('hidden');
}
function hidePauseOverlay() {
  document.getElementById('pause-overlay').classList.add('hidden');
}
function onPauseContinue() {
  hidePauseOverlay();
  if (pauseContext === 'collect') {
    collect.roundLocked = false;
    collect.faseInterval = setInterval(tickFaseTimer, 100);
    nextRound(); // retoma com uma rodada nova; tempo total e combustível ficam como estavam
  } else if (pauseContext === 'review') {
    reviewLocked = false;
  }
  pauseContext = null;
}
function onPauseRestart() {
  hidePauseOverlay();
  if (pauseContext === 'collect') {
    startCollectFase(collect.planetIdx, collect.faseIdx);
  } else if (pauseContext === 'review') {
    session.reviewIdx = 0;
    reviewLocked = false;
    drawReviewStep();
  }
  pauseContext = null;
}
function onPauseExit() {
  hidePauseOverlay();
  pauseContext = null;
  goToSelect();
}

/* ============================================================
   INIT
   ============================================================ */
document.addEventListener('DOMContentLoaded', () => {
  state = loadState();
  document.getElementById('pause-continue').addEventListener('click', onPauseContinue);
  document.getElementById('pause-restart').addEventListener('click', onPauseRestart);
  document.getElementById('pause-exit').addEventListener('click', onPauseExit);
  renderSelect();
});
