const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const core = require("./core.js");

const STORAGE_KEY = "rotatingRoomsProgress";
const GAME_SOURCE = fs.readFileSync(path.join(__dirname, "game.js"), "utf8");

function createDrawingContext() {
  const context = {};
  [
    "beginPath", "clearRect", "fill", "fillRect", "lineTo", "moveTo", "restore",
    "rotate", "save", "setTransform", "stroke", "translate", "arc", "ellipse",
    "fillText", "roundRect"
  ].forEach(method => {
    context[method] = () => {};
  });
  context.createLinearGradient = () => ({ addColorStop() {} });
  context.createRadialGradient = () => ({ addColorStop() {} });
  return context;
}

class MockElement {
  constructor(id, dataset = {}) {
    this.id = id;
    this.dataset = dataset;
    this.hidden = false;
    this.disabled = false;
    this.textContent = "";
    this.innerHTML = "";
    this.style = {};
    this.listeners = new Map();
    const classes = new Set();
    this.classList = {
      add: name => classes.add(name),
      remove: name => classes.delete(name),
      contains: name => classes.has(name),
      toggle: (name, force) => {
        const shouldAdd = force === undefined ? !classes.has(name) : force;
        if (shouldAdd) classes.add(name);
        else classes.delete(name);
        return shouldAdd;
      }
    };
  }

  addEventListener(type, handler) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(handler);
  }

  setAttribute() {}

  focus() {}

  dispatch(type, event = {}) {
    const dispatchedEvent = {
      target: this,
      preventDefault() {},
      ...event
    };
    (this.listeners.get(type) || []).forEach(handler => handler(dispatchedEvent));
  }

  click() {
    this.dispatch("click");
  }

  getBoundingClientRect() {
    return { left: 0, top: 0, width: 870, height: 435 };
  }

  getContext() {
    return this.context;
  }
}

