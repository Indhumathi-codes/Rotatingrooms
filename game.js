(() => {
  "use strict";

  const core = window.RotatingRoomsCore;
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const statusText = document.getElementById("statusText");
  const boardHint = document.getElementById("boardHint");
  const restartButton = document.getElementById("restartButton");
  const TAU = Math.PI * 2;

  let puzzle = core.createPuzzle();
  let moves = 0;
  let boardGeometry = null;
  let state = "playing";
  let renderRotations = new Map();
  let player = null;
  let dpr = 1;

  function resetPuzzle() {
    puzzle = core.createPuzzle();
    puzzle.obstacles = [];
    moves = 0;
    state = "playing";
    renderRotations = new Map(puzzle.rooms.map((room, index) => [index, room.rotation]));
    player = new core.Player(puzzle.entrance.x, puzzle.entrance.y);
    statusText.textContent = "No rush. Find the route.";
    boardHint.innerHTML = '<span class="hint-key">↻</span> CLICK A ROOM TO ROTATE';
    draw();
  }

  function animateRoomRotation(index) {
    const startRotation = renderRotations.get(index) || 0;
    const targetRotation = startRotation + 1;
    const startedAt = performance.now();

    function update(now) {
      const progress = Math.min((now - startedAt) / 140, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      renderRotations.set(index, startRotation + eased);
      draw();
      if (progress < 1) requestAnimationFrame(update);
      else {
        renderRotations.set(index, targetRotation);
        puzzle.rooms[index].rotation = ((puzzle.rooms[index].rotation % 4) + 4) % 4;
        draw();
      }
    }

    requestAnimationFrame(update);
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
    const route = state === "won"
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

    if (state === "won") {
      ctx.fillStyle = "rgba(8, 13, 19, .74)";
      ctx.fillRect(0, 0, width, height);
      ctx.textAlign = "center";
      ctx.fillStyle = "#78f0c1";
      ctx.font = '600 23px "Space Grotesk", sans-serif';
      ctx.fillText("ROUTE CONNECTED", width / 2, height / 2 - 7);
      ctx.fillStyle = "#c0cbcf";
      ctx.font = '11px "DM Sans", sans-serif';
      ctx.fillText(`${moves} rotations · press restart to play again`, width / 2, height / 2 + 17);
    }
  }

  function rotateRoomAt(x, y) {
    if (state !== "playing" || !boardGeometry) return;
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
    if (state !== "playing" || !player) return;

    if (player.tryMove(direction, puzzle)) {
      statusText.textContent = "Player moved.";
      if (player.x === puzzle.exit.x && player.y === puzzle.exit.y) {
        state = "won";
        statusText.textContent = "You reached the exit.";
        boardHint.innerHTML = '<span class="hint-key">✓</span> EXIT REACHED';
      }
      draw();
    } else {
      statusText.textContent = "Blocked by a wall or disconnected room.";
    }
  });
  restartButton.addEventListener("click", resetPuzzle);
  window.addEventListener("resize", draw);

  resetPuzzle();
})();
