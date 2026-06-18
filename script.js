(() => {
  "use strict";
  const PRESETS = {
    beginner: { rows: 9, cols: 9, mines: 10 },
    intermediate: { rows: 16, cols: 16, mines: 40 },
    expert: { rows: 16, cols: 30, mines: 99 },
  };
  const state = {
    difficulty: "beginner",
    custom: { rows: 12, cols: 12, mines: 20 },
    board: [],
    rows: 0,
    cols: 0,
    mines: 0,
    started: false,
    over: false,
    won: false,
    flags: 0,
    time: 0,
    timerId: null,
  };
  const $ = (id) => document.getElementById(id);
  const boardEl = $("board");
  const timerEl = $("timer");
  const mineCountEl = $("mineCount");
  const resetBtn = $("resetBtn");
  const themeBtn = $("themeBtn");
  const customCfg = $("customCfg");
  const leadersEl = $("leaders");
  const leaderKeyEl = $("leaderKey");
  // ---- Theme ----
  const savedDark = localStorage.getItem("ms-dark") === "1";
  if (savedDark) document.documentElement.classList.add("dark");
  updateThemeBtn();
  themeBtn.addEventListener("click", () => {
    const dark = document.documentElement.classList.toggle("dark");
    localStorage.setItem("ms-dark", dark ? "1" : "0");
    updateThemeBtn();
  });
  function updateThemeBtn() {
    const dark = document.documentElement.classList.contains("dark");
    themeBtn.textContent = dark ? "☀️ Light" : "🌙 Dark";
  }
  // ---- Difficulty ----
  document.querySelectorAll("#difficulty .chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#difficulty .chip").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.difficulty = btn.dataset.diff;
      customCfg.hidden = state.difficulty !== "custom";
      newGame();
    });
  });
  $("applyBtn").addEventListener("click", () => {
    state.custom.rows = clamp(+$("cRows").value || 9, 5, 30);
    state.custom.cols = clamp(+$("cCols").value || 9, 5, 30);

    const maxMines = getCustomMinesMax(state.custom.rows, state.custom.cols);
    state.custom.mines = clamp(+$("cMines").value || 10, 1, maxMines);

    newGame();
  });

  function getCustomMinesMax(rows, cols) {
    const total = rows * cols;
    // Keep first click always safe by reserving a 3x3 area (max forbidden area ~9 cells).
    // If board is very small, still ensure at least 1 mine possible.
    return Math.max(1, total - 9);
  }

  resetBtn.addEventListener("click", newGame);
  $("clearLeaders").addEventListener("click", () => {
    const all = loadLeaders();
    delete all[leaderKey()];
    localStorage.setItem("ms-leaders", JSON.stringify(all));
    renderLeaders();
  });
  function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }
  function getCfg() {
    return state.difficulty === "custom" ? state.custom : PRESETS[state.difficulty];
  }
  function leaderKey() {
    const c = getCfg();
    return state.difficulty === "custom" ? `custom-${c.rows}x${c.cols}-${c.mines}` : state.difficulty;
  }
  // ---- Game ----
  function newGame() {
    const cfg = getCfg();
    state.rows = cfg.rows;
    state.cols = cfg.cols;
    state.mines = cfg.mines;
    state.board = Array.from({ length: cfg.rows }, () =>
      Array.from({ length: cfg.cols }, () => ({
        mine: false, revealed: false, flagged: false, adjacent: 0,
      })),
    );
    state.started = false;
    state.over = false;
    state.won = false;
    state.flags = 0;
    state.time = 0;
    if (state.timerId) { clearInterval(state.timerId); state.timerId = null; }
    resetBtn.textContent = "🙂";
    renderBoard();
    updateHud();
    renderLeaders();
  }
  function placeMines(safeR, safeC) {
    const forbidden = new Set();
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const r = safeR + dr, c = safeC + dc;
      if (inBounds(r, c)) forbidden.add(r * state.cols + c);
    }
    const max = Math.min(state.mines, state.rows * state.cols - forbidden.size);
    let placed = 0;
    while (placed < max) {
      const idx = Math.floor(Math.random() * state.rows * state.cols);
      if (forbidden.has(idx)) continue;
      const r = Math.floor(idx / state.cols), c = idx % state.cols;
      if (state.board[r][c].mine) continue;
      state.board[r][c].mine = true;
      placed++;
    }
    for (let r = 0; r < state.rows; r++) for (let c = 0; c < state.cols; c++) {
      if (state.board[r][c].mine) continue;
      let n = 0;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        if (inBounds(r + dr, c + dc) && state.board[r + dr][c + dc].mine) n++;
      }
      state.board[r][c].adjacent = n;
    }
  }
  function inBounds(r, c) {
    return r >= 0 && c >= 0 && r < state.rows && c < state.cols;
  }
  function flood(r, c) {
    const stack = [[r, c]];
    while (stack.length) {
      const [cr, cc] = stack.pop();
      if (!inBounds(cr, cc)) continue;
      const cell = state.board[cr][cc];
      if (cell.revealed || cell.flagged || cell.mine) continue;
      cell.revealed = true;
      if (cell.adjacent === 0) {
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++)
          if (dr || dc) stack.push([cr + dr, cc + dc]);
      }
    }
  }
  function reveal(r, c) {
    if (state.over) return;
    const cell = state.board[r][c];
    if (cell.revealed || cell.flagged) return;
    if (!state.started) {
      placeMines(r, c);
      state.started = true;
      startTimer();
    }
    if (cell.mine) {
      for (const row of state.board) for (const cc of row) if (cc.mine) cc.revealed = true;
      endGame(false);
      return;
    }
    flood(r, c);
    if (checkWin()) endGame(true);
    renderBoard();
  }
  function toggleFlag(r, c) {
    if (state.over) return;
    const cell = state.board[r][c];
    if (cell.revealed) return;
    cell.flagged = !cell.flagged;
    state.flags += cell.flagged ? 1 : -1;
    updateHud();
    renderBoard();
  }
  function checkWin() {
    for (const row of state.board) for (const c of row)
      if (!c.mine && !c.revealed) return false;
    return true;
  }
  function startTimer() {
    state.timerId = setInterval(() => {
      state.time++;
      updateHud();
    }, 1000);
  }
  function endGame(won) {
    state.over = true;
    state.won = won;
    if (state.timerId) { clearInterval(state.timerId); state.timerId = null; }

    // Normalize end-state UI so flags don't remain interactive-looking after reveal.
    if (won) {
      for (const row of state.board) {
        for (const cell of row) {
          if (cell.mine) cell.flagged = true;
        }
      }
    } else {
      for (const row of state.board) {
        for (const cell of row) {
          // keep revealed mines, but remove flag styling for clarity
          cell.flagged = false;
        }
      }
    }

    resetBtn.textContent = won ? "😎" : "💀";
    renderBoard();

    if (won) {
      setTimeout(() => {
        const name = prompt(`You won in ${state.time}s! Enter your name:`, "Player") || "Anonymous";
        const all = loadLeaders();
        const key = leaderKey();
        const list = (all[key] || []).concat({
          name, time: state.time, date: new Date().toLocaleDateString(),
        }).sort((a, b) => a.time - b.time).slice(0, 10);
        all[key] = list;
        localStorage.setItem("ms-leaders", JSON.stringify(all));
        renderLeaders();
      }, 50);
    }
  }
  // ---- Render ----
  function renderBoard() {
    const size = state.cols > 20 ? 26 : state.cols > 12 ? 30 : 34;
    boardEl.style.gridTemplateColumns = `repeat(${state.cols}, ${size}px)`;
    boardEl.innerHTML = "";
    for (let r = 0; r < state.rows; r++) {
      for (let c = 0; c < state.cols; c++) {
        const cell = state.board[r][c];
        const el = document.createElement("div");
        el.className = "cell";
        el.style.width = el.style.height = size + "px";
        el.style.fontSize = size * 0.5 + "px";
        if (cell.revealed) {
          el.classList.add("revealed");
          if (cell.mine) { el.classList.add("mine"); el.textContent = "💣"; }
          else if (cell.adjacent > 0) {
            el.classList.add("c" + cell.adjacent);
            el.textContent = cell.adjacent;
          }
        } else if (cell.flagged) {
          el.classList.add("flag");
          el.textContent = "🚩";
        }
        el.addEventListener("click", () => reveal(r, c));
        el.addEventListener("contextmenu", (e) => { e.preventDefault(); toggleFlag(r, c); });
        boardEl.appendChild(el);
      }
    }
  }
  function updateHud() {
    const left = state.mines - state.flags;
    mineCountEl.textContent = "💣 " + String(left).padStart(3, "0");
    timerEl.textContent = "⏱ " + String(state.time).padStart(3, "0");
  }
  function loadLeaders() {
    try { return JSON.parse(localStorage.getItem("ms-leaders") || "{}"); }
    catch { return {}; }
  }
  function renderLeaders() {
    const all = loadLeaders();
    const key = leaderKey();
    leaderKeyEl.textContent = key;
    const list = all[key] || [];
    leadersEl.innerHTML = "";
    if (list.length === 0) {
      const li = document.createElement("li");
      li.textContent = "No scores yet. Win a game!";
      li.style.color = "var(--muted)";
      li.style.borderBottom = "none";
      leadersEl.appendChild(li);
      return;
    }
    list.forEach((l, i) => {
      const li = document.createElement("li");
      li.innerHTML = `<span><span class="rank">${i + 1}.</span>${escapeHtml(l.name)}</span><span class="time">${l.time}s</span>`;
      leadersEl.appendChild(li);
    });
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  newGame();
})();