function createGame(initialStorage = {}, gameCore = core) {
  let now = 0;
  let nextFrameId = 0;
  let confirmResult = true;
  let confirmCount = 0;
  const timeoutCallbacks = [];
  const frames = new Map();
  const storedValues = new Map(Object.entries(initialStorage));
  const elements = new Map();
  const windowListeners = new Map();
  const context = createDrawingContext();

  [
    "gameCanvas", "statusText", "boardHint", "pauseButton", "pauseOverlay",
    "resumeButton", "pauseRestartButton", "restartButton", "nextLevelButton",
    "levelCompletionOverlay", "completionNextLevelButton", "completionPlayAgainButton",
    "completionMenuButton", "completionTitle", "completionMessage",
    "completionScoreText", "completionTimeText", "completionBestScoreText",
    "completionFastestTimeText",
    "mainMenu", "instructionsScreen", "gameScreen", "playGameButton",
    "levelSelectScreen", "levelSelectBackButton", "levelCardStatus1",
    "levelCardStatus2", "levelCardRequirement1", "levelCardRequirement2",
    "levelCardLock2", "levelCardCompleteIcon1", "levelCardCompleteIcon2",
    "instructionsButton", "instructionsBackButton", "instructionsPlayButton",
    "gameBackButton", "resetProgressButton", "highestUnlockedLevelText",
    "bestScoreText", "completedLevelsText", "bestTimesText", "progressNotice",
    "timerText", "timerStat", "hudLevel", "scoreText", "rotationsText",
    "eyebrow", "subtitle", "brand"
  ].forEach(id => elements.set(id, new MockElement(id)));

  const canvas = elements.get("gameCanvas");
  canvas.context = context;
  const levelButtons = [1, 2].map(level =>
    new MockElement(`level-${level}`, { level: String(level) })
  );
  const levelSelectButtons = [1, 2].map(level =>
    new MockElement(`level-select-${level}`, { level: String(level) })
  );
  const moveButtons = ["north", "west", "south", "east"].map(direction =>
    new MockElement(`move-${direction}`, { direction })
  );
  const gameScreen = elements.get("gameScreen");
  gameScreen.querySelector = selector => {
    assert.equal(selector, ".eyebrow");
    return elements.get("eyebrow");
  };
  elements.get("mainMenu").hidden = false;
  elements.get("levelSelectScreen").hidden = true;
  elements.get("instructionsScreen").hidden = true;
  gameScreen.hidden = true;
  elements.get("nextLevelButton").hidden = true;
  elements.get("timerStat").hidden = true;
  elements.get("levelCompletionOverlay").hidden = true;
  elements.get("pauseOverlay").hidden = true;

  const document = {
    activeElement: null,
    getElementById: id => elements.get(id),
    querySelector: selector => {
      if (selector === ".brand") return elements.get("brand");
      if (selector === ".subtitle") return elements.get("subtitle");
      throw new Error(`Unexpected selector: ${selector}`);
    },
    querySelectorAll: selector => {
      if (selector === ".level-button") return levelButtons;
      if (selector === ".level-select-card") return levelSelectButtons;
      if (selector === ".move-button") return moveButtons;
      throw new Error(`Unexpected selector: ${selector}`);
    }
  };

  const window = {
    devicePixelRatio: 1,
    RotatingRoomsCore: gameCore,
    localStorage: {
      getItem: key => storedValues.has(key) ? storedValues.get(key) : null,
      setItem: (key, value) => storedValues.set(key, String(value)),
      removeItem: key => storedValues.delete(key)
    },
    confirm: () => {
      confirmCount += 1;
      return confirmResult;
    },
    setTimeout(callback) {
      timeoutCallbacks.push(callback);
      return timeoutCallbacks.length;
    },
    addEventListener(type, handler) {
      if (!windowListeners.has(type)) windowListeners.set(type, []);
      windowListeners.get(type).push(handler);
    }
  };

  const requestAnimationFrame = callback => {
    const id = ++nextFrameId;
    frames.set(id, callback);
    return id;
  };
  const cancelAnimationFrame = id => frames.delete(id);

  vm.runInNewContext(GAME_SOURCE, {
    window,
    document,
    performance: { now: () => now },
    requestAnimationFrame,
    cancelAnimationFrame,
    console: { warn() {} }
  }, { filename: "game.js" });

  function advanceTime(duration, frameDuration = 100) {
    let advanced = 0;
    while (advanced < duration) {
      const step = Math.min(frameDuration, duration - advanced);
      now += step;
      advanced += step;
      const pendingFrames = [...frames.values()];
      frames.clear();
      pendingFrames.forEach(callback => callback(now));
    }
  }

  function pressKey(key) {
    (windowListeners.get("keydown") || []).forEach(handler => {
      handler({ key, preventDefault() {} });
    });
  }

  return {
    elements,
    levelButtons,
    levelSelectButtons,
    moveButtons,
    getStoredValue: key => storedValues.has(key) ? storedValues.get(key) : null,
    getPendingFrameCount: () => frames.size,
    advanceTime,
    runPendingTimers: () => timeoutCallbacks.splice(0).forEach(callback => callback()),
    pressKey,
    getConfirmCount: () => confirmCount,
    setConfirmResult: result => { confirmResult = result; }
  };
}

function startLevel(game, level = 1) {
  game.elements.get("playGameButton").click();
  game.levelSelectButtons[level - 1].click();
}

function completeTrainingLevel(game, extraRotations = 0, extraDelay = 0) {
  startLevel(game);
  const board = game.elements.get("gameCanvas");
  const bounds = board.getBoundingClientRect();
  for (const fraction of [0.17, 0.5, 0.83]) {
    board.dispatch("click", {
      clientX: bounds.width * fraction,
      clientY: bounds.height / 2
    });
  }
  for (let turn = 0; turn < extraRotations; turn++) {
    board.dispatch("click", {
      clientX: bounds.width * 0.5,
      clientY: bounds.height / 2
    });
  }
  game.advanceTime(200 + extraDelay);
  game.pressKey("ArrowRight");
  game.pressKey("ArrowRight");
}

// Missing and malformed storage both start safely with empty progress.
const freshGame = createGame();
assert.equal(freshGame.elements.get("highestUnlockedLevelText").textContent, "LEVEL 1");
assert.equal(freshGame.elements.get("bestScoreText").textContent, "0");
assert.equal(freshGame.getStoredValue(STORAGE_KEY), null);
assert.equal(freshGame.elements.get("levelSelectScreen").hidden, true);
assert.equal(freshGame.levelSelectButtons[0].disabled, false);
assert.equal(freshGame.levelSelectButtons[1].disabled, true);
assert.equal(freshGame.levelButtons[1].disabled, true);
freshGame.elements.get("playGameButton").click();
assert.equal(freshGame.elements.get("levelSelectScreen").hidden, false);
freshGame.levelSelectButtons[1].click();
freshGame.levelButtons[1].click();
assert.equal(freshGame.elements.get("gameScreen").hidden, true);
assert.equal(freshGame.elements.get("levelSelectScreen").hidden, false);
freshGame.elements.get("instructionsButton").click();
freshGame.elements.get("instructionsPlayButton").click();
assert.equal(freshGame.elements.get("levelSelectScreen").hidden, false);
freshGame.elements.get("levelSelectBackButton").click();
assert.equal(freshGame.elements.get("mainMenu").hidden, false);

