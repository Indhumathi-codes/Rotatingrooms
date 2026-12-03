const assert = require("node:assert/strict");
const core = require("./core.js");

const {
  Room,
  Player,
  createPuzzle,
  createLevel1Puzzle,
  createLevel2Puzzle,
  MovingBlocker,
  areRoomsConnected,
  isPlayerAtExit,
  isLevelComplete,
  isPuzzleSolved,
  findConnectedPath
} = core;

// Level 1 is an unsolved, untimed 3-room training layout.
const level1 = createLevel1Puzzle();
assert.equal(level1.level, 1);
assert.equal(level1.columns, 3);
assert.equal(level1.rows, 1);
assert.equal(level1.timeLimit, undefined);
assert.equal(isPuzzleSolved(level1), false);
const level1Player = new Player(level1.entrance.x, level1.entrance.y);
for (let roomIndex = 0; roomIndex < level1.rooms.length; roomIndex++) {
  level1.rooms[roomIndex].rotateClockwise();
  level1.rooms[roomIndex].rotateClockwise();
  level1.rooms[roomIndex].rotateClockwise();
}
assert.equal(isPuzzleSolved(level1), true);
assert.equal(isLevelComplete(level1, level1Player), false);
assert.equal(level1Player.tryMove("east", level1), true);
assert.equal(level1Player.tryMove("east", level1), true);
assert.equal(isLevelComplete(level1, level1Player), true);

// Level 2 is larger, timed, and has moving blocker data.
const level2 = createLevel2Puzzle();
assert.equal(level2.level, 2);
assert.equal(level2.columns, 5);
assert.equal(level2.rows, 4);
assert.equal(level2.timeLimit, 75);
assert.equal(isPuzzleSolved(level2), false);

let level2SolvedConfiguration = null;
for (let mask = 0; mask < 16384; mask++) {
  const candidate = createLevel2Puzzle();
  let value = mask;
  candidate.path.forEach((_, routeIndex) => {
    const roomIndex = candidate.path[routeIndex][1] * candidate.columns +
      candidate.path[routeIndex][0];
    candidate.rooms[roomIndex].rotation = value % 4;
    value = Math.floor(value / 4);
  });
  if (isPuzzleSolved(candidate)) {
    level2SolvedConfiguration = candidate;
    break;
  }
}
assert.ok(level2SolvedConfiguration);
const level2Player = new Player(level2.exit.x, level2.exit.y);
assert.equal(isLevelComplete(level2SolvedConfiguration, level2Player), true);
const level2EntrancePlayer = new Player(level2.entrance.x, level2.entrance.y);
assert.equal(isLevelComplete(level2SolvedConfiguration, level2EntrancePlayer), false);

const blocker = new MovingBlocker([{ x: 1, y: 1 }, { x: 3, y: 1 }], 2);
assert.deepEqual(blocker.getOccupiedCell(0), { x: 1, y: 1 });
assert.deepEqual(blocker.getOccupiedCell(2), { x: 3, y: 1 });
assert.deepEqual(blocker.getOccupiedCell(4), { x: 1, y: 1 });

// One clockwise turn moves every named connection one position clockwise.
const room = new Room(0, 0, { north: true, east: false, south: false, west: false });
room.rotateClockwise();
assert.deepEqual(room.getConnections(), {
  north: false,
  east: true,
  south: false,
  west: false
});
assert.equal(room.rotation, 1);

// Each clockwise turn advances the opening through the four compass directions.
room.rotateClockwise();
assert.deepEqual(room.getConnections(), {
  north: false,
  east: false,
  south: true,
  west: false
});
room.rotateClockwise();
assert.deepEqual(room.getConnections(), {
  north: false,
  east: false,
  south: false,
  west: true
});
room.rotateClockwise();
assert.equal(room.rotation, 0);
assert.deepEqual(room.getConnections(), {
  north: true,
  east: false,
  south: false,
  west: false
});

// Multiple repeated turns update the actual state rather than only the visual state.
room.rotateClockwise();
room.rotateClockwise();
room.rotateClockwise();
assert.equal(room.rotation, 3);
assert.deepEqual(room.getConnections(), {
  north: false,
  east: false,
  south: false,
  west: true
});

// Directional validation requires matching openings on both neighbouring rooms.
const mutualPuzzle = {
  columns: 2,
  rows: 1,
  rooms: [
    new Room(0, 0, { east: true, west: true }),
    new Room(1, 0, { east: true, west: true })
  ],
  entrance: { x: 0, y: 0 },
  exit: { x: 1, y: 0 }
};
assert.ok(findConnectedPath(mutualPuzzle));

mutualPuzzle.rooms[1].baseConnections = { north: false, east: true, south: false, west: false };
assert.equal(findConnectedPath(mutualPuzzle), null);

// A player can cross mutual, open neighbouring connections.
const movementPuzzle = {
  columns: 2,
  rows: 1,
  rooms: [
    new Room(0, 0, { east: true }),
    new Room(1, 0, { west: true })
  ],
  obstacles: []
};
const player = new Player(0, 0);
assert.equal(player.tryMove("east", movementPuzzle), true);
assert.deepEqual(player.getPosition(), { x: 1, y: 0 });

