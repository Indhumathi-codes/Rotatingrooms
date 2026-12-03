(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const movesLabel = document.getElementById("movesLabel");
  const timerLabel = document.getElementById("timerLabel");
  const levelLabel = document.getElementById("levelLabel");
  const bestLabel = document.getElementById("bestLabel");
  const statusText = document.getElementById("statusText");
  const boardHint = document.getElementById("boardHint");
  const levelButtons = [...document.querySelectorAll(".level-button")];
  const TAU = Math.PI * 2;
  const DIRECTIONS = [
    { x: 0, y: -1, bit: 1, opposite: 4 },
    { x: 1, y: 0, bit: 2, opposite: 8 },
    { x: 0, y: 1, bit: 4, opposite: 1 },
    { x: -1, y: 0, bit: 8, opposite: 2 }
  ];

  const layouts = [
    {
      columns: 4,
      rows: 3,
      time: 0,
      path: [[0, 1], [1, 1], [1, 0], [2, 0], [2, 1], [3, 1]],
      rooms: [
        { x: 0, y: 0, mask: 10 }, { x: 1, y: 0, mask: 5 }, { x: 2, y: 0, mask: 10 }, { x: 3, y: 0, mask: 5 },
        { x: 0, y: 1, mask: 3 }, { x: 1, y: 1, mask: 3 }, { x: 2, y: 1, mask: 3 }, { x: 3, y: 1, mask: 3 },
        { x: 0, y: 2, mask: 5 }, { x: 1, y: 2, mask: 10 }, { x: 2, y: 2, mask: 5 }, { x: 3, y: 2, mask: 10 }
      ]
    },
    {
      columns: 5,
      rows: 3,
      time: 75,
      path: [[0, 1], [1, 1], [1, 0], [2, 0], [3, 0], [3, 1], [4, 1]],
      rooms: [
        { x: 0, y: 0, mask: 10 }, { x: 1, y: 0, mask: 5 }, { x: 2, y: 0, mask: 10 }, { x: 3, y: 0, mask: 5 }, { x: 4, y: 0, mask: 10 },
        { x: 0, y: 1, mask: 3 }, { x: 1, y: 1, mask: 3 }, { x: 2, y: 1, mask: 3 }, { x: 3, y: 1, mask: 3 }, { x: 4, y: 1, mask: 3 },
        { x: 0, y: 2, mask: 5 }, { x: 1, y: 2, mask: 10 }, { x: 2, y: 2, mask: 5 }, { x: 3, y: 2, mask: 10 }, { x: 4, y: 2, mask: 5 }
      ]
    }
  ];

  let levelIndex = 0;
  let rooms = [];
  let moves = 0;
  let secondsLeft = 0;
  let elapsed = 0;
  let lastBlockerStep = -1;
  let blockerCell = -1;
  let state = "playing";
  let boardGeometry = null;
  let lastFrameTime = performance.now();
  let dpr = 1;

  function rotateMask(mask) {
    return ((mask << 1) & 15) | ((mask >> 3) & 1);
  }

  function getTargetMask(path, pathIndex) {
    const [x, y] = path[pathIndex];
    let mask = 0;
    if (pathIndex === 0) mask |= 8;
    if (pathIndex === path.length - 1) mask |= 2;
    if (pathIndex > 0) {
      const [previousX, previousY] = path[pathIndex - 1];
      mask |= previousX < x ? 8 : previousX > x ? 2 : previousY < y ? 1 : 4;
    }
    if (pathIndex < path.length - 1) {
      const [nextX, nextY] = path[pathIndex + 1];
      mask |= nextX > x ? 2 : nextX < x ? 8 : nextY > y ? 4 : 1;
    }
    return mask;
  }

  function loadLevel(index) {
    levelIndex = index;
    const level = layouts[levelIndex];
    rooms = level.rooms.map((room, roomIndex) => {
      const pathIndex = level.path.findIndex(([x, y]) => x === room.x && y === room.y);
      const target = pathIndex >= 0 ? getTargetMask(level.path, pathIndex) : room.mask;
      const scramble = Math.floor(Math.random() * 3) + 1;
      let mask = target;
      for (let turn = 0; turn < (pathIndex >= 0 ? scramble : Math.floor(Math.random() * 4)); turn++) {
        mask = rotateMask(mask);
      }
      return { ...room, mask, target };
    });
    moves = 0;
    secondsLeft = level.time;
    elapsed = 0;
    lastBlockerStep = -1;
    blockerCell = -1;
    state = "playing";
    levelButtons.forEach((button, buttonIndex) => button.classList.toggle("active", buttonIndex === levelIndex));
    levelLabel.innerHTML = `${String(levelIndex + 1).padStart(2, "0")} <small>/ 02</small>`;
    statusText.textContent = levelIndex === 0 ? "No rush. Find the route." : "Watch the moving blockers.";
    boardHint.innerHTML = '<span class="hint-key">↻</span> CLICK A ROOM TO ROTATE';
    updateHud();
    draw();
  }

  function updateHud() {
    movesLabel.textContent = String(moves).padStart(2, "0");
    timerLabel.textContent = layouts[levelIndex].time ? `${Math.max(0, Math.ceil(secondsLeft))}s` : "∞";
    const best = localStorage.getItem(`rotating-rooms-best-${levelIndex}`);
    bestLabel.textContent = best === null ? "—" : `${best} MOVES`;
    timerLabel.style.color = secondsLeft <= 10 && layouts[levelIndex].time ? "#ff8c79" : "";
  }

  function cellIndex(x, y) {
    return y * layouts[levelIndex].columns + x;
  }

  function isConnected(start, goal) {
    const level = layouts[levelIndex];
    const queue = [start];
    const visited = new Set([start]);
    while (queue.length) {
      const current = queue.shift();
      const room = rooms[current];
      if (current === goal && (room.mask & 2)) return true;
      for (const direction of DIRECTIONS) {
        if (!(room.mask & direction.bit)) continue;
        const x = room.x + direction.x;
        const y = room.y + direction.y;
        if (x < 0 || x >= level.columns || y < 0 || y >= level.rows) continue;
        const nextIndex = cellIndex(x, y);
        const next = rooms[nextIndex];
        if (next.mask & direction.opposite && nextIndex !== blockerCell && !visited.has(nextIndex)) {
          visited.add(nextIndex);
          queue.push(nextIndex);
        }
      }
    }
    return false;
  }

  function checkWin() {
    const level = layouts[levelIndex];
    const start = cellIndex(level.path[0][0], level.path[0][1]);
    const goal = cellIndex(level.path[level.path.length - 1][0], level.path[level.path.length - 1][1]);
    if ((rooms[start].mask & 8) && blockerCell !== start && blockerCell !== goal && isConnected(start, goal)) {
      state = "won";
      const key = `rotating-rooms-best-${levelIndex}`;
      const prior = Number(localStorage.getItem(key));
      if (!prior || moves < prior) localStorage.setItem(key, String(moves));
      statusText.textContent = levelIndex === 0 ? "A clear route. Nicely done." : "You made it through the gauntlet.";
      boardHint.innerHTML = '<span class="hint-key">✓</span> ROUTE COMPLETE';
      updateHud();
      if (levelIndex === 0) setTimeout(() => {
        if (state === "won" && levelIndex === 0) statusText.textContent = "Level 1 clear — try the gauntlet.";
      }, 1400);
    }
  }

  function getCanvasSize() {
    const rect = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { width: rect.width, height: rect.height };
  }

  function roundRect(x, y, width, height, radius) {
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
  }

  function drawRoom(room, index, geometry, isLit) {
    const { x, y, size, gap, pad } = geometry;
    const left = pad + room.x * (size + gap);
    const top = pad + room.y * (size + gap);
    const cx = left + size / 2;
    const cy = top + size / 2;
    const activeBlocker = index === blockerCell && levelIndex === 1;

    roundRect(left, top, size, size, 6);
    ctx.fillStyle = isLit ? "#1b3c39" : "#182431";
    ctx.fill();
    ctx.strokeStyle = isLit ? "rgba(120, 240, 193, .8)" : "#2b3b49";
    ctx.lineWidth = isLit ? 1.3 : 1;
    ctx.stroke();

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const lineColor = isLit ? "#78f0c1" : "#455966";
    const stroke = Math.max(3, size * .058);
    const outer = size * .38;
    const inner = size * .16;
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = stroke;
    for (let direction = 0; direction < 4; direction++) {
      if (!(room.mask & DIRECTIONS[direction].bit)) continue;
      const angle = direction * Math.PI / 2 - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
      ctx.lineTo(cx + Math.cos(angle) * outer, cy + Math.sin(angle) * outer);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(2, stroke * .57), 0, TAU);
    ctx.fillStyle = lineColor;
    ctx.fill();
    ctx.restore();

    if (activeBlocker) {
      ctx.save();
      ctx.fillStyle = "rgba(9, 14, 20, .79)";
      roundRect(left + 3, top + 3, size - 6, size - 6, 5);
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 181, 107, .8)";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      roundRect(left + 6, top + 6, size - 12, size - 12, 4);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#ffb56b";
      ctx.font = `500 ${Math.max(8, size * .13)}px "DM Mono", monospace`;
      ctx.textAlign = "center";
      ctx.fillText("BLOCKED", cx, cy + size * .27);
      ctx.restore();
    }

    if (state === "playing") {
      ctx.fillStyle = "#647582";
      ctx.font = `500 ${Math.max(8, size * .12)}px "DM Mono", monospace`;
      ctx.textAlign = "right";
      ctx.fillText(String(index + 1).padStart(2, "0"), left + size - 8, top + 14);
    }
  }

  function draw() {
    const { width, height } = getCanvasSize();
    if (!width || !height) return;
    ctx.clearRect(0, 0, width, height);
    const level = layouts[levelIndex];
    const pad = 8;
    const gap = Math.min(12, width * .018);
    const size = Math.min((width - pad * 2 - gap * (level.columns - 1)) / level.columns,
      (height - pad * 2 - gap * (level.rows - 1)) / level.rows);
    const boardWidth = size * level.columns + gap * (level.columns - 1);
    const boardHeight = size * level.rows + gap * (level.rows - 1);
    const geometry = { size, gap, pad: Math.max(pad, (width - boardWidth) / 2) };
    geometry.top = Math.max(pad, (height - boardHeight) / 2);
    geometry.padY = geometry.top;
    boardGeometry = { ...geometry, width, height };

    const startIndex = cellIndex(level.path[0][0], level.path[0][1]);
    const goalIndex = cellIndex(level.path[level.path.length - 1][0], level.path[level.path.length - 1][1]);
    const routeRooms = state === "won" ? new Set(level.path.map(([x, y]) => cellIndex(x, y))) : new Set();
    for (let index = 0; index < rooms.length; index++) {
      const room = rooms[index];
      const originalPad = geometry.pad;
      geometry.pad = originalPad;
      const adjustedRoom = { ...room, y: room.y + (geometry.padY - geometry.pad) / (size + gap) };
      drawRoom(adjustedRoom, index, geometry, routeRooms.has(index));
    }
    drawPort(startIndex, "IN", "left", "#78f0c1", geometry);
    drawPort(goalIndex, "OUT", "right", "#ffb56b", geometry);

    if (state === "won" || state === "lost") drawOverlay(width, height);
  }

  function drawPort(index, label, side, color, geometry) {
    const room = rooms[index];
    const left = geometry.pad + room.x * (geometry.size + geometry.gap);
    const top = geometry.padY + room.y * (geometry.size + geometry.gap);
    const y = top + geometry.size / 2;
    const x = side === "left" ? left : left + geometry.size;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + (side === "left" ? -12 : 0), y);
    ctx.lineTo(x + (side === "left" ? 0 : 12), y);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + (side === "left" ? -13 : 13), y, 3, 0, TAU);
    ctx.fill();
    ctx.font = '500 8px "DM Mono", monospace';
    ctx.textAlign = side === "left" ? "left" : "right";
    ctx.fillText(label, side === "left" ? left + 7 : left + geometry.size - 7, top + 13);
  }

  function drawOverlay(width, height) {
    ctx.fillStyle = "rgba(8, 13, 19, .74)";
    ctx.fillRect(0, 0, width, height);
    ctx.textAlign = "center";
    ctx.fillStyle = state === "won" ? "#78f0c1" : "#ff8c79";
    ctx.font = '600 23px "Space Grotesk", sans-serif';
    ctx.fillText(state === "won" ? "ROUTE CONNECTED" : "TIME IS UP", width / 2, height / 2 - 7);
    ctx.fillStyle = "#c0cbcf";
    ctx.font = '11px "DM Sans", sans-serif';
    ctx.fillText(state === "won" ? `${moves} rotations · press restart to play again` : "Press restart to try again", width / 2, height / 2 + 17);
  }

  function tick(now) {
    const delta = Math.min((now - lastFrameTime) / 1000, .1);
    lastFrameTime = now;
    if (state === "playing") {
      elapsed += delta;
      if (layouts[levelIndex].time) {
        secondsLeft -= delta;
        if (secondsLeft <= 0) {
          secondsLeft = 0;
          state = "lost";
          statusText.textContent = "Time ran out. Reset and give it another go.";
          boardHint.innerHTML = '<span class="hint-key">↻</span> RESTART TO TRY AGAIN';
        }
      }
      if (levelIndex === 1) {
        const step = Math.floor(elapsed / 1.7);
        if (step !== lastBlockerStep) {
          lastBlockerStep = step;
          const endpoints = new Set([
            cellIndex(layouts[levelIndex].path[0][0], layouts[levelIndex].path[0][1]),
            cellIndex(layouts[levelIndex].path.at(-1)[0], layouts[levelIndex].path.at(-1)[1])
          ]);
          const blockerPath = rooms.map((_, index) => index).filter(index => !endpoints.has(index));
          blockerCell = blockerPath[step % blockerPath.length];
          checkWin();
        }
      }
      updateHud();
    }
    draw();
    requestAnimationFrame(tick);
  }

  function rotateRoomAt(x, y) {
    if (state !== "playing" || !boardGeometry) return;
    const { size, gap, pad, padY } = boardGeometry;
    const col = Math.floor((x - pad) / (size + gap));
    const row = Math.floor((y - padY) / (size + gap));
    if (col < 0 || col >= layouts[levelIndex].columns || row < 0 || row >= layouts[levelIndex].rows) return;
    const localX = (x - pad) % (size + gap);
    const localY = (y - padY) % (size + gap);
    if (localX > size || localY > size) return;
    const index = cellIndex(col, row);
    rooms[index].mask = rotateMask(rooms[index].mask);
    moves++;
    updateHud();
    checkWin();
    draw();
  }

  canvas.addEventListener("click", event => {
    const rect = canvas.getBoundingClientRect();
    rotateRoomAt(event.clientX - rect.left, event.clientY - rect.top);
  });
  canvas.addEventListener("keydown", event => {
    if (event.key.toLowerCase() === "r") loadLevel(levelIndex);
  });
  document.getElementById("restartButton").addEventListener("click", () => loadLevel(levelIndex));
  levelButtons.forEach(button => button.addEventListener("click", () => loadLevel(Number(button.dataset.level))));
  window.addEventListener("resize", draw);

  loadLevel(0);
  requestAnimationFrame(tick);
})();