const invalidStorageGame = createGame({ [STORAGE_KEY]: "{invalid" });
assert.equal(invalidStorageGame.getStoredValue(STORAGE_KEY), null);
assert.match(invalidStorageGame.elements.get("progressNotice").textContent, /invalid/);
assert.equal(invalidStorageGame.elements.get("completedLevelsText").textContent, "None yet");

const savedFixture = {
  version: 1,
  highestUnlockedLevel: 2,
  bestScore: 740,
  completedLevels: [1, 2],
  bestCompletionTimes: { 1: 83.5, 2: 125 }
};
const loadedGame = createGame({ [STORAGE_KEY]: JSON.stringify(savedFixture) });
assert.equal(loadedGame.elements.get("highestUnlockedLevelText").textContent, "LEVEL 2");
assert.equal(loadedGame.elements.get("bestScoreText").textContent, "740");
assert.equal(loadedGame.elements.get("completedLevelsText").textContent, "Level 1 · Level 2");
assert.equal(loadedGame.elements.get("bestTimesText").textContent, "L1 1:23 · L2 2:05");
assert.deepEqual(JSON.parse(loadedGame.getStoredValue(STORAGE_KEY)), savedFixture);
completeTrainingLevel(loadedGame);
const migratedProgress = JSON.parse(loadedGame.getStoredValue(STORAGE_KEY));
assert.equal(migratedProgress.version, 2);
assert.equal(migratedProgress.bestScore, 740);
assert.equal(migratedProgress.bestScores[1], 625);
assert.equal(migratedProgress.bestCompletionTimes[2], 125);
assert.ok(migratedProgress.bestCompletionTimes[1] < savedFixture.bestCompletionTimes[1]);

const invalidBestScores = {
  ...savedFixture,
  version: 2,
  bestScores: { 1: -10, 2: null }
};
const invalidBestScoresGame = createGame({ [STORAGE_KEY]: JSON.stringify(invalidBestScores) });
assert.equal(invalidBestScoresGame.getStoredValue(STORAGE_KEY), null);
assert.match(invalidBestScoresGame.elements.get("progressNotice").textContent, /invalid/);

// Exercise the controller: Level 1 remains untimed, restarts cleanly, and saves only on victory.
startLevel(freshGame);
assert.equal(freshGame.elements.get("gameScreen").hidden, false);
assert.equal(freshGame.elements.get("timerStat").hidden, true);
freshGame.advanceTime(5000);
assert.equal(freshGame.elements.get("timerStat").hidden, true);
assert.equal(freshGame.getStoredValue(STORAGE_KEY), null);

freshGame.pressKey("ArrowRight");
assert.match(freshGame.elements.get("statusText").textContent, /Blocked/);
assert.equal(freshGame.elements.get("scoreText").textContent, "0");

const board = freshGame.elements.get("gameCanvas");
const boardWidth = board.getBoundingClientRect().width;
const boardHeight = board.getBoundingClientRect().height;
const clickTrainingRoom = fraction => board.dispatch("click", {
  clientX: boardWidth * fraction,
  clientY: boardHeight / 2
});
for (const fraction of [0.17, 0.5, 0.83]) {
  clickTrainingRoom(fraction);
}
freshGame.advanceTime(200);
freshGame.pressKey("ArrowRight");
assert.equal(freshGame.elements.get("scoreText").textContent, "100");
freshGame.elements.get("restartButton").click();
assert.equal(freshGame.elements.get("rotationsText").textContent, "0");
assert.equal(freshGame.elements.get("scoreText").textContent, "0");
assert.equal(freshGame.elements.get("statusText").textContent, "Training level — no timer.");

