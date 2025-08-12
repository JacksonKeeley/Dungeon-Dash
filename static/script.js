
// ===== Global client state (for animations, mini-map, messages) =====
let prev = null;           // previous state snapshot (for diffs/anim)
let explored = new Set();  // "x,y" strings of discovered tiles
let tileSize = 0;          // computed per render
let boardPx = 0;           // board size in pixels
let gridSize = 0;          // N x N
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlayTitle");
const overlaySub = document.getElementById("overlaySub");
const overlayBtn = document.getElementById("overlayBtn");
const gameGroup = document.getElementById("gameGroup"); // NEW
const board = document.getElementById("board");
const boardWrap = document.getElementById("boardWrap");
const statsEl = document.getElementById("stats");
const msgEl = document.getElementById("message");
const miniCanvas = document.getElementById("miniCanvas");
const mctx = miniCanvas.getContext("2d");
const fsHud = document.getElementById("fsHud"); // 👈 HUD overlay
const hiScoreEl = document.getElementById("hiScore");
const overlayLast = document.getElementById("overlayLast");
const overlayHigh = document.getElementById("overlayHigh");



function showOverlay(type) {
  if (type === "gameover") {
    overlayTitle.textContent = "💀 Game Over";
    overlaySub.textContent = "Press Start to try again";
  } else if (type === "victory") {
    overlayTitle.textContent = "🏆 You Won!";
    overlaySub.textContent = "Press Start to play again";
  }
  // Assume latest state is in `prev` (renderGrid just set it)
  if (prev) {
    overlayLast.textContent = `Last Run: ${prev.score}`;
    overlayHigh.textContent = `High Score: ${hiScore}`;
  }
  overlay.hidden = false;
  overlay.style.display = "grid";
}

function hideOverlay() { overlay.hidden = true; }

overlayBtn.addEventListener("click", () => {
  startGame();
  hideOverlay();
});

// ===== Helpers =====
// ===== High Score (localStorage) =====
const HI_KEY = "dd_high_score_v1";
let hiScore = Number(localStorage.getItem(HI_KEY) || 0);
function updateHiScoreUI() {
  hiScoreEl.textContent = `🥇 High Score: ${hiScore}`;
}
function maybeSaveHighScore(currentScore) {
  if (currentScore > hiScore) {
    hiScore = currentScore;
    localStorage.setItem(HI_KEY, String(hiScore));
    updateHiScoreUI();
    showFloat("🏆 New High Score!", "#ffd166");
  }
}


// (optional) add a quick reset function if you want a reset button later
function resetHighScore() {
  hiScore = 0;
  localStorage.setItem(HI_KEY, "0");
  updateHiScoreUI();
  showFloat("High score reset", "#8be9fd");
}


function hitFlash() {
  gameGroup.classList.remove("hitFlash"); // restart animation if spammed
  // force reflow trick to restart CSS animation
  void gameGroup.offsetWidth;
  gameGroup.classList.add("hitFlash");
}


function hpBarHTML(hp, max) {
  return `
    <span>❤️ HP</span>
    <div id="hpBar"><div id="hpFill" style="width:${Math.max(0, Math.min(100, (hp/max)*100))}%"></div></div>
    <span>${hp}/${max}</span>
  `;
}


const keyDir = (k) => {
  const s = k.toLowerCase();
  if (k === "ArrowUp" || s === "w") return "N";
  if (k === "ArrowDown" || s === "s") return "S";
  if (k === "ArrowLeft" || s === "a") return "W";
  if (k === "ArrowRight" || s === "d") return "E";
  return null;
};
function hearts(hp, max) {
  const full = "❤️".repeat(Math.max(0, hp));
  const empty = "🖤".repeat(Math.max(0, max - hp));
  return full + empty;
}

function showOverlay(type) {
  if (type === "gameover") {
    overlayTitle.textContent = "💀 Game Over";
    overlaySub.textContent = "Press Start to try again";
  } else if (type === "victory") {
    overlayTitle.textContent = "🏆 You Won!";
    overlaySub.textContent = "Press Start to play again";
  }
  overlay.hidden = false;
  overlay.style.display = "grid";   // 👈 ensure visible
}

function hideOverlay() {
  overlay.hidden = true;
  overlay.style.display = "none";   // 👈 ensure hidden
}

