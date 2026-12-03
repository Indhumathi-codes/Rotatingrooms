(() => {
  "use strict";

  const core = window.RotatingRoomsCore;
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const statusText = document.getElementById("statusText");
  const boardHint = document.getElementById("boardHint");
  const restartButton = document.getElementById("restartButton");
  const nextLevelButton = document.getElementById("nextLevelButton");
  const mainMenu = document.getElementById("mainMenu");
  const instructionsScreen = document.getElementById("instructionsScreen");
  const gameScreen = document.getElementById("gameScreen");
  const playGameButton = document.getElementById("playGameButton");
  const instructionsButton = document.getElementById("instructionsButton");
  const instructionsBackButton = document.getElementById("instructionsBackButton");
  const instructionsPlayButton = document.getElementById("instructionsPlayButton");
  const gameBackButton = document.getElementById("gameBackButton");
  const brand = document.querySelector(".brand");
  const timerText = document.getElementById("timerText");
  const timerStat = document.getElementById("timerStat");
  const hudLevel = document.getElementById("hudLevel");
  const scoreText = document.getElementById("scoreText");
  const rotationsText = document.getElementById("rotationsText");
  const levelButtons = [...document.querySelectorAll(".level-button")];
  const eyebrow = gameScreen.querySelector(".eyebrow");
  const subtitle = document.querySelector(".subtitle");
  const TAU = Math.PI * 2;
  const GAME_STATE = Object.freeze({
    PLAYING: "playing",
    WON: "won",
    LOST: "lost"
  });

  let puzzle = core.createLevel1Puzzle();
  let moves = 0;
  let score = 0;
  let visitedRooms = new Set();
  let completionBonusAwarded = false;
  let boardGeometry = null;
  let state = GAME_STATE.PLAYING;
  let screenMode = "menu";
  let renderRotations = new Map();
  let rotationTargets = new Map();
  let player = null;
  let elapsed = 0;
  let secondsLeft = 0;
  let levelIndex = 1;
  let blockers = [];
  let lastFrameTime = performance.now();
  let animationFrameId = null;
  const rotationAnimationFrames = new Map();
  let dpr = 1;

  function cancelRoomAnimations() {
    rotationAnimationFrames.forEach(frameId => cancelAnimationFrame(frameId));
    rotationAnimationFrames.clear();
    renderRotations = new Map(puzzle.rooms.map((room, index) => [index, room.rotation]));
    rotationTargets = new Map(renderRotations);
  }

  function finishLevel(nextState, status, hint) {
    if (state !== GAME_STATE.PLAYING) return;
    cancelRoomAnimations();
    state = nextState;
    statusText.textContent = status;
    boardHint.innerHTML = hint;
    nextLevelButton.hidden = !(nextState === GAME_STATE.WON && levelIndex === 1);
    updateHud();
    draw();
  }

  function loadLevel(index) {
    cancelRoomAnimations();
    levelIndex = index;
    puzzle = index === 1 ? core.createLevel1Puzzle() : core.createLevel2Puzzle();
    moves = 0;
    score = 0;
    completionBonusAwarded = false;
    elapsed = 0;
    secondsLeft = puzzle.timeLimit || 0;
    state = GAME_STATE.PLAYING;
    renderRotations = new Map(puzzle.rooms.map((room, index) => [index, room.rotation]));
    rotationTargets = new Map(renderRotations);
    player = new core.Player(puzzle.entrance.x, puzzle.entrance.y);
    visitedRooms = new Set([puzzle.entrance.y * puzzle.columns + puzzle.entrance.x]);
    blockers = index === 2 ? [
      new core.MovingBlocker([{ x: 1, y: 2 }, { x: 3, y: 2 }, { x: 3, y: 3 }, { x: 1, y: 3 }], 1.6),
      new core.MovingBlocker([{ x: 0, y: 1 }, { x: 2, y: 1 }, { x: 4, y: 1 }], 1.2)
    ] : [];
    puzzle.obstacles = [];
    levelButtons.forEach(button => button.classList.toggle("active", Number(button.dataset.level) === index));
    eyebrow.innerHTML = `<span class="eyebrow-line"></span> LEVEL ${index} / ${index === 1 ? "TRAINING" : "GAUNTLET"}`;
    hudLevel.textContent = `${String(index).padStart(2, "0")} / ${index === 1 ? "TRAINING" : "GAUNTLET"}`;
    subtitle.textContent = puzzle.instructions;
    statusText.textContent = index === 1 ? "Training level — no timer." : "Avoid blockers and reach the exit.";
    timerStat.hidden = index !== 2;
    nextLevelButton.hidden = true;
    timerText.textContent = index === 2 ? `${Math.ceil(secondsLeft)}s` : "";
    lastFrameTime = performance.now();
    boardHint.innerHTML = '<span class="hint-key">↻</span> CLICK A ROOM TO ROTATE';
    updateHud();
    draw();
    scheduleTick();
  }

  function showScreen(screen) {
    screenMode = screen;
    mainMenu.hidden = screen !== "menu";
    instructionsScreen.hidden = screen !== "instructions";
    gameScreen.hidden = screen !== "game";

    if (screen === "game") {
      lastFrameTime = performance.now();
      draw();
      scheduleTick();
    } else {
      cancelRoomAnimations();
    }
  }

  function updateHud() {
    scoreText.textContent = score.toLocaleString();
    rotationsText.textContent = String(moves);
    if (levelIndex === 2) {
      timerText.textContent = `${Math.ceil(secondsLeft)}s`;
      timerText.style.color = secondsLeft <= 15 ? "#ff8c79" : "";
    } else {
      timerText.textContent = "";
      timerText.style.color = "";
    }
  }

  function completeLevel() {
    if (completionBonusAwarded) return;
    completionBonusAwarded = true;
    const efficiencyBonus = Math.max(0, 500 - moves * 25);
    const timeBonus = levelIndex === 2 ? Math.floor(secondsLeft) * 10 : 0;
    score += efficiencyBonus + timeBonus;
    finishLevel(
      GAME_STATE.WON,
      levelIndex === 1
        ? "Level 1 complete — Level 2 unlocked."
        : "Final victory — you cleared the gauntlet!",
      '<span class="hint-key">✓</span> LEVEL COMPLETE'
    );
  }

  function resetPuzzle() {
    loadLevel(levelIndex);
  }

  function animateRoomRotation(index) {
    const activeFrame = rotationAnimationFrames.get(index);
    if (activeFrame !== undefined) cancelAnimationFrame(activeFrame);
    const startRotation = renderRotations.get(index) || 0;
    const targetRotation = (rotationTargets.get(index) ?? startRotation) + 1;
    rotationTargets.set(index, targetRotation);
    const startedAt = performance.now();

    function update(now) {
      if (state !== GAME_STATE.PLAYING) {
        rotationAnimationFrames.delete(index);
        return;
      }
      const progress = Math.min((now - startedAt) / 140, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      renderRotations.set(index, startRotation + (targetRotation - startRotation) * eased);
      draw();
      if (progress < 1) rotationAnimationFrames.set(index, requestAnimationFrame(update));
      else {
        renderRotations.set(index, targetRotation);
        rotationAnimationFrames.delete(index);
        draw();
      }
    }

    rotationAnimationFrames.set(index, requestAnimationFrame(update));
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

  function drawRoom(room, index, geometry) {
    const { size, gap, pad, padY } = geometry;
    const left = pad + room.x * (size + gap);
    const top = padY + room.y * (size + gap);
    const cx = left + size / 2;
    const cy = top + size / 2;
    const route = state === GAME_STATE.WON
      ? new Set(core.findConnectedPath(puzzle) || [])
      : new Set();
    const isLit = route.has(index);
    const angle = ((renderRotations.get(index) || 0) % 4) * Math.PI / 2;

    roundRect(left, top, size, size, 6);
    ctx.fillStyle = isLit ? "#1b3c39" : "#182431";
    ctx.fill();
    ctx.strokeStyle = isLit ? "rgba(120, 240, 193, .8)" : "#2b3b49";
    ctx.lineWidth = isLit ? 1.3 : 1;
    ctx.stroke();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const lineColor = isLit ? "#78f0c1" : "#455966";
    const stroke = Math.max(3, size * 0.058);
    const outer = size * 0.38;
    const inner = size * 0.16;
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = stroke;

    const directions = { north: 0, east: 1, south: 2, west: 3 };
    core.DIRECTION_ORDER.forEach(direction => {
      if (!room.baseConnections[direction]) return;
      const lineAngle = directions[direction] * Math.PI / 2 - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(lineAngle) * inner, Math.sin(lineAngle) * inner);
      ctx.lineTo(Math.cos(lineAngle) * outer, Math.sin(lineAngle) * outer);
      ctx.stroke();
    });
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(2, stroke * 0.57), 0, TAU);
    ctx.fillStyle = lineColor;
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = "#647582";
    ctx.font = `500 ${Math.max(8, size * 0.12)}px "DM Mono", monospace`;
    ctx.textAlign = "right";
    ctx.fillText(String(index + 1).padStart(2, "0"), left + size - 8, top + 14);
  }

  function drawPort(room, label, side, color, geometry) {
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

  function drawPlayer(geometry) {
    if (!player) return;
    const left = geometry.pad + player.x * (geometry.size + geometry.gap);
    const top = geometry.padY + player.y * (geometry.size + geometry.gap);
    const cx = left + geometry.size / 2;
    const cy = top + geometry.size / 2;
    const radius = Math.max(5, geometry.size * 0.13);

    ctx.save();
    ctx.shadowColor = "rgba(120, 240, 193, .55)";
    ctx.shadowBlur = radius;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, TAU);
    ctx.fillStyle = "#eff4f5";
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(cx - radius * 0.25, cy - radius * 0.15, radius * 0.13, 0, TAU);
    ctx.arc(cx + radius * 0.25, cy - radius * 0.15, radius * 0.13, 0, TAU);
    ctx.fillStyle = "#101923";
    ctx.fill();
    ctx.restore();
  }

  function drawBlockers(geometry) {
    blockers.forEach(blocker => {
      const position = blocker.getOccupiedCell(elapsed);
      if (!position) return;
      if (position.x < 0 || position.x >= puzzle.columns ||
        position.y < 0 || position.y >= puzzle.rows) return;
      const left = geometry.pad + position.x * (geometry.size + geometry.gap);
      const top = geometry.padY + position.y * (geometry.size + geometry.gap);
      const cx = left + geometry.size / 2;
      const cy = top + geometry.size / 2;
      const radius = geometry.size * 0.24;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, TAU);
      ctx.fillStyle = "#ffb56b";
      ctx.fill();
      ctx.strokeStyle = "#40291d";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "#40291d";
      ctx.font = `700 ${Math.max(9, radius * 0.72)}px "DM Mono", monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("!", cx, cy);
      ctx.restore();
    });
  }

  function updateBlockerPositions() {
    puzzle.obstacles = blockers.map(blocker => blocker.getOccupiedCell(elapsed)).filter(Boolean);
  }

  function tick(now) {
    animationFrameId = null;
    if (screenMode !== "game" || state !== GAME_STATE.PLAYING) return;
    const delta = Math.min((now - lastFrameTime) / 1000, 0.1);
    lastFrameTime = now;
    elapsed += delta;
    if (levelIndex === 2) {
      secondsLeft = Math.max(0, secondsLeft - delta);
      if (secondsLeft <= 0) {
        finishLevel(
          GAME_STATE.LOST,
          "Game over — time ran out. Restart Level 2 to try again.",
          '<span class="hint-key">↻</span> RESTART TO TRY AGAIN'
        );
      }
    }
    if (state !== GAME_STATE.PLAYING) return;
    updateBlockerPositions();
    if (puzzle.obstacles.some(obstacle =>
      obstacle.x === player.x && obstacle.y === player.y
    )) {
      finishLevel(
        GAME_STATE.LOST,
        "Game over — a moving blocker caught you. Restart Level 2 to try again.",
        '<span class="hint-key">×</span> BLOCKER HIT'
      );
      return;
    }
    updateHud();
    draw();
    scheduleTick();
  }

  function scheduleTick() {
    if (screenMode === "game" && state === GAME_STATE.PLAYING && animationFrameId === null) {
      animationFrameId = requestAnimationFrame(tick);
    }
  }

  function draw() {
    const { width, height } = getCanvasSize();
    if (!width || !height) return;
    ctx.clearRect(0, 0, width, height);

    const pad = 8;
    const gap = Math.min(12, width * 0.018);
    const size = Math.min(
      (width - pad * 2 - gap * (puzzle.columns - 1)) / puzzle.columns,
      (height - pad * 2 - gap * (puzzle.rows - 1)) / puzzle.rows
    );
    const boardWidth = size * puzzle.columns + gap * (puzzle.columns - 1);
    const boardHeight = size * puzzle.rows + gap * (puzzle.rows - 1);
    const geometry = {
      size,
      gap,
      pad: Math.max(pad, (width - boardWidth) / 2),
      padY: Math.max(pad, (height - boardHeight) / 2)
    };
    boardGeometry = { ...geometry, width, height };

    puzzle.rooms.forEach((room, index) => drawRoom(room, index, geometry));

    const entranceIndex = puzzle.entrance.y * puzzle.columns + puzzle.entrance.x;
    const exitIndex = puzzle.exit.y * puzzle.columns + puzzle.exit.x;
    drawPort(puzzle.rooms[entranceIndex], "IN", "left", "#78f0c1", geometry);
    drawPort(puzzle.rooms[exitIndex], "OUT", "right", "#ffb56b", geometry);
    drawPlayer(geometry);
    drawBlockers(geometry);

    if (state === GAME_STATE.WON) {
      ctx.fillStyle = "rgba(8, 13, 19, .74)";
      ctx.fillRect(0, 0, width, height);
      ctx.textAlign = "center";
      ctx.fillStyle = "#78f0c1";
      ctx.font = '600 23px "Space Grotesk", sans-serif';
      ctx.fillText(levelIndex === 1 ? "LEVEL 1 COMPLETE" : "FINAL VICTORY!", width / 2, height / 2 - 7);
      ctx.fillStyle = "#c0cbcf";
      ctx.font = '11px "DM Sans", sans-serif';
      ctx.fillText(`Score ${score.toLocaleString()} · ${moves} rotations`, width / 2, height / 2 + 17);
    } else if (state === GAME_STATE.LOST) {
      ctx.fillStyle = "rgba(8, 13, 19, .74)";
      ctx.fillRect(0, 0, width, height);
      ctx.textAlign = "center";
      ctx.fillStyle = "#ff8c79";
      ctx.font = '600 23px "Space Grotesk", sans-serif';
      ctx.fillText("GAME OVER", width / 2, height / 2 - 7);
      ctx.fillStyle = "#c0cbcf";
      ctx.font = '11px "DM Sans", sans-serif';
      ctx.fillText("Press restart to retry this level", width / 2, height / 2 + 17);
    }
  }

  function rotateRoomAt(x, y) {
    if (state !== GAME_STATE.PLAYING || !boardGeometry) return;
    const { size, gap, pad, padY } = boardGeometry;
    const col = Math.floor((x - pad) / (size + gap));
    const row = Math.floor((y - padY) / (size + gap));
    if (col < 0 || col >= puzzle.columns || row < 0 || row >= puzzle.rows) return;

    const localX = (x - pad) % (size + gap);
    const localY = (y - padY) % (size + gap);
    if (localX > size || localY > size) return;

    const index = row * puzzle.columns + col;
    puzzle.rooms[index].rotateClockwise();
    animateRoomRotation(index);
    moves++;

    if (core.isPuzzleSolved(puzzle)) {
      statusText.textContent = "A clear route. Nicely done.";
      boardHint.innerHTML = '<span class="hint-key">✓</span> ROUTE COMPLETE';
    } else {
      statusText.textContent = "Keep rotating. Align the neighbouring doors.";
    }
    updateHud();
    draw();
  }

  canvas.addEventListener("click", event => {
    const rect = canvas.getBoundingClientRect();
    rotateRoomAt(event.clientX - rect.left, event.clientY - rect.top);
  });
  canvas.addEventListener("keydown", event => {
    if (event.key.toLowerCase() === "r") resetPuzzle();
  });
  window.addEventListener("keydown", event => {
    if (screenMode !== "game") return;
    if (event.key.toLowerCase() === "r") {
      resetPuzzle();
      return;
    }

    const key = event.key.toLowerCase();
    const directions = {
      arrowup: "north",
      w: "north",
      arrowright: "east",
      d: "east",
      arrowdown: "south",
      s: "south",
      arrowleft: "west",
      a: "west"
    };
    const direction = directions[key];
    if (!direction) return;

    event.preventDefault();
    if (state !== GAME_STATE.PLAYING || !player) return;
    updateBlockerPositions();
    if (puzzle.obstacles.some(obstacle =>
      obstacle.x === player.x && obstacle.y === player.y
    )) {
      finishLevel(
        GAME_STATE.LOST,
        "Game over — a moving blocker caught you. Restart Level 2 to try again.",
        '<span class="hint-key">×</span> BLOCKER HIT'
      );
      return;
    }

    if (player.tryMove(direction, puzzle)) {
      const visitedIndex = player.y * puzzle.columns + player.x;
      if (!visitedRooms.has(visitedIndex)) {
        visitedRooms.add(visitedIndex);
        score += 100;
      }
      statusText.textContent = "Player moved.";
      if (core.isLevelComplete(puzzle, player)) {
        completeLevel();
      }
      updateHud();
      draw();
    } else {
      statusText.textContent = "Blocked by a wall or disconnected room.";
      updateHud();
    }
  });
  restartButton.addEventListener("click", resetPuzzle);
  nextLevelButton.addEventListener("click", () => loadLevel(2));
  playGameButton.addEventListener("click", () => showScreen("game"));
  instructionsButton.addEventListener("click", () => showScreen("instructions"));
  instructionsBackButton.addEventListener("click", () => showScreen("menu"));
  instructionsPlayButton.addEventListener("click", () => showScreen("game"));
  gameBackButton.addEventListener("click", () => showScreen("menu"));
  brand.addEventListener("click", event => {
    event.preventDefault();
    showScreen("menu");
  });
  levelButtons.forEach(button => {
    button.addEventListener("click", () => loadLevel(Number(button.dataset.level)));
  });
  window.addEventListener("resize", draw);

  loadLevel(1);
})();