// Pausing preserves the current route, position, score, and rotations while blocking input.
const pausedTrainingGame = createGame();
startLevel(pausedTrainingGame);
const pausedTrainingBoard = pausedTrainingGame.elements.get("gameCanvas");
const pausedTrainingBounds = pausedTrainingBoard.getBoundingClientRect();
for (const fraction of [0.17, 0.5, 0.83]) {
  pausedTrainingBoard.dispatch("click", {
    clientX: pausedTrainingBounds.width * fraction,
    clientY: pausedTrainingBounds.height / 2
  });
}
pausedTrainingGame.advanceTime(200);
pausedTrainingGame.pressKey("ArrowRight");
assert.equal(pausedTrainingGame.elements.get("scoreText").textContent, "100");
assert.equal(pausedTrainingGame.elements.get("rotationsText").textContent, "3");
const statusBeforePause = pausedTrainingGame.elements.get("statusText").textContent;
pausedTrainingGame.elements.get("pauseButton").click();
assert.equal(pausedTrainingGame.elements.get("pauseOverlay").hidden, false);
assert.equal(pausedTrainingGame.elements.get("statusText").textContent, "Paused.");
pausedTrainingGame.pressKey("ArrowRight");
pausedTrainingGame.moveButtons[3].click();
pausedTrainingBoard.dispatch("click", {
  clientX: pausedTrainingBounds.width * 0.5,
  clientY: pausedTrainingBounds.height / 2
});
assert.equal(pausedTrainingGame.elements.get("levelCompletionOverlay").hidden, true);
assert.equal(pausedTrainingGame.elements.get("scoreText").textContent, "100");
assert.equal(pausedTrainingGame.elements.get("rotationsText").textContent, "3");
pausedTrainingGame.elements.get("resumeButton").click();
assert.equal(pausedTrainingGame.elements.get("pauseOverlay").hidden, true);
assert.equal(pausedTrainingGame.elements.get("statusText").textContent, statusBeforePause);
pausedTrainingGame.pressKey("ArrowRight");
assert.equal(pausedTrainingGame.elements.get("levelCompletionOverlay").hidden, false);

// Returning to the menu immediately after pausing an untouched level does not strand pause state.
const untouchedPausedGame = createGame();
startLevel(untouchedPausedGame);
untouchedPausedGame.elements.get("pauseButton").click();
untouchedPausedGame.elements.get("gameBackButton").click();
assert.equal(untouchedPausedGame.elements.get("gameScreen").hidden, true);
startLevel(untouchedPausedGame);
assert.equal(untouchedPausedGame.elements.get("pauseOverlay").hidden, true);
untouchedPausedGame.pressKey("ArrowRight");
assert.match(untouchedPausedGame.elements.get("statusText").textContent, /Blocked/);

// After restart the player is back at the entrance, so turning the first two rooms opens a step east.
for (const fraction of [0.17, 0.5]) {
  clickTrainingRoom(fraction);
}
freshGame.advanceTime(200);
freshGame.pressKey("ArrowRight");
assert.equal(freshGame.elements.get("scoreText").textContent, "100");
freshGame.setConfirmResult(false);
freshGame.elements.get("gameBackButton").click();
assert.equal(freshGame.elements.get("gameScreen").hidden, false);
assert.equal(freshGame.elements.get("scoreText").textContent, "100");
assert.equal(freshGame.elements.get("rotationsText").textContent, "2");
freshGame.setConfirmResult(true);
freshGame.elements.get("gameBackButton").click();
assert.equal(freshGame.elements.get("gameScreen").hidden, true);
assert.equal(freshGame.elements.get("scoreText").textContent, "0");
assert.equal(freshGame.elements.get("rotationsText").textContent, "0");
assert.equal(freshGame.getStoredValue(STORAGE_KEY), null);
startLevel(freshGame);

for (const fraction of [0.17, 0.5]) {
  clickTrainingRoom(fraction);
}
freshGame.advanceTime(200);
freshGame.pressKey("ArrowRight");
assert.equal(freshGame.elements.get("scoreText").textContent, "100");
freshGame.elements.get("restartButton").click();
assert.equal(freshGame.elements.get("rotationsText").textContent, "0");
assert.equal(freshGame.elements.get("scoreText").textContent, "0");
const confirmationCountAfterRestart = freshGame.getConfirmCount();
freshGame.elements.get("gameBackButton").click();
assert.equal(freshGame.elements.get("gameScreen").hidden, true);
assert.equal(freshGame.getConfirmCount(), confirmationCountAfterRestart);
assert.equal(freshGame.elements.get("rotationsText").textContent, "0");
startLevel(freshGame);

