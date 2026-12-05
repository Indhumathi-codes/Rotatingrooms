(() => {
  "use strict";

  const core = window.RotatingRoomsCore;
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const statusText = document.getElementById("statusText");
  const boardHint = document.getElementById("boardHint");
  const pauseButton = document.getElementById("pauseButton");
  const restartButton = document.getElementById("restartButton");
  const moveButtons = [...document.querySelectorAll(".move-button")];
  const nextLevelButton = document.getElementById("nextLevelButton");
  const levelCompletionOverlay = document.getElementById("levelCompletionOverlay");
  const pauseOverlay = document.getElementById("pauseOverlay");
  const resumeButton = document.getElementById("resumeButton");
  const pauseRestartButton = document.getElementById("pauseRestartButton");
  const completionNextLevelButton = document.getElementById("completionNextLevelButton");
  const completionPlayAgainButton = document.getElementById("completionPlayAgainButton");
  const completionMenuButton = document.getElementById("completionMenuButton");
  const completionTitle = document.getElementById("completionTitle");
  const completionMessage = document.getElementById("completionMessage");
  const completionScoreText = document.getElementById("completionScoreText");
  const completionTimeText = document.getElementById("completionTimeText");
  const completionBestScoreText = document.getElementById("completionBestScoreText");
  const completionFastestTimeText = document.getElementById("completionFastestTimeText");
  const mainMenu = document.getElementById("mainMenu");
  const levelSelectScreen = document.getElementById("levelSelectScreen");
  const instructionsScreen = document.getElementById("instructionsScreen");
  const gameScreen = document.getElementById("gameScreen");
  const playGameButton = document.getElementById("playGameButton");
  const instructionsButton = document.getElementById("instructionsButton");
  const instructionsBackButton = document.getElementById("instructionsBackButton");
  const instructionsPlayButton = document.getElementById("instructionsPlayButton");
  const gameBackButton = document.getElementById("gameBackButton");
  const brand = document.querySelector(".brand");
  const resetProgressButton = document.getElementById("resetProgressButton");
  const highestUnlockedLevelText = document.getElementById("highestUnlockedLevelText");
  const bestScoreText = document.getElementById("bestScoreText");
  const completedLevelsText = document.getElementById("completedLevelsText");
  const bestTimesText = document.getElementById("bestTimesText");
  const progressNotice = document.getElementById("progressNotice");
  const levelSelectBackButton = document.getElementById("levelSelectBackButton");
  const timerText = document.getElementById("timerText");
  const timerStat = document.getElementById("timerStat");
  const hudLevel = document.getElementById("hudLevel");
  const scoreText = document.getElementById("scoreText");
  const rotationsText = document.getElementById("rotationsText");
  const levelButtons = [...document.querySelectorAll(".level-button")];
  const levelSelectButtons = [...document.querySelectorAll(".level-select-card")];
  const eyebrow = gameScreen.querySelector(".eyebrow");
  const subtitle = document.querySelector(".subtitle");
  const TAU = Math.PI * 2;
  const PROGRESS_STORAGE_KEY = "rotatingRoomsProgress";
  const PROGRESS_SCHEMA_VERSION = 2;
  const GAME_STATE = Object.freeze({
    PLAYING: "playing",
    PAUSED: "paused",
    WON: "won",
    LOST: "lost"
  });

  let puzzle = core.createLevel1Puzzle();
  let progress = readSavedProgress();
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
  let selectedRoomIndex = null;
  let selectedRoomAt = 0;
  let playerMoveAnimation = null;
  let wallFeedback = null;
  let exitEffect = null;
  let blockerHitEffect = null;
  let completionDismissPending = false;
  let statusBeforePause = "";
  let dpr = 1;

  function createDefaultProgress() {
    return {
      version: PROGRESS_SCHEMA_VERSION,
      highestUnlockedLevel: 1,
      bestScore: 0,
      completedLevels: [],
      bestScores: { 1: null, 2: null },
      bestCompletionTimes: { 1: null, 2: null }
    };
  }

  function isRecord(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  function validateSavedProgress(value) {
    if (!isRecord(value) ||
      (value.version !== 1 && value.version !== PROGRESS_SCHEMA_VERSION) ||
      !Number.isInteger(value.highestUnlockedLevel) ||
      (value.highestUnlockedLevel !== 1 && value.highestUnlockedLevel !== 2) ||
      !Number.isSafeInteger(value.bestScore) ||
      value.bestScore < 0 ||
      !Array.isArray(value.completedLevels) ||
      !value.completedLevels.every(level => level === 1 || level === 2) ||
      (value.version === PROGRESS_SCHEMA_VERSION && !isRecord(value.bestScores)) ||
      !isRecord(value.bestCompletionTimes)) {
      return null;
    }

    const completedLevels = [...new Set(value.completedLevels)].sort();
    if (completedLevels.includes(2) && !completedLevels.includes(1)) return null;
    const bestScores = {};
    const bestCompletionTimes = {};
    for (const level of [1, 2]) {
      const bestScore = value.version === 1 ? null : value.bestScores[level];
      const time = value.bestCompletionTimes[level];
      if (bestScore !== null && (!Number.isSafeInteger(bestScore) || bestScore < 0)) {
        return null;
      }
      if (bestScore !== null && !completedLevels.includes(level)) return null;
      if (time !== null && (typeof time !== "number" || !Number.isFinite(time) || time < 0)) {
        return null;
      }
      if (time !== null && !completedLevels.includes(level)) return null;
      bestScores[level] = bestScore;
      bestCompletionTimes[level] = time;
    }

    if (value.bestScore > 0 && completedLevels.length === 0) return null;
    return {
      version: PROGRESS_SCHEMA_VERSION,
      highestUnlockedLevel: completedLevels.includes(1) ? 2 : 1,
      bestScore: Math.max(value.bestScore, ...Object.values(bestScores).filter(score => score !== null)),
      completedLevels,
      bestScores,
      bestCompletionTimes
    };
  }

  function setProgressNotice(message) {
    progressNotice.textContent = message;
    progressNotice.hidden = !message;
  }

  function removeInvalidSavedProgress() {
    try {
      window.localStorage.removeItem(PROGRESS_STORAGE_KEY);
    } catch (error) {
      console.warn("Could not remove invalid saved progress.", error);
    }
  }

  function readSavedProgress() {
    let storedValue;
    try {
      storedValue = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
    } catch (error) {
      console.warn("Local progress could not be read in this browser.", error);
      setProgressNotice("Local progress storage is unavailable in this browser.");
      return createDefaultProgress();
    }
    if (storedValue === null) return createDefaultProgress();

    let parsedValue;
    try {
      parsedValue = JSON.parse(storedValue);
    } catch (error) {
      console.warn("Saved progress was not valid JSON; starting fresh.", error);
      removeInvalidSavedProgress();
      setProgressNotice("Saved progress was invalid and has been cleared.");
      return createDefaultProgress();
    }

    const validatedProgress = validateSavedProgress(parsedValue);
    if (!validatedProgress) {
      console.warn("Saved progress had an unsupported or invalid format; starting fresh.");
      removeInvalidSavedProgress();
      setProgressNotice("Saved progress was invalid and has been cleared.");
      return createDefaultProgress();
    }
    return validatedProgress;
  }

  function saveProgress() {
    try {
      window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(progress));
      setProgressNotice("");
      return true;
    } catch (error) {
      console.warn("Local progress could not be saved in this browser.", error);
      setProgressNotice("Progress could not be saved in this browser.");
      return false;
    }
  }

  function formatCompletionTime(seconds) {
    if (seconds === null) return "--";
    const totalSeconds = Math.floor(seconds);
    const minutes = Math.floor(totalSeconds / 60);
    return `${minutes}:${String(totalSeconds % 60).padStart(2, "0")}`;
  }

  function updateProgressSummary() {
    highestUnlockedLevelText.textContent = `LEVEL ${progress.highestUnlockedLevel}`;
    bestScoreText.textContent = progress.bestScore.toLocaleString();
    completedLevelsText.textContent = progress.completedLevels.length
      ? progress.completedLevels.map(level => `Level ${level}`).join(" · ")
      : "None yet";
    bestTimesText.textContent =
      `L1 ${formatCompletionTime(progress.bestCompletionTimes[1])} · ` +
      `L2 ${formatCompletionTime(progress.bestCompletionTimes[2])}`;
    levelSelectButtons.forEach(button => {
      const level = Number(button.dataset.level);
      const unlocked = isLevelUnlocked(level);
      const completed = progress.completedLevels.includes(level);
      const statusText = document.getElementById(`levelCardStatus${level}`);
      const requirementText = document.getElementById(`levelCardRequirement${level}`);
      const lockIcon = document.getElementById(`levelCardLock${level}`);
      const completedIcon = document.getElementById(`levelCardCompleteIcon${level}`);
      button.disabled = !unlocked;
      button.classList.toggle("locked", !unlocked);
      button.classList.toggle("completed", completed);
      statusText.textContent = completed ? "COMPLETED" : unlocked ? "AVAILABLE" : "LOCKED";
      requirementText.textContent = completed
        ? "Completed — play again"
        : unlocked
          ? "Ready to play"
          : `Complete Level ${level - 1} to unlock`;
      if (lockIcon) lockIcon.hidden = unlocked;
      if (completedIcon) completedIcon.hidden = !completed;
    });
    levelButtons.forEach(button => {
      button.disabled = !isLevelUnlocked(Number(button.dataset.level));
    });
  }

  function isLevelUnlocked(level) {
    return Number.isInteger(level) &&
      level >= 1 &&
      level <= 2 &&
      (level === 1 || progress.completedLevels.includes(level - 1));
  }

  function recordLevelCompletion(level, completedScore, completionTime) {
    const completedLevels = [...new Set([...progress.completedLevels, level])].sort();
    const previousBestScore = progress.bestScores[level];
    const previousBestTime = progress.bestCompletionTimes[level];
    progress = {
      version: PROGRESS_SCHEMA_VERSION,
      highestUnlockedLevel: completedLevels.includes(1) ? 2 : 1,
      bestScore: Math.max(progress.bestScore, completedScore),
      completedLevels,
      bestScores: {
        ...progress.bestScores,
        [level]: previousBestScore === null
          ? completedScore
          : Math.max(previousBestScore, completedScore)
      },
      bestCompletionTimes: {
        ...progress.bestCompletionTimes,
        [level]: previousBestTime === null
          ? completionTime
          : Math.min(previousBestTime, completionTime)
      }
    };
    saveProgress();
    updateProgressSummary();
  }

  function resetSavedProgress() {
    if (!window.confirm("Reset all saved Rotating Rooms progress? This cannot be undone.")) return;
    progress = createDefaultProgress();
    try {
      window.localStorage.removeItem(PROGRESS_STORAGE_KEY);
      setProgressNotice("Saved progress has been reset.");
    } catch (error) {
      console.warn("Saved progress could not be cleared in this browser.", error);
      setProgressNotice("Progress was reset for this session, but could not be cleared from storage.");
    }
    updateProgressSummary();
  }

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
    pauseButton.disabled = true;
    statusText.textContent = status;
    boardHint.innerHTML = hint;
    nextLevelButton.hidden = !(nextState === GAME_STATE.WON && levelIndex === 1);
    updateHud();
    draw();
    scheduleTick();
  }

  function loadLevel(index) {
    if (!isLevelUnlocked(index)) return false;
    cancelRoomAnimations();
    levelIndex = index;
    puzzle = index === 1 ? core.createLevel1Puzzle() : core.createLevel2Puzzle();
    moves = 0;
    score = 0;
    completionBonusAwarded = false;
    pauseOverlay.hidden = true;
    pauseOverlay.setAttribute("aria-hidden", "true");
    pauseButton.disabled = false;
    elapsed = 0;
    secondsLeft = puzzle.timeLimit || 0;
    state = GAME_STATE.PLAYING;
    selectedRoomIndex = null;
    playerMoveAnimation = null;
    wallFeedback = null;
    exitEffect = null;
    blockerHitEffect = null;
    renderRotations = new Map(puzzle.rooms.map((room, index) => [index, room.rotation]));
    rotationTargets = new Map(renderRotations);
    player = new core.Player(puzzle.entrance.x, puzzle.entrance.y);
    visitedRooms = new Set([puzzle.entrance.y * puzzle.columns + puzzle.entrance.x]);
    blockers = index === 2 ? [
      new core.MovingBlocker([{ x: 1, y: 2 }, { x: 3, y: 2 }, { x: 3, y: 3 }, { x: 1, y: 3 }], 2.5),
      new core.MovingBlocker([{ x: 0, y: 1 }, { x: 2, y: 1 }, { x: 4, y: 1 }], 2)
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
    return true;
  }

  function showScreen(screen) {
    screenMode = screen;
    mainMenu.hidden = screen !== "menu";
    levelSelectScreen.hidden = screen !== "level-select";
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

  function enterLevel(level) {
    if (!isLevelUnlocked(level) || !loadLevel(level)) return;
    showScreen("game");
  }

  function hasUnsavedLevelProgress() {
    return moves > 0 || score > 0 || elapsed > 0 ||
      player.x !== puzzle.entrance.x || player.y !== puzzle.entrance.y;
  }

  function returnToMenu() {
    if (screenMode === "game" && state === GAME_STATE.PAUSED && !hasUnsavedLevelProgress()) {
      resumeGame();
    }
    if (screenMode === "game" &&
      (state === GAME_STATE.PLAYING || state === GAME_STATE.PAUSED) &&
      hasUnsavedLevelProgress()) {
      const shouldLeave = window.confirm(
        "Return to the main menu? Your current level attempt will be discarded, but saved scores and completed levels will remain."
      );
      if (!shouldLeave) return;

      const abandonedLevel = levelIndex;
      showScreen("menu");
      loadLevel(abandonedLevel);
      return;
    }
    showScreen("menu");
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
    exitEffect = {
      x: puzzle.exit.x,
      y: puzzle.exit.y,
      startedAt: performance.now()
    };
    const efficiencyBonus = Math.max(0, 500 - moves * 25);
    const timeBonus = levelIndex === 2 ? Math.floor(secondsLeft) * 10 : 0;
    score += efficiencyBonus + timeBonus;
    recordLevelCompletion(levelIndex, score, elapsed);
    finishLevel(
      GAME_STATE.WON,
      levelIndex === 1
        ? "Level 1 complete — Level 2 unlocked."
        : "Final victory — you cleared the gauntlet!",
      '<span class="hint-key">✓</span> LEVEL COMPLETE'
    );
    showLevelCompletion();
  }

  function showLevelCompletion() {
    if (!levelCompletionOverlay) {
      console.error("Level completion overlay #levelCompletionOverlay was not found.");
      return;
    }
    if (state !== GAME_STATE.WON || !levelCompletionOverlay.hidden) return;

    completionTitle.textContent = `LEVEL ${levelIndex} COMPLETED!`;
    completionMessage.textContent = levelIndex === 1
      ? "Amazing! You solved the puzzle!"
      : "Amazing! You cleared the gauntlet!";
    completionScoreText.textContent = score.toLocaleString();
    completionTimeText.textContent = formatCompletionTime(elapsed);
    completionBestScoreText.textContent = progress.bestScores[levelIndex].toLocaleString();
    completionFastestTimeText.textContent =
      formatCompletionTime(progress.bestCompletionTimes[levelIndex]);
    completionNextLevelButton.hidden = false;
    completionNextLevelButton.innerHTML = levelIndex === 1
      ? 'PLAY LEVEL 2 <span aria-hidden="true">→</span>'
      : "PLAY AGAIN";
    completionPlayAgainButton.hidden = levelIndex === 2;
    nextLevelButton.hidden = true;
    levelCompletionOverlay.hidden = false;
    levelCompletionOverlay.setAttribute("aria-hidden", "false");
    levelCompletionOverlay.classList.add("is-opening");
    requestAnimationFrame(() => {
      if (levelCompletionOverlay.hidden) return;
      levelCompletionOverlay.classList.remove("is-opening");
      levelCompletionOverlay.classList.add("is-visible");
      completionNextLevelButton.focus();
    });
  }

  function dismissLevelCompletion(action) {
    if (levelCompletionOverlay.hidden || completionDismissPending) return;
    completionDismissPending = true;
    levelCompletionOverlay.classList.remove("is-visible");
    levelCompletionOverlay.classList.add("is-closing");
    window.setTimeout(() => {
      levelCompletionOverlay.hidden = true;
      levelCompletionOverlay.setAttribute("aria-hidden", "true");
      levelCompletionOverlay.classList.remove("is-closing");
      completionDismissPending = false;
      action();
    }, 220);
  }

  function resetPuzzle() {
    if (!levelCompletionOverlay.hidden) return;
    loadLevel(levelIndex);
  }

  function pauseGame() {
    if (screenMode !== "game" || state !== GAME_STATE.PLAYING ||
      !levelCompletionOverlay.hidden) return;
    statusBeforePause = statusText.textContent;
    state = GAME_STATE.PAUSED;
    cancelRoomAnimations();
    if (animationFrameId !== null) {
      cancelAnimationFrame(animationFrameId);
      animationFrameId = null;
    }
    pauseOverlay.hidden = false;
    pauseOverlay.setAttribute("aria-hidden", "false");
    statusText.textContent = "Paused.";
    draw();
    resumeButton.focus();
  }

  function resumeGame() {
    if (screenMode !== "game" || state !== GAME_STATE.PAUSED) return;
    pauseOverlay.hidden = true;
    pauseOverlay.setAttribute("aria-hidden", "true");
    state = GAME_STATE.PLAYING;
    lastFrameTime = performance.now();
    statusText.textContent = statusBeforePause;
    draw();
    scheduleTick();
    pauseButton.focus();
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
      draw(now);
      if (progress < 1) rotationAnimationFrames.set(index, requestAnimationFrame(update));
      else {
        renderRotations.set(index, targetRotation);
        rotationAnimationFrames.delete(index);
        draw(now);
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

  function drawRoom(room, index, geometry, now, route) {
    const { size, gap, pad, padY } = geometry;
    const left = pad + room.x * (size + gap);
    const top = padY + room.y * (size + gap);
    const cx = left + size / 2;
    const cy = top + size / 2;
    const isLit = route.has(index);
    const selectionProgress = Math.min((now - selectedRoomAt) / 620, 1);
    const isSelected = selectedRoomIndex === index && selectionProgress < 1;
    const selectionPulse = 1 - Math.abs(selectionProgress * 2 - 1);
    const angle = ((renderRotations.get(index) || 0) % 4) * Math.PI / 2;

    ctx.save();
    ctx.shadowColor = isSelected
      ? "rgba(120, 240, 193, .55)"
      : isLit ? "rgba(120, 240, 193, .18)" : "rgba(0, 0, 0, .28)";
    ctx.shadowBlur = isSelected ? 12 + selectionPulse * 7 : isLit ? 9 : 6;
    roundRect(left, top, size, size, 6);
    const background = ctx.createLinearGradient(left, top, left + size, top + size);
    background.addColorStop(0, isLit ? "#214940" : isSelected ? "#263d4a" : "#20303e");
    background.addColorStop(1, isLit ? "#142d31" : "#151f2b");
    ctx.fillStyle = background;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = isSelected
      ? `rgba(120, 240, 193, ${0.72 + selectionPulse * 0.28})`
      : isLit ? "rgba(120, 240, 193, .82)" : "#344956";
    ctx.lineWidth = isSelected || isLit ? 1.5 : 1;
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const lineColor = isLit ? "#78f0c1" : "#455966";
    const stroke = Math.max(3, size * 0.058);
    const outer = size * 0.48;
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

  function drawConnectionHints(geometry, now) {
    const pulse = 0.24 + (Math.sin(now / 430) + 1) * 0.1;
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.strokeStyle = "#78f0c1";
    ctx.fillStyle = "#a9ffda";
    ctx.lineWidth = Math.max(1.5, geometry.size * 0.022);
    ctx.lineCap = "round";
    ctx.shadowColor = "rgba(120, 240, 193, .7)";
    ctx.shadowBlur = 7;

    puzzle.rooms.forEach(room => {
      const currentIndex = room.y * puzzle.columns + room.x;
      const currentLeft = geometry.pad + room.x * (geometry.size + geometry.gap);
      const currentTop = geometry.padY + room.y * (geometry.size + geometry.gap);
      const centerY = currentTop + geometry.size / 2;

      if (room.x + 1 < puzzle.columns) {
        const neighbor = puzzle.rooms[currentIndex + 1];
        if (core.areRoomsConnected(room, neighbor)) {
          const gapStart = currentLeft + geometry.size - 1;
          const gapEnd = gapStart + geometry.gap + 2;
          ctx.beginPath();
          ctx.moveTo(gapStart, centerY);
          ctx.lineTo(gapEnd, centerY);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc((gapStart + gapEnd) / 2, centerY, Math.max(1.5, geometry.size * 0.025), 0, TAU);
          ctx.fill();
        }
      }

      if (room.y + 1 < puzzle.rows) {
        const neighbor = puzzle.rooms[currentIndex + puzzle.columns];
        if (core.areRoomsConnected(room, neighbor)) {
          const gapStart = currentTop + geometry.size - 1;
          const gapEnd = gapStart + geometry.gap + 2;
          const centerX = currentLeft + geometry.size / 2;
          ctx.beginPath();
          ctx.moveTo(centerX, gapStart);
          ctx.lineTo(centerX, gapEnd);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(centerX, (gapStart + gapEnd) / 2, Math.max(1.5, geometry.size * 0.025), 0, TAU);
          ctx.fill();
        }
      }
    });
    ctx.restore();
  }

  function drawPort(room, label, side, color, geometry, now) {
    const left = geometry.pad + room.x * (geometry.size + geometry.gap);
    const top = geometry.padY + room.y * (geometry.size + geometry.gap);
    const y = top + geometry.size / 2;
    const x = side === "left" ? left : left + geometry.size;
    const direction = side === "left" ? -1 : 1;
    const beaconX = x + direction * 13;
    const pulse = (Math.sin(now / 260) + 1) / 2;

    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = 10 + pulse * 5;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(beaconX, y);
    ctx.stroke();
    ctx.globalAlpha = 0.28 + pulse * 0.22;
    ctx.beginPath();
    ctx.arc(beaconX, y, 5 + pulse * 2, 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(beaconX, y, 3.2, 0, TAU);
    ctx.fill();
    ctx.restore();

    const badgeWidth = 25;
    const badgeX = side === "left" ? left + 7 : left + geometry.size - badgeWidth - 7;
    const badgeY = top + 7;
    ctx.save();
    roundRect(badgeX, badgeY, badgeWidth, 14, 4);
    ctx.fillStyle = label === "IN" ? "rgba(120, 240, 193, .13)" : "rgba(255, 181, 107, .14)";
    ctx.fill();
    ctx.strokeStyle = label === "IN" ? "rgba(120, 240, 193, .42)" : "rgba(255, 181, 107, .45)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.font = '500 8px "DM Mono", monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, badgeX + badgeWidth / 2, badgeY + 7);
    ctx.restore();
  }

  function getRenderedPlayerPosition(now) {
    if (!player) return null;
    if (!playerMoveAnimation) return { x: player.x, y: player.y };
    const progress = Math.min((now - playerMoveAnimation.startedAt) / playerMoveAnimation.duration, 1);
    if (progress >= 1) {
      playerMoveAnimation = null;
      return { x: player.x, y: player.y };
    }
    const eased = 1 - Math.pow(1 - progress, 3);
    return {
      x: playerMoveAnimation.from.x + (playerMoveAnimation.to.x - playerMoveAnimation.from.x) * eased,
      y: playerMoveAnimation.from.y + (playerMoveAnimation.to.y - playerMoveAnimation.from.y) * eased
    };
  }

  function drawPlayer(geometry, now) {
    if (!player) return;
    const position = getRenderedPlayerPosition(now);
    const left = geometry.pad + position.x * (geometry.size + geometry.gap);
    const top = geometry.padY + position.y * (geometry.size + geometry.gap);
    const cx = left + geometry.size / 2;
    const cy = top + geometry.size / 2;
    const radius = Math.max(5, geometry.size * 0.13);

    ctx.save();
    ctx.fillStyle = "rgba(0, 0, 0, .28)";
    ctx.beginPath();
    ctx.ellipse(cx, cy + radius * 0.72, radius * 0.88, radius * 0.32, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = "rgba(120, 240, 193, .22)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 1.38, 0, TAU);
    ctx.stroke();
    ctx.shadowColor = "rgba(120, 240, 193, .7)";
    ctx.shadowBlur = radius * 1.4;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, TAU);
    const body = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
    body.addColorStop(0, "#ffffff");
    body.addColorStop(.58, "#c8ffe8");
    body.addColorStop(1, "#78dcb5");
    ctx.fillStyle = body;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(255, 255, 255, .9)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(cx - radius * 0.25, cy - radius * 0.15, radius * 0.13, 0, TAU);
    ctx.arc(cx + radius * 0.25, cy - radius * 0.15, radius * 0.13, 0, TAU);
    ctx.fillStyle = "#101923";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx - radius * .4, cy - radius * .48, radius * .17, 0, TAU);
    ctx.fillStyle = "rgba(255, 255, 255, .85)";
    ctx.fill();
    ctx.restore();
  }

  function drawBlockers(geometry) {
    blockers.forEach(blocker => {
      const position = blocker.getPosition(elapsed);
      if (!position) return;
      if (position.x < 0 || position.x >= puzzle.columns ||
        position.y < 0 || position.y >= puzzle.rows) return;
      const left = geometry.pad + position.x * (geometry.size + geometry.gap);
      const top = geometry.padY + position.y * (geometry.size + geometry.gap);
      const cx = left + geometry.size / 2;
      const cy = top + geometry.size / 2;
      const radius = geometry.size * 0.23;
      ctx.save();
      ctx.shadowColor = "rgba(255, 143, 96, .45)";
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, TAU);
      const fill = ctx.createRadialGradient(cx - radius * .25, cy - radius * .3, 1, cx, cy, radius);
      fill.addColorStop(0, "#ffe0aa");
      fill.addColorStop(1, "#ff945f");
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.shadowBlur = 0;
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

  function drawWallFeedback(geometry, now) {
    if (!wallFeedback) return;
    const progress = (now - wallFeedback.startedAt) / 330;
    if (progress >= 1) {
      wallFeedback = null;
      return;
    }

    const roomLeft = geometry.pad + wallFeedback.x * (geometry.size + geometry.gap);
    const roomTop = geometry.padY + wallFeedback.y * (geometry.size + geometry.gap);
    const centerX = roomLeft + geometry.size / 2;
    const centerY = roomTop + geometry.size / 2;
    const shake = Math.sin(now / 18) * 2.5 * (1 - progress);
    const positions = {
      north: [centerX + shake, roomTop + 4, 1, 0],
      east: [roomLeft + geometry.size - 4, centerY + shake, 0, 1],
      south: [centerX + shake, roomTop + geometry.size - 4, 1, 0],
      west: [roomLeft + 4, centerY + shake, 0, 1]
    };
    const [x, y, horizontal, vertical] = positions[wallFeedback.direction];
    ctx.save();
    ctx.globalAlpha = 1 - progress;
    ctx.strokeStyle = "#ff8c79";
    ctx.shadowColor = "#ff695e";
    ctx.shadowBlur = 9;
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x - horizontal * 8, y - vertical * 8);
    ctx.lineTo(x + horizontal * 8, y + vertical * 8);
    ctx.stroke();
    ctx.restore();
  }

  function drawExitEffect(geometry, now) {
    if (!exitEffect) return;
    const progress = (now - exitEffect.startedAt) / 950;
    if (progress >= 1) {
      exitEffect = null;
      return;
    }
    const cx = geometry.pad + exitEffect.x * (geometry.size + geometry.gap) + geometry.size / 2;
    const cy = geometry.padY + exitEffect.y * (geometry.size + geometry.gap) + geometry.size / 2;
    ctx.save();
    ctx.globalAlpha = 1 - progress;
    ctx.strokeStyle = "#ffbd78";
    ctx.shadowColor = "#ffad68";
    ctx.shadowBlur = 12;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, geometry.size * (.2 + progress * .38), 0, TAU);
    ctx.stroke();
    for (let index = 0; index < 8; index++) {
      const angle = index * TAU / 8;
      const inner = geometry.size * (.25 + progress * .18);
      const outer = inner + geometry.size * .08;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
      ctx.lineTo(cx + Math.cos(angle) * outer, cy + Math.sin(angle) * outer);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawBlockerHitEffect(geometry, now) {
    if (!blockerHitEffect) return;
    const progress = (now - blockerHitEffect.startedAt) / 600;
    if (progress >= 1) {
      blockerHitEffect = null;
      return;
    }
    const cx = geometry.pad + blockerHitEffect.x * (geometry.size + geometry.gap) + geometry.size / 2;
    const cy = geometry.padY + blockerHitEffect.y * (geometry.size + geometry.gap) + geometry.size / 2;
    ctx.save();
    ctx.globalAlpha = 1 - progress;
    ctx.strokeStyle = "#ff765f";
    ctx.shadowColor = "#ff594f";
    ctx.shadowBlur = 14;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, geometry.size * (.18 + progress * .34), 0, TAU);
    ctx.stroke();
    ctx.fillStyle = "#ffd1aa";
    ctx.font = `700 ${Math.max(14, geometry.size * .24)}px "DM Mono", monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("!", cx, cy);
    ctx.restore();
  }

  function hasTransientVisuals(now) {
    return (selectedRoomIndex !== null && now - selectedRoomAt < 620) ||
      (playerMoveAnimation && now - playerMoveAnimation.startedAt < playerMoveAnimation.duration) ||
      (wallFeedback && now - wallFeedback.startedAt < 330) ||
      (exitEffect && now - exitEffect.startedAt < 950) ||
      (blockerHitEffect && now - blockerHitEffect.startedAt < 600);
  }

  function updateBlockerPositions() {
    puzzle.obstacles = blockers.map(blocker => blocker.getOccupiedCell(elapsed)).filter(Boolean);
  }

  function finishFromBlockerCollision() {
    blockerHitEffect = {
      x: player.x,
      y: player.y,
      startedAt: performance.now()
    };
    finishLevel(
      GAME_STATE.LOST,
      "Game over — a moving blocker caught you. Restart Level 2 to try again.",
      '<span class="hint-key">×</span> BLOCKER HIT'
    );
  }

  function tick(now) {
    animationFrameId = null;
    if (screenMode !== "game" || state === GAME_STATE.PAUSED) return;
    if (state === GAME_STATE.PLAYING) {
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
      if (state === GAME_STATE.PLAYING) {
        updateBlockerPositions();
        if (puzzle.obstacles.some(obstacle =>
          obstacle.x === player.x && obstacle.y === player.y
        )) {
          finishFromBlockerCollision();
        }
      }
    }
    if (state === GAME_STATE.PLAYING) updateHud();
    draw(now);
    scheduleTick();
  }

  function scheduleTick() {
    if (screenMode === "game" &&
      state !== GAME_STATE.PAUSED &&
      (state === GAME_STATE.PLAYING || hasTransientVisuals(performance.now())) &&
      animationFrameId === null) {
      animationFrameId = requestAnimationFrame(tick);
    }
  }

  function draw(now = performance.now()) {
    const { width, height } = getCanvasSize();
    if (!width || !height) return;
    ctx.clearRect(0, 0, width, height);

    const pad = 20;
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

    const route = state === GAME_STATE.WON
      ? new Set(core.findConnectedPath(puzzle) || [])
      : new Set();
    puzzle.rooms.forEach((room, index) => drawRoom(room, index, geometry, now, route));
    drawConnectionHints(geometry, now);

    const entranceIndex = puzzle.entrance.y * puzzle.columns + puzzle.entrance.x;
    const exitIndex = puzzle.exit.y * puzzle.columns + puzzle.exit.x;
    drawPort(puzzle.rooms[entranceIndex], "IN", "left", "#78f0c1", geometry, now);
    drawPort(puzzle.rooms[exitIndex], "OUT", "right", "#ffb56b", geometry, now);
    drawPlayer(geometry, now);
    drawBlockers(geometry);
    drawWallFeedback(geometry, now);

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
    drawExitEffect(geometry, now);
    drawBlockerHitEffect(geometry, now);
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
    selectedRoomIndex = index;
    selectedRoomAt = performance.now();
    puzzle.rooms[index].rotateClockwise();
    animateRoomRotation(index);
    moves++;

    if (core.isLevelComplete(puzzle, player)) {
      completeLevel();
      return;
    }

    if (core.isPuzzleSolved(puzzle)) {
      statusText.textContent = levelIndex === 1
        ? "Route ready! Press Right Arrow twice to reach the exit."
        : "Path connected! Guide the player to the exit.";
      boardHint.innerHTML = levelIndex === 1
        ? '<span class="hint-key">✓</span> ROUTE READY · RIGHT ARROW ×2'
        : '<span class="hint-key">✓</span> MOVE PLAYER TO EXIT';
    } else {
      statusText.textContent = "Keep rotating. Align the neighbouring doors.";
    }
    updateHud();
    draw(selectedRoomAt);
  }

  function movePlayer(direction) {
    if (state !== GAME_STATE.PLAYING || !player) return;
    updateBlockerPositions();
    if (puzzle.obstacles.some(obstacle =>
      obstacle.x === player.x && obstacle.y === player.y
    )) {
      finishFromBlockerCollision();
      return;
    }

    const now = performance.now();
    const from = getRenderedPlayerPosition(now);
    if (player.tryMove(direction, puzzle)) {
      playerMoveAnimation = {
        from,
        to: { x: player.x, y: player.y },
        startedAt: now,
        duration: 210
      };
      const visitedIndex = player.y * puzzle.columns + player.x;
      if (!visitedRooms.has(visitedIndex)) {
        visitedRooms.add(visitedIndex);
        score += 100;
      }
      if (core.isLevelComplete(puzzle, player)) {
        completeLevel();
      } else if (levelIndex === 1 && core.isPuzzleSolved(puzzle)) {
        statusText.textContent = "Good! Press Right Arrow once more to exit.";
      } else {
        statusText.textContent = "Player moved.";
      }
      updateHud();
      draw(now);
    } else {
      wallFeedback = {
        x: player.x,
        y: player.y,
        direction,
        startedAt: now
      };
      statusText.textContent = "Blocked by a wall or disconnected room.";
      updateHud();
      draw(now);
    }
  }

  canvas.addEventListener("click", event => {
    const rect = canvas.getBoundingClientRect();
    rotateRoomAt(event.clientX - rect.left, event.clientY - rect.top);
  });
  canvas.addEventListener("keydown", event => {
    if (!levelCompletionOverlay.hidden) return;
    if (event.key.toLowerCase() === "r") resetPuzzle();
  });
  window.addEventListener("keydown", event => {
    if (screenMode !== "game") return;
    if (!levelCompletionOverlay.hidden) {
      const completionActions = [
        completionNextLevelButton,
        completionPlayAgainButton,
        completionMenuButton
      ];
      const focusedActionIndex = completionActions.indexOf(document.activeElement);
      if (event.key === "Tab" && focusedActionIndex === -1) {
        event.preventDefault();
        completionActions[event.shiftKey ? completionActions.length - 1 : 0].focus();
      } else if (event.key === "Tab" && event.shiftKey && focusedActionIndex === 0) {
        event.preventDefault();
        completionActions[completionActions.length - 1].focus();
      } else if (event.key === "Tab" && !event.shiftKey &&
        focusedActionIndex === completionActions.length - 1) {
        event.preventDefault();
        completionActions[0].focus();
      }
      return;
    }
    if (state === GAME_STATE.PAUSED) {
      const pauseActions = [resumeButton, pauseRestartButton];
      const focusedActionIndex = pauseActions.indexOf(document.activeElement);
      if (event.key === "Tab" && focusedActionIndex === -1) {
        event.preventDefault();
        pauseActions[event.shiftKey ? pauseActions.length - 1 : 0].focus();
      } else if (event.key === "Tab" && event.shiftKey && focusedActionIndex === 0) {
        event.preventDefault();
        pauseActions[pauseActions.length - 1].focus();
      } else if (event.key === "Tab" && !event.shiftKey &&
        focusedActionIndex === pauseActions.length - 1) {
        event.preventDefault();
        pauseActions[0].focus();
      }
      if (event.key.toLowerCase() === "p") resumeGame();
      return;
    }
    if (event.key.toLowerCase() === "p") {
      pauseGame();
      return;
    }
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
    movePlayer(direction);
  });
  moveButtons.forEach(button => {
    button.addEventListener("click", () => movePlayer(button.dataset.direction));
  });
  pauseButton.addEventListener("click", pauseGame);
  resumeButton.addEventListener("click", resumeGame);
  pauseRestartButton.addEventListener("click", () => {
    resetPuzzle();
    canvas.focus();
  });
  restartButton.addEventListener("click", () => {
    if (!levelCompletionOverlay.hidden) return;
    resetPuzzle();
  });
  resetProgressButton.addEventListener("click", resetSavedProgress);
  nextLevelButton.addEventListener("click", () => {
    if (levelCompletionOverlay.hidden) loadLevel(2);
  });
  completionNextLevelButton.addEventListener("click", () =>
    dismissLevelCompletion(() => {
      loadLevel(levelIndex === 1 ? 2 : levelIndex);
      canvas.focus();
    })
  );
  completionPlayAgainButton.addEventListener("click", () =>
    dismissLevelCompletion(() => {
      loadLevel(1);
      canvas.focus();
    })
  );
  completionMenuButton.addEventListener("click", () =>
    dismissLevelCompletion(() => {
      showScreen("menu");
      loadLevel(1);
      playGameButton.focus();
    })
  );
  playGameButton.addEventListener("click", () => showScreen("level-select"));
  instructionsButton.addEventListener("click", () => showScreen("instructions"));
  instructionsBackButton.addEventListener("click", () => showScreen("menu"));
  instructionsPlayButton.addEventListener("click", () => showScreen("level-select"));
  levelSelectBackButton.addEventListener("click", () => showScreen("menu"));
  levelSelectButtons.forEach(button => {
    button.addEventListener("click", () => {
      enterLevel(Number(button.dataset.level));
    });
  });
  gameBackButton.addEventListener("click", () => {
    if (!levelCompletionOverlay.hidden) return;
    returnToMenu();
  });
  brand.addEventListener("click", event => {
    event.preventDefault();
    if (!levelCompletionOverlay.hidden) return;
    returnToMenu();
  });
  levelButtons.forEach(button => {
    button.addEventListener("click", () => {
      if (levelCompletionOverlay.hidden && isLevelUnlocked(Number(button.dataset.level))) {
        loadLevel(Number(button.dataset.level));
      }
    });
  });
  window.addEventListener("resize", draw);

  loadLevel(1);
  updateProgressSummary();
})();