function showFloat(text, color = "#fff") {
  const m = document.createElement("div");
  m.className = "msg";
  m.style.top = "10px";
  m.style.color = color;
  m.textContent = text;
  boardWrap.appendChild(m);
  setTimeout(() => m.remove(), 950);
}

// Recompute tile size to fill area
function computeLayout(n) {
  gridSize = n;
  const w = boardWrap.clientWidth;
  const h = boardWrap.clientHeight;
  boardPx = Math.min(w, h); // keep square
  tileSize = boardPx / n;
  board.style.setProperty("--tile", `${tileSize}px`);
}

// Convert grid into positioned emoji tiles; animate movement smoothly
function renderGrid(state) {
  const n = state.size;
  if (gridSize !== n) computeLayout(n);

  // Explore: any non-fog tile becomes explored
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const ch = state.grid[y][x];
      if (ch !== "░░") explored.add(`${x},${y}`);
    }
  }

  // Build a map of characters to positions (for player & visible monsters anim)
  const entities = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const ch = state.grid[y][x];
      if (ch === "░░") continue;
      entities.push({ x, y, ch });
    }
  }

  // Previous positions for anim (by char+coord key). For simplicity we animate player and visible monsters/items.
  const prevKey = new Map();
  if (prev && prev.grid && prev.size === n) {
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const ch = prev.grid[y][x];
        if (ch !== "░░") prevKey.set(`${ch}`, { x, y });
      }
    }
  }

  // Render: clear then add tiles
  board.innerHTML = "";
  board.style.width = `${boardPx}px`;
  board.style.height = `${boardPx}px`;

  entities.forEach(({ x, y, ch }) => {
    const d = document.createElement("div");
    d.className = "tile";
    d.textContent = ch;

    // initial position (from prev char if exists) for transition
    let from = prevKey.get(`${ch}`);
    if (!from) from = { x, y };
    // place at 'from'
    d.style.transform = `translate(${from.x * tileSize}px, ${from.y * tileSize}px)`;
    // after paint, move to actual for smooth animation
    requestAnimationFrame(() => {
      d.style.transform = `translate(${x * tileSize}px, ${y * tileSize}px)`;
    });

    // dim generic floor slightly to make entities pop
    if (ch === "⬜") d.style.opacity = 0.85;

    board.appendChild(d);
  });

  // Mini-map paint
  drawMini(n, state);

  // HUD
  statsEl.textContent = `Level: ${state.level} | HP: ${state.hp} | Score: ${state.score} | Sword: ${state.has_sword ? "🗡" : "❌"}`;

// HUD (above grid): Score, Level, HP bar, Sword
fsHud.innerHTML = `
  <span>📜 Level: <strong>${state.level}</strong></span>
  <span>🏆 Score: <strong>${state.score}</strong></span>
  <span>🥇 High: <strong>${hiScore}</strong></span>
  <span class="hpWrap">${hpBarHTML(state.hp, state.max_hp)}</span>
  <span>🗡 Sword: <strong>${state.has_sword ? "Yes" : "No"}</strong></span>
`;

// After we've injected, adjust HP fill (keeps animation smooth on updates)
const hpFill = document.getElementById("hpFill");
if (hpFill) {
  hpFill.style.width = `${Math.max(0, Math.min(100, (state.hp / state.max_hp) * 100))}%`;
}
 // Fullscreen overlay status (shows button, stays in fullscreen)
if (state.status === "gameover") {
  if (!prev || prev.status !== "gameover") {
    maybeSaveHighScore(state.score);             // updates hiScore from localStorage
  }
  overlayLast.textContent = `Last Run: ${state.score}`;   // <-- use current state
  overlayHigh.textContent = `High Score: ${hiScore}`;
  showOverlay("gameover");
} else if (state.status === "victory") {
  if (!prev || prev.status !== "victory") {
    maybeSaveHighScore(state.score);
  }
  overlayLast.textContent = `Last Run: ${state.score}`;
  overlayHigh.textContent = `High Score: ${hiScore}`;
  showOverlay("victory");
} else {
  hideOverlay();
  msgEl.textContent = "";
}


 // Floating messages & SFX based on diffs
if (prev) {
  if (state.score > prev.score) { showFloat("+10 💎", "#00ffa6"); sfxPickup(); }
  if (state.hp < prev.hp) { showFloat("−1 HP", "#ff6161"); sfxHit(); sfxGrowl(); hitFlash(); }
  if (!prev.has_sword && state.has_sword) { showFloat("Picked up 🗡", "#ffd166"); sfxSword(); }
  if (state.level > prev.level) { showFloat(`Level ${state.level}`, "#8be9fd"); }
}