for (const fraction of [0.17, 0.5, 0.83]) {
  clickTrainingRoom(fraction);
}
freshGame.advanceTime(200);
assert.equal(freshGame.elements.get("rotationsText").textContent, "3");
assert.equal(freshGame.getStoredValue(STORAGE_KEY), null);
assert.match(freshGame.elements.get("statusText").textContent, /Press Right Arrow twice to reach the exit/);
assert.match(freshGame.elements.get("boardHint").innerHTML, /RIGHT ARROW ×2/);

freshGame.moveButtons[3].click();
assert.equal(freshGame.elements.get("scoreText").textContent, "100");
assert.match(freshGame.elements.get("statusText").textContent, /Press Right Arrow once more to exit/);
assert.equal(freshGame.getStoredValue(STORAGE_KEY), null);
freshGame.pressKey("ArrowRight");
assert.match(freshGame.elements.get("statusText").textContent, /Level 1 complete/);
assert.equal(freshGame.elements.get("nextLevelButton").hidden, true);
assert.equal(freshGame.elements.get("levelCompletionOverlay").hidden, false);
assert.equal(freshGame.elements.get("completionTitle").textContent, "LEVEL 1 COMPLETED!");
assert.equal(freshGame.elements.get("completionMessage").textContent, "Amazing! You solved the puzzle!");
assert.equal(freshGame.elements.get("completionScoreText").textContent, "625");
assert.equal(freshGame.elements.get("completionBestScoreText").textContent, "625");
assert.equal(freshGame.elements.get("completionFastestTimeText").textContent,
  freshGame.elements.get("completionTimeText").textContent);
assert.match(freshGame.elements.get("completionTimeText").textContent, /^\d+:\d{2}$/);

const levelOneProgress = JSON.parse(freshGame.getStoredValue(STORAGE_KEY));
assert.equal(levelOneProgress.version, 2);
assert.equal(levelOneProgress.highestUnlockedLevel, 2);
assert.equal(levelOneProgress.bestScore, 625);
assert.equal(levelOneProgress.bestScores[1], 625);
assert.equal(levelOneProgress.bestScores[2], null);
assert.deepEqual(levelOneProgress.completedLevels, [1]);
assert.equal(typeof levelOneProgress.bestCompletionTimes[1], "number");
assert.equal(levelOneProgress.bestCompletionTimes[2], null);
assert.equal(freshGame.elements.get("bestScoreText").textContent, "625");
assert.equal(freshGame.elements.get("highestUnlockedLevelText").textContent, "LEVEL 2");
assert.equal(freshGame.levelSelectButtons[0].classList.contains("completed"), true);
assert.equal(freshGame.elements.get("levelCardCompleteIcon1").hidden, false);
assert.equal(freshGame.levelSelectButtons[1].disabled, false);
assert.equal(freshGame.levelButtons[1].disabled, false);
assert.equal(freshGame.elements.get("levelCardStatus2").textContent, "AVAILABLE");

freshGame.pressKey("ArrowLeft");
clickTrainingRoom(0.5);
freshGame.pressKey("r");
assert.equal(freshGame.elements.get("scoreText").textContent, "625");
assert.equal(freshGame.elements.get("rotationsText").textContent, "3");
assert.equal(freshGame.elements.get("levelCompletionOverlay").hidden, false);
assert.deepEqual(JSON.parse(freshGame.getStoredValue(STORAGE_KEY)), levelOneProgress);

