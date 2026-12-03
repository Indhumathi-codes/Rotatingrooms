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

function createGame(initialStorage = {}) {
  let now = 0;
  let nextFrameId = 0;
  let confirmResult = true;
  let confirmCount = 0;
  const frames = new Map();
  const storedValues = new Map(Object.entries(initialStorage));
  const elements = new Map();
  const windowListeners = new Map();
  const context = createDrawingContext();

  [
    "gameCanvas", "statusText", "boardHint", "restartButton", "nextLevelButton",
    "mainMenu", "instructionsScreen", "gameScreen", "playGameButton",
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
  const gameScreen = elements.get("gameScreen");
  gameScreen.querySelector = selector => {
    assert.equal(selector, ".eyebrow");
    return elements.get("eyebrow");
  };
  elements.get("mainMenu").hidden = false;
  elements.get("instructionsScreen").hidden = true;
  gameScreen.hidden = true;
  elements.get("nextLevelButton").hidden = true;
  elements.get("timerStat").hidden = true;

  const document = {
    getElementById: id => elements.get(id),
    querySelector: selector => {
      if (selector === ".brand") return elements.get("brand");
      if (selector === ".subtitle") return elements.get("subtitle");
      throw new Error(`Unexpected selector: ${selector}`);
    },
    querySelectorAll: selector => {
      assert.equal(selector, ".level-button");
      return levelButtons;
    }
  };

  const window = {
    devicePixelRatio: 1,
    RotatingRoomsCore: core,
    localStorage: {
      getItem: key => storedValues.has(key) ? storedValues.get(key) : null,
      setItem: (key, value) => storedValues.set(key, String(value)),
      removeItem: key => storedValues.delete(key)
    },
    confirm: () => {
      confirmCount += 1;
      return confirmResult;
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
    getStoredValue: key => storedValues.has(key) ? storedValues.get(key) : null,
    getPendingFrameCount: () => frames.size,
    advanceTime,
    pressKey,
    getConfirmCount: () => confirmCount,
    setConfirmResult: result => { confirmResult = result; }
  };
}

// Missing and malformed storage both start safely with empty progress.
const freshGame = createGame();
assert.equal(freshGame.elements.get("highestUnlockedLevelText").textContent, "LEVEL 1");
assert.equal(freshGame.elements.get("bestScoreText").textContent, "0");
assert.equal(freshGame.getStoredValue(STORAGE_KEY), null);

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

// Exercise the controller: Level 1 remains untimed, restarts cleanly, and saves only on victory.
freshGame.elements.get("playGameButton").click();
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
freshGame.elements.get("playGameButton").click();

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
freshGame.elements.get("playGameButton").click();

for (const fraction of [0.17, 0.5, 0.83]) {
  clickTrainingRoom(fraction);
}
freshGame.advanceTime(200);
assert.equal(freshGame.elements.get("rotationsText").textContent, "3");
assert.equal(freshGame.getStoredValue(STORAGE_KEY), null);

freshGame.pressKey("ArrowRight");
assert.equal(freshGame.elements.get("scoreText").textContent, "100");
assert.equal(freshGame.getStoredValue(STORAGE_KEY), null);
freshGame.pressKey("ArrowRight");
assert.match(freshGame.elements.get("statusText").textContent, /Level 1 complete/);
assert.equal(freshGame.elements.get("nextLevelButton").hidden, false);

const levelOneProgress = JSON.parse(freshGame.getStoredValue(STORAGE_KEY));
assert.equal(levelOneProgress.highestUnlockedLevel, 2);
assert.equal(levelOneProgress.bestScore, 625);
assert.deepEqual(levelOneProgress.completedLevels, [1]);
assert.equal(typeof levelOneProgress.bestCompletionTimes[1], "number");
assert.equal(levelOneProgress.bestCompletionTimes[2], null);
assert.equal(freshGame.elements.get("bestScoreText").textContent, "625");
assert.equal(freshGame.elements.get("highestUnlockedLevelText").textContent, "LEVEL 2");

// Leaving Level 2 resets the active attempt while pausing its timer and preserving saved progress.
freshGame.elements.get("nextLevelButton").click();
assert.equal(freshGame.elements.get("hudLevel").textContent, "02 / GAUNTLET");
assert.equal(freshGame.elements.get("timerStat").hidden, false);
assert.equal(freshGame.elements.get("timerText").textContent, "75s");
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
freshGame.elements.get("playGameButton").click();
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

console.log("Game state, timing, scoring, and progress tests passed");
