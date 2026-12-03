const assert = require("node:assert/strict");
const core = require("./core.js");

const { Room, Player, createPuzzle, isPuzzleSolved, findConnectedPath } = core;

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

// Repeating the turn four times returns to the original orientation.
room.rotateClockwise();
room.rotateClockwise();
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

const puzzle = createPuzzle();

// The initial puzzle is not solved and has no false route to the exit.
assert.equal(isPuzzleSolved(puzzle), false);
assert.equal(findConnectedPath(puzzle), null);

// Search the valid 0-3 clockwise rotations for each room on the route.
const routeIndexes = [4, 5, 1, 2, 6, 7];
for (let mask = 0; mask < 4096; mask++) {
  const candidate = createPuzzle();
  let value = mask;
  routeIndexes.forEach(roomIndex => {
    candidate.rooms[roomIndex].rotation = value % 4;
    value = Math.floor(value / 4);
  });
  if (isPuzzleSolved(candidate)) {
    assert.ok(findConnectedPath(candidate));
    console.log("Core mechanic tests passed");
    process.exit(0);
  }
}

throw new Error("No solved rotation state was found");