const playAgainGame = createGame();
completeTrainingLevel(playAgainGame);
const playAgainProgress = JSON.parse(playAgainGame.getStoredValue(STORAGE_KEY));
assert.equal(playAgainGame.elements.get("levelCompletionOverlay").hidden, false);
assert.equal(playAgainGame.elements.get("completionBestScoreText").textContent, "625");
const firstBestCompletionTime = playAgainProgress.bestCompletionTimes[1];
playAgainGame.elements.get("completionPlayAgainButton").click();
playAgainGame.runPendingTimers();
assert.equal(playAgainGame.elements.get("levelCompletionOverlay").hidden, true);
assert.equal(playAgainGame.elements.get("hudLevel").textContent, "01 / TRAINING");
assert.equal(playAgainGame.elements.get("rotationsText").textContent, "0");
assert.equal(playAgainGame.elements.get("timerStat").hidden, true);
assert.deepEqual(JSON.parse(playAgainGame.getStoredValue(STORAGE_KEY)), playAgainProgress);
completeTrainingLevel(playAgainGame, 4, 2000);
assert.equal(playAgainGame.elements.get("levelCompletionOverlay").hidden, false);
assert.equal(playAgainGame.elements.get("completionTitle").textContent, "LEVEL 1 COMPLETED!");
assert.equal(playAgainGame.elements.get("completionScoreText").textContent, "525");
assert.equal(playAgainGame.elements.get("completionBestScoreText").textContent, "625");
assert.equal(playAgainGame.elements.get("completionFastestTimeText").textContent, "0:00");
assert.equal(JSON.parse(playAgainGame.getStoredValue(STORAGE_KEY)).bestScores[1], 625);
assert.equal(JSON.parse(playAgainGame.getStoredValue(STORAGE_KEY)).bestCompletionTimes[1],
  firstBestCompletionTime);
playAgainGame.elements.get("completionNextLevelButton").click();
playAgainGame.runPendingTimers();
playAgainGame.levelButtons[1].click();
assert.equal(playAgainGame.elements.get("hudLevel").textContent, "02 / GAUNTLET");
assert.equal(playAgainGame.elements.get("timerText").textContent, "75s");
playAgainGame.levelButtons[0].click();
assert.equal(playAgainGame.elements.get("hudLevel").textContent, "01 / TRAINING");

const refreshedGame = createGame({ [STORAGE_KEY]: playAgainGame.getStoredValue(STORAGE_KEY) });
completeTrainingLevel(refreshedGame);
assert.equal(refreshedGame.elements.get("levelCompletionOverlay").hidden, false);
assert.equal(refreshedGame.elements.get("completionTitle").textContent, "LEVEL 1 COMPLETED!");

// Completing the route after the player has already reached the exit should still win.
const exitBeforeRouteCore = {
  ...core,
  createLevel1Puzzle() {
    return {
      level: 1,
      columns: 2,
      rows: 1,
      rooms: [
        new core.Room(0, 0, { east: true, west: true }),
        new core.Room(1, 0, { west: true, north: true, south: true })
      ],
      entrance: { x: 0, y: 0 },
      exit: { x: 1, y: 0 },
      path: [[0, 0], [1, 0]],
      obstacles: []
    };
  }
};
const exitBeforeRouteGame = createGame({}, exitBeforeRouteCore);
startLevel(exitBeforeRouteGame);
exitBeforeRouteGame.pressKey("ArrowRight");
assert.equal(exitBeforeRouteGame.elements.get("levelCompletionOverlay").hidden, true);
const exitBeforeRouteBoard = exitBeforeRouteGame.elements.get("gameCanvas");
const exitBeforeRouteBounds = exitBeforeRouteBoard.getBoundingClientRect();
exitBeforeRouteBoard.dispatch("click", {
  clientX: exitBeforeRouteBounds.width * 0.75,
  clientY: exitBeforeRouteBounds.height / 2
});
assert.equal(exitBeforeRouteGame.elements.get("levelCompletionOverlay").hidden, false);
assert.equal(exitBeforeRouteGame.elements.get("completionTitle").textContent, "LEVEL 1 COMPLETED!");