if (state.sword_used) {
  sfxSword();
}

  prev = state;
}


function drawMini(n, state) {
  const pad = 6;
  const W = miniCanvas.width, H = miniCanvas.height;
  mctx.clearRect(0, 0, W, H);
  const cells = n;
  const cw = (W - pad * 2) / cells;
  const ch = (H - pad * 2) / cells;

  // explored cells
  mctx.fillStyle = "#2c2c2c";
  mctx.fillRect(0, 0, W, H);
  explored.forEach((key) => {
    const [x, y] = key.split(",").map(Number);
    mctx.fillStyle = "#3b3b3b";
    mctx.fillRect(pad + x * cw, pad + y * ch, cw - 1, ch - 1);
  });

  // current visible overlay (brighter)
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (state.grid[y][x] !== "░░") {
        mctx.fillStyle = "#555";
        mctx.fillRect(pad + x * cw, pad + y * ch, cw - 1, ch - 1);
      }
    }
  }

  // draw player
  // find player in grid (🧍)
  outer: for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (state.grid[y][x] === "🧍") {
        mctx.fillStyle = "#00ffa6";
        mctx.fillRect(pad + x * cw, pad + y * ch, cw - 1, ch - 1);
        break outer;
      }
    }
  }
}

// ===== Networking =====
function updateState() {
  fetch("/state")
    .then(r => r.json())
    .then((s) => renderGrid(s));
}

function startGame() {
    try { audio().resume(); } catch(e){}
    hideOverlay(); 
  explored.clear();
  prev = null;
  fetch("/start", { method: "POST" })
    .then(r => r.json())
    .then(() => updateState());
}

// ===== Input: movement + fullscreen =====

// ===== Sound Effects (WebAudio) =====
let actx;
function audio() { if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)(); return actx; }

function tone(freq=440, dur=0.12, type="sine", gain=0.06) {
  const a = audio();
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.value = gain;
  o.connect(g); g.connect(a.destination);
  const now = a.currentTime;
  o.start(now);
  o.stop(now + dur);
  // quick fade out
  g.gain.setValueAtTime(gain, now + Math.max(0, dur - 0.05));
  g.gain.linearRampToValueAtTime(0.0001, now + dur);
}

function sfxPickup() { tone(880, 0.08, "triangle", 0.07); setTimeout(()=>tone(1175,0.08,"triangle",0.06), 60); }
function sfxSword()  { tone(350, 0.05, "square", 0.06); setTimeout(()=>tone(700,0.08,"square",0.05), 40); }
function sfxHit()    { tone(120, 0.10, "sawtooth", 0.08); }
function sfxGrowl()  { tone(90,  0.20, "sawtooth", 0.05); }
function sfxGameOver(){ tone(330, 0.20, "sine", 0.06); setTimeout(()=>tone(220,0.35,"sine",0.06), 160); }

// Prime audio on first user gesture (keydown/click) due to autoplay policies
["keydown", "click"].forEach(ev => {
  window.addEventListener(ev, () => { try { audio().resume(); } catch(e){} }, { once:true });
});


document.addEventListener("keydown", (e) => {
  // Fullscreen toggle
  if (e.key.toLowerCase() === "f") {
    toggleFullscreen();
    return;
  }
  const dir = keyDir(e.key);
  if (!dir) return;
  // block movement if game over/won (we’ll trust server too)
  if (prev && (prev.status === "gameover" || prev.status === "victory")) return;

  fetch("/move", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ dir })
  }).then(() => updateState());
});

// Fullscreen
function toggleFullscreen() {
  const root = document.documentElement;
  const target = gameGroup || boardWrap;  // prefer the wrapper
  if (!document.fullscreenElement) {
    (target.requestFullscreen || root.requestFullscreen).call(target || root);
  } else {
    (document.exitFullscreen || document.webkitExitFullscreen)?.call(document);
  }
}


// Resize handling: recompute tile size and re-render (no new state fetch needed)
window.addEventListener("resize", () => {
  if (!prev) return;
  computeLayout(prev.size);
  renderGrid(prev);
});

// Auto start on load
document.addEventListener("DOMContentLoaded", () => {
    hideOverlay();
    updateHiScoreUI();
    startGame();
});