// Closed or mismatched connections stop movement.
const blockedPuzzle = {
  columns: 2,
  rows: 1,
  rooms: [
    new Room(0, 0, { east: true }),
    new Room(1, 0, { west: false })
  ],
  obstacles: []
};
const blockedPlayer = new Player(0, 0);
assert.equal(blockedPlayer.tryMove("east", blockedPuzzle), false);
assert.deepEqual(blockedPlayer.getPosition(), { x: 0, y: 0 });
assert.equal(blockedPlayer.tryMove("northeast", blockedPuzzle), false);
assert.equal(areRoomsConnected(blockedPuzzle.rooms[0], new Room(2, 0, { west: true })), false);

// Board edges and obstacles also block movement.
const obstaclePuzzle = {
  columns: 2,
  rows: 1,
  rooms: [
    new Room(0, 0, { east: true }),
    new Room(1, 0, { west: true })
  ],
  obstacles: [{ x: 1, y: 0 }]
};
const obstaclePlayer = new Player(0, 0);
assert.equal(obstaclePlayer.tryMove("east", obstaclePuzzle), false);
assert.equal(obstaclePlayer.tryMove("west", obstaclePuzzle), false);

// Moving blocker occupancy immediately prevents movement and clears after it passes.
const patrol = new MovingBlocker([{ x: 1, y: 0 }, { x: 2, y: 0 }], 1.6);
const patrolPuzzle = {
  columns: 2,
  rows: 1,
  rooms: [
    new Room(0, 0, { east: true }),
    new Room(1, 0, { west: true })
  ],
  obstacles: [patrol.getOccupiedCell(0)]
};
const patrolPlayer = new Player(0, 0);
assert.equal(patrolPlayer.tryMove("east", patrolPuzzle), false);
patrolPuzzle.obstacles = [patrol.getOccupiedCell(1.6)];
assert.equal(patrolPlayer.tryMove("east", patrolPuzzle), true);

// Neighbour checks validate mutual openings in every direction.
const neighbourPairs = [
  [new Room(0, 1, { north: true }), new Room(0, 0, { south: true })],
  [new Room(0, 0, { east: true }), new Room(1, 0, { west: true })],
  [new Room(0, 0, { south: true }), new Room(0, 1, { north: true })],
  [new Room(1, 0, { west: true }), new Room(0, 0, { east: true })]
];
neighbourPairs.forEach(([first, second]) => {
  assert.equal(areRoomsConnected(first, second), true);
  second.baseConnections = { north: false, east: false, south: false, west: false };
  assert.equal(areRoomsConnected(first, second), false);
});

// Multiple route branches can all reach the exit.
const multiplePathPuzzle = {
  columns: 3,
  rows: 2,
  rooms: [
    new Room(0, 0, { east: true, south: true }),
    new Room(1, 0, { east: true, west: true, south: true }),
    new Room(2, 0, { west: true, south: true }),
    new Room(0, 1, { north: true, east: true }),
    new Room(1, 1, { north: true, east: true, west: true }),
    new Room(2, 1, { north: true, west: true })
  ],
  entrance: { x: 0, y: 0 },
  exit: { x: 2, y: 1 }
};
const multiplePath = findConnectedPath(multiplePathPuzzle);
assert.ok(multiplePath);
assert.equal(multiplePath.at(-1), 5);

// Obstacles and disconnected graphs must not be returned as valid paths.
const blockedGraph = {
  ...multiplePathPuzzle,
  obstacles: [{ x: 2, y: 1 }]
};
assert.equal(findConnectedPath(blockedGraph), null);
multiplePathPuzzle.rooms[5].baseConnections = { north: false, east: false, south: false, west: false };
assert.equal(findConnectedPath(multiplePathPuzzle), null);

// Reaching the exit is victory only when the puzzle graph is also solved.
multiplePathPuzzle.rooms[5].baseConnections = { north: true, east: true, south: false, west: true };
const exitPlayer = new Player(2, 1);
assert.equal(isPlayerAtExit(multiplePathPuzzle, exitPlayer), true);
assert.equal(isLevelComplete(multiplePathPuzzle, exitPlayer), false);

const puzzle = createPuzzle();

// The initial puzzle is not solved and has no false route to the exit.
assert.equal(isPuzzleSolved(puzzle), false);
assert.equal(findConnectedPath(puzzle), null);

// Search the valid 0-3 clockwise rotations for each room on the route.
const routeIndexes = [4, 5, 1, 2, 6, 7];
let foundSolvedPuzzle = false;
for (let mask = 0; mask < 4096; mask++) {
  const candidate = createPuzzle();
  let value = mask;
  routeIndexes.forEach(roomIndex => {
    candidate.rooms[roomIndex].rotation = value % 4;
    value = Math.floor(value / 4);
  });
  if (isPuzzleSolved(candidate)) {
    assert.ok(findConnectedPath(candidate));
    foundSolvedPuzzle = true;
    break;
  }
}

assert.equal(foundSolvedPuzzle, true);
console.log("Core mechanic and pathfinding tests passed");