const levelTwoCore = {
  ...core,
  createLevel2Puzzle() {
    return {
      columns: 2,
      rows: 1,
      rooms: [
        new core.Room(0, 0, ["east", "west"]),
        new core.Room(1, 0, ["east", "west"])
      ],
      entrance: { x: 0, y: 0 },
      exit: { x: 1, y: 0 },
      path: [[0, 0], [1, 0]],
      obstacles: [],
      timeLimit: 75,
      instructions: "Test level."
    };
  }
};
const unlockedLevelTwoProgress = {
  version: 2,
  highestUnlockedLevel: 2,
  bestScore: 0,
  completedLevels: [1],
  bestScores: { 1: null, 2: null },
  bestCompletionTimes: { 1: null, 2: null }
};
const levelTwoCompletionGame = createGame({
  [STORAGE_KEY]: JSON.stringify(unlockedLevelTwoProgress)
}, levelTwoCore);
startLevel(levelTwoCompletionGame, 2);
levelTwoCompletionGame.pressKey("ArrowRight");
assert.equal(levelTwoCompletionGame.elements.get("levelCompletionOverlay").hidden, false);
assert.equal(levelTwoCompletionGame.elements.get("completionTitle").textContent, "LEVEL 2 COMPLETED!");
assert.equal(levelTwoCompletionGame.levelSelectButtons[1].classList.contains("completed"), true);
assert.equal(levelTwoCompletionGame.elements.get("completionNextLevelButton").hidden, false);
assert.equal(levelTwoCompletionGame.elements.get("completionPlayAgainButton").hidden, true);
assert.equal(levelTwoCompletionGame.elements.get("completionNextLevelButton").innerHTML, "PLAY AGAIN");
assert.equal(levelTwoCompletionGame.elements.get("completionBestScoreText").textContent,
  levelTwoCompletionGame.elements.get("completionScoreText").textContent);
assert.equal(JSON.parse(levelTwoCompletionGame.getStoredValue(STORAGE_KEY)).bestScores[2],
  Number(levelTwoCompletionGame.elements.get("completionBestScoreText").textContent.replace(/,/g, "")));
const levelTwoCompletionScore = levelTwoCompletionGame.elements.get("scoreText").textContent;
levelTwoCompletionGame.moveButtons[1].click();
assert.equal(levelTwoCompletionGame.elements.get("scoreText").textContent, levelTwoCompletionScore);
levelTwoCompletionGame.elements.get("completionNextLevelButton").click();
levelTwoCompletionGame.runPendingTimers();
assert.equal(levelTwoCompletionGame.elements.get("levelCompletionOverlay").hidden, true);
assert.equal(levelTwoCompletionGame.elements.get("hudLevel").textContent, "02 / GAUNTLET");
levelTwoCompletionGame.pressKey("ArrowRight");
assert.equal(levelTwoCompletionGame.elements.get("levelCompletionOverlay").hidden, false);

// Level 2 timer and room/player input stay frozen until resumed.
const pausedGauntletGame = createGame({
  [STORAGE_KEY]: JSON.stringify(unlockedLevelTwoProgress)
});
startLevel(pausedGauntletGame, 2);
pausedGauntletGame.advanceTime(1500);
const gauntletTimeBeforePause = pausedGauntletGame.elements.get("timerText").textContent;
pausedGauntletGame.pressKey("p");
assert.equal(pausedGauntletGame.elements.get("pauseOverlay").hidden, false);
pausedGauntletGame.pressKey("ArrowRight");
pausedGauntletGame.moveButtons[3].click();
const pausedGauntletBoard = pausedGauntletGame.elements.get("gameCanvas");
pausedGauntletBoard.dispatch("click", { clientX: 100, clientY: 100 });
assert.equal(pausedGauntletGame.elements.get("rotationsText").textContent, "0");
pausedGauntletGame.advanceTime(12000);
assert.equal(pausedGauntletGame.elements.get("timerText").textContent, gauntletTimeBeforePause);
assert.equal(pausedGauntletGame.getPendingFrameCount(), 0);
pausedGauntletGame.pressKey("p");
assert.equal(pausedGauntletGame.elements.get("pauseOverlay").hidden, true);
assert.equal(pausedGauntletGame.elements.get("timerText").textContent, gauntletTimeBeforePause);
pausedGauntletGame.advanceTime(1200);
assert.ok(Number.parseInt(pausedGauntletGame.elements.get("timerText").textContent, 10) <
  Number.parseInt(gauntletTimeBeforePause, 10));
pausedGauntletGame.elements.get("pauseButton").click();
pausedGauntletGame.elements.get("pauseRestartButton").click();
assert.equal(pausedGauntletGame.elements.get("pauseOverlay").hidden, true);
assert.equal(pausedGauntletGame.elements.get("timerText").textContent, "75s");
assert.equal(pausedGauntletGame.elements.get("rotationsText").textContent, "0");

