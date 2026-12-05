// 커맨드 따라하기: 상대가 보여준 커맨드 순서를 기억했다가 똑같이 눌러요.
// 글자·그림·난이도는 settings.js 에서 바꿔요. 이 파일은 고칠 필요 없어요.
import S from './settings.js';

const $ = (id) => document.getElementById(id);
const ASSETS = './assets/';
const TONES = [330, 392, 494, 587, 659, 784];

const bridge = window.EventBridge || { difficulty: null, inSite: false, report() {} };
const levelKey = S.levels[bridge.difficulty] ? bridge.difficulty : Object.keys(S.levels)[0];
const L = S.levels[levelKey];
const cmds = S.commands.slice(0, Math.min(Math.max(L.commandCount || 4, 2), S.commands.length));

let seq = [];
let pos = 0;
let lives = L.lives;
let state = 'ready';   // ready | show | input | end
let run = 0;           // 다시 시작하면 진행 중이던 연출을 멈추려고 써요
let audio = null;

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const line = (key) => pick(S.lines[key] || ['']);

function sleep(ms, id) {
  return new Promise((resolve, reject) => setTimeout(() => (id === run ? resolve() : reject('stop')), ms));
}

// 그림 파일이 있는지 처음에 한 번만 확인해 둬요 (없으면 fallback 글자)
const loaded = new Map();
function preload(file) {
  if (!file) return Promise.resolve(false);
  if (!loaded.has(file)) {
    loaded.set(file, new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(true);
      img.onerror = () => resolve(false);
      img.src = ASSETS + file;
    }));
  }
  return loaded.get(file);
}
const ok = new Set();

function face(c) {
  const el = document.createElement('div');
  el.className = 'cmd-face';
  el.style.setProperty('--c', c.color);
  if (ok.has(c.image)) {
    const img = new Image();
    img.alt = '';
    img.src = ASSETS + c.image;
    el.append(img);
  } else {
    el.textContent = c.fallback || '?';
  }
  return el;
}

function setupScene() {
  $('hudLevel').textContent = levelKey;
  $('oppName').textContent = S.opponent.name || '';
  $('bubbleText').textContent = line('intro');

  const opp = $('opponent');
  if (ok.has(S.opponent.image)) {
    const img = new Image();
    img.alt = S.opponent.name || '';
    img.src = ASSETS + S.opponent.image;
    opp.replaceChildren(img);
  } else {
    const span = document.createElement('div');
    span.className = 'opponent__fallback';
    span.textContent = S.opponent.fallback || '';
    opp.replaceChildren(span);
  }
  if (ok.has(S.background)) $('game').style.backgroundImage = `url("${ASSETS + S.background}")`;

  const pad = $('pad');
  pad.classList.toggle('six', cmds.length > 4);
  pad.replaceChildren(...cmds.map((c, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cmd-btn';
    b.disabled = true;
    b.style.setProperty('--c', c.color);
    b.setAttribute('aria-label', c.label || `커맨드 ${i + 1}`);
    b.append(face(c));
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); press(i); });
    // 키보드(PC)로 누를 때
    b.addEventListener('click', (e) => { if (e.detail === 0) press(i); });
    return b;
  }));
  updateHud();
}

function updateHud() {
  $('hudRound').textContent = `${Math.max(seq.length, L.startLength)} / ${L.goal}개`;
  $('hudLives').textContent = '♥'.repeat(Math.max(lives, 0)) + '♡'.repeat(Math.max(L.lives - lives, 0));
  $('progress').replaceChildren(...seq.map((_, i) => {
    const dot = document.createElement('i');
    if (i < pos) dot.className = 'on';
    return dot;
  }));
}

function beep(i, ms = 180) {
  if (!audio) return;
  const t = audio.currentTime;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = 'square';
  osc.frequency.value = TONES[i % TONES.length];
  gain.gain.setValueAtTime(0.06, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + ms / 1000);
  osc.connect(gain).connect(audio.destination);
  osc.start(t);
  osc.stop(t + ms / 1000);
}

function anim(name) {
  const el = $('opponent');
  el.classList.remove('act', 'hit', 'happy');
  void el.offsetWidth;
  el.classList.add(name);
}

function setPad(enabled) {
  $('pad').classList.toggle('wait', !enabled);
  for (const b of $('pad').children) b.disabled = !enabled;
}

function flash(i, ms) {
  const b = $('pad').children[i];
  b.classList.add('lit');
  setTimeout(() => b.classList.remove('lit'), ms);
}

function nextCmd() {
  let n;
  do n = Math.floor(Math.random() * cmds.length);
  while (seq.length && n === seq[seq.length - 1]);
  return n;
}

async function showSequence() {
  const id = run;
  state = 'show';
  pos = 0;
  setPad(false);
  updateHud();
  const box = $('bubbleCmd');
  try {
    await sleep(900, id);
    $('bubbleText').textContent = line('watch');
    await sleep(500, id);
    for (const n of seq) {
      box.replaceChildren(face(cmds[n]));
      box.classList.remove('pop');
      void box.offsetWidth;
      box.classList.add('pop');
      anim('act');
      if (L.lightButtons) flash(n, L.showMs * 0.8);
      beep(n, Math.min(L.showMs * 0.8, 300));
      await sleep(L.showMs, id);
      box.replaceChildren();
      await sleep(Math.max(120, L.showMs * 0.35), id);
    }
    $('bubbleText').textContent = line('yourTurn');
    state = 'input';
    setPad(true);
  } catch { /* 다시 시작해서 멈춘 연출 */ }
}

function press(i) {
  if (state !== 'input') return;
  flash(i, 150);
  beep(i);
  if (seq[pos] === i) {
    pos++;
    updateHud();
    if (pos < seq.length) return;
    if (seq.length >= L.goal) return finish(true);
    $('bubbleText').textContent = line('correct');
    anim('happy');
    seq.push(nextCmd());
    showSequence();
  } else {
    lives--;
    anim('hit');
    updateHud();
    if (lives <= 0) return finish(false);
    $('bubbleText').textContent = line('wrong');
    showSequence();
  }
}

function finish(win) {
  state = 'end';
  setPad(false);
  $('bubbleText').textContent = line(win ? 'clear' : 'fail');
  if (win) anim('happy');
  bridge.report(win);
  setTimeout(() => {
    $('overlayTitle').textContent = win ? '클리어! 🎉' : '아쉬워요';
    $('overlayText').textContent = win
      ? `커맨드 ${L.goal}개를 모두 따라 했어요.` + (bridge.inSite ? ' 보상은 이벤트 화면에서 확인해요.' : '')
      : `커맨드 ${seq.length}개에서 멈췄어요. 다시 도전해 봐요!`;
    $('overlayBtn').textContent = '다시 하기';
    $('overlay').classList.add('show');
  }, 900);
}

function start() {
  if (S.sound && !audio) {
    try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch { audio = null; }
  }
  if (audio && audio.state === 'suspended') audio.resume();
  run++;
  lives = L.lives;
  seq = [];
  for (let k = 0; k < L.startLength; k++) seq.push(nextCmd());
  $('bubbleCmd').replaceChildren();
  $('overlay').classList.remove('show');
  showSequence();
}

async function init() {
  const btn = $('overlayBtn');
  btn.disabled = true;
  const files = [S.opponent.image, S.background, ...cmds.map((c) => c.image)];
  const res = await Promise.all(files.map(preload));
  files.forEach((f, i) => { if (res[i]) ok.add(f); });
  setupScene();
  btn.disabled = false;
  btn.addEventListener('click', start);
}

init();