const completionMenuGame = createGame();
completeTrainingLevel(completionMenuGame);
const menuProgress = JSON.parse(completionMenuGame.getStoredValue(STORAGE_KEY));
completionMenuGame.elements.get("completionMenuButton").click();
completionMenuGame.runPendingTimers();
assert.equal(completionMenuGame.elements.get("gameScreen").hidden, true);
assert.equal(completionMenuGame.elements.get("mainMenu").hidden, false);
assert.deepEqual(JSON.parse(completionMenuGame.getStoredValue(STORAGE_KEY)), menuProgress);
startLevel(completionMenuGame);
assert.equal(completionMenuGame.elements.get("gameScreen").hidden, false);
assert.equal(completionMenuGame.elements.get("hudLevel").textContent, "01 / TRAINING");
assert.equal(completionMenuGame.elements.get("rotationsText").textContent, "0");

// Leaving Level 2 resets the active attempt while pausing its timer and preserving saved progress.
freshGame.elements.get("completionNextLevelButton").click();
freshGame.runPendingTimers();
assert.equal(freshGame.elements.get("levelCompletionOverlay").hidden, true);
assert.equal(freshGame.elements.get("hudLevel").textContent, "02 / GAUNTLET");
assert.equal(freshGame.elements.get("timerStat").hidden, false);
assert.equal(freshGame.elements.get("timerText").textContent, "75s");
assert.equal(freshGame.elements.get("rotationsText").textContent, "0");
assert.equal(freshGame.elements.get("scoreText").textContent, "0");
freshGame.advanceTime(1500);
const timerBeforePause = freshGame.elements.get("timerText").textContent;
assert.ok(Number.parseInt(timerBeforePause, 10) < 75);

freshGame.setConfirmResult(false);
freshGame.elements.get("gameBackButton").click();
assert.equal(freshGame.elements.get("gameScreen").hidden, false);
assert.equal(freshGame.elements.get("timerText").textContent, timerBeforePause);
freshGame.advanceTime(1500);
assert.ok(Number.parseInt(freshGame.elements.get("timerText").textContent, 10) <
  Number.parseInt(timerBeforePause, 10));

freshGame.setConfirmResult(true);
freshGame.elements.get("gameBackButton").click();
assert.equal(freshGame.elements.get("gameScreen").hidden, true);
assert.equal(freshGame.elements.get("timerText").textContent, "75s");
assert.deepEqual(JSON.parse(freshGame.getStoredValue(STORAGE_KEY)), levelOneProgress);
freshGame.advanceTime(1500);
assert.equal(freshGame.elements.get("timerText").textContent, "75s");
assert.equal(freshGame.getPendingFrameCount(), 0);
startLevel(freshGame, 2);
freshGame.advanceTime(1500);
assert.ok(Number.parseInt(freshGame.elements.get("timerText").textContent, 10) < 75);
assert.equal(freshGame.getPendingFrameCount(), 1);

// Restart resets the timed level and a timeout enters the lose state without saving it.
freshGame.elements.get("restartButton").click();
assert.equal(freshGame.elements.get("timerText").textContent, "75s");
assert.equal(freshGame.elements.get("scoreText").textContent, "0");
assert.equal(freshGame.elements.get("rotationsText").textContent, "0");
freshGame.advanceTime(76000);
assert.match(freshGame.elements.get("statusText").textContent, /time ran out/);
assert.equal(freshGame.elements.get("timerText").textContent, "0s");
assert.deepEqual(JSON.parse(freshGame.getStoredValue(STORAGE_KEY)), levelOneProgress);

freshGame.elements.get("restartButton").click();
assert.equal(freshGame.elements.get("statusText").textContent, "Avoid blockers and reach the exit.");
assert.equal(freshGame.elements.get("timerText").textContent, "75s");

// Reset Progress honors cancellation and clears storage only after confirmation.
freshGame.elements.get("gameBackButton").click();
freshGame.setConfirmResult(false);
freshGame.elements.get("resetProgressButton").click();
assert.deepEqual(JSON.parse(freshGame.getStoredValue(STORAGE_KEY)), levelOneProgress);
freshGame.setConfirmResult(true);
freshGame.elements.get("resetProgressButton").click();
assert.equal(freshGame.getStoredValue(STORAGE_KEY), null);
assert.equal(freshGame.elements.get("bestScoreText").textContent, "0");
assert.equal(freshGame.elements.get("completedLevelsText").textContent, "None yet");
assert.equal(freshGame.levelSelectButtons[1].disabled, true);
assert.equal(freshGame.elements.get("levelCardStatus2").textContent, "LOCKED");

console.log("Game state, timing, scoring, and progress tests passed");
