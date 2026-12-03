(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.RotatingRoomsCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const DIRECTIONS = Object.freeze({
    NORTH: "north",
    EAST: "east",
    SOUTH: "south",
    WEST: "west"
  });

  const DIRECTION_ORDER = [
    DIRECTIONS.NORTH,
    DIRECTIONS.EAST,
    DIRECTIONS.SOUTH,
    DIRECTIONS.WEST
  ];

  const DIRECTION_DELTAS = Object.freeze({
    north: { x: 0, y: -1, opposite: DIRECTIONS.SOUTH },
    east: { x: 1, y: 0, opposite: DIRECTIONS.WEST },
    south: { x: 0, y: 1, opposite: DIRECTIONS.NORTH },
    west: { x: -1, y: 0, opposite: DIRECTIONS.EAST }
  });

  class Room {
    constructor(x, y, baseConnections, rotation = 0) {
      this.x = x;
      this.y = y;
      this.baseConnections = normalizeConnections(baseConnections);
      this.rotation = ((rotation % 4) + 4) % 4;
    }

    getConnections() {
      const connections = Object.fromEntries(DIRECTION_ORDER.map(direction => [direction, false]));
      DIRECTION_ORDER.forEach((direction, index) => {
        const rotatedIndex = (index + this.rotation) % 4;
        connections[DIRECTION_ORDER[rotatedIndex]] = this.baseConnections[direction];
      });
      return connections;
    }

    rotateClockwise() {
      this.rotation = (this.rotation + 1) % 4;
      return this.getConnections();
    }
  }

  function normalizeConnections(connections) {
    if (Array.isArray(connections)) {
      return Object.fromEntries(DIRECTION_ORDER.map(direction => [
        direction,
        connections.includes(direction)
      ]));
    }
    return Object.fromEntries(DIRECTION_ORDER.map(direction => [
      direction,
      Boolean(connections && connections[direction])
    ]));
  }

  function rotateConnectionsClockwise(connections) {
    const normalized = normalizeConnections(connections);
    return {
      north: normalized.west,
      east: normalized.north,
      south: normalized.east,
      west: normalized.south
    };
  }

  function getTargetConnections(path, pathIndex) {
    const [x, y] = path[pathIndex];
    const connections = { north: false, east: false, south: false, west: false };

    if (pathIndex === 0) connections.west = true;
    if (pathIndex === path.length - 1) connections.east = true;

    if (pathIndex > 0) {
      const [previousX, previousY] = path[pathIndex - 1];
      if (previousX < x) connections.west = true;
      else if (previousX > x) connections.east = true;
      else if (previousY < y) connections.north = true;
      else if (previousY > y) connections.south = true;
    }

    if (pathIndex < path.length - 1) {
      const [nextX, nextY] = path[pathIndex + 1];
      if (nextX > x) connections.east = true;
      else if (nextX < x) connections.west = true;
      else if (nextY > y) connections.south = true;
      else if (nextY < y) connections.north = true;
    }

    return connections;
  }

  function createPuzzle() {
    const columns = 4;
    const rows = 3;
    const path = [[0, 1], [1, 1], [1, 0], [2, 0], [2, 1], [3, 1]];
    const roomData = [
      { x: 0, y: 0, baseConnections: ["south", "west"] },
      { x: 1, y: 0, baseConnections: ["east", "south"] },
      { x: 2, y: 0, baseConnections: ["south", "west"] },
      { x: 3, y: 0, baseConnections: ["east", "south"] },
      { x: 0, y: 1, baseConnections: ["east", "west"] },
      { x: 1, y: 1, baseConnections: ["east", "west"] },
      { x: 2, y: 1, baseConnections: ["east", "west"] },
      { x: 3, y: 1, baseConnections: ["east", "west"] },
      { x: 0, y: 2, baseConnections: ["east", "south"] },
      { x: 1, y: 2, baseConnections: ["south", "west"] },
      { x: 2, y: 2, baseConnections: ["east", "south"] },
      { x: 3, y: 2, baseConnections: ["south", "west"] }
    ];

    const rooms = roomData.map(room => {
      const pathIndex = path.findIndex(([x, y]) => x === room.x && y === room.y);
      if (pathIndex < 0) return new Room(room.x, room.y, room.baseConnections);

      const target = getTargetConnections(path, pathIndex);
      let baseConnections = target;
      const scrambleTurns = (pathIndex % 3) + 1;
      for (let turn = 0; turn < scrambleTurns; turn++) {
        baseConnections = rotateConnectionsClockwise(baseConnections);
      }
      return new Room(room.x, room.y, baseConnections);
    });

    const entrance = { x: 0, y: 1 };
    const exit = { x: 3, y: 1 };
    return { columns, rows, rooms, entrance, exit, path };
  }

  function createLevel1Puzzle() {
    const columns = 3;
    const rows = 1;
    const path = [[0, 0], [1, 0], [2, 0]];
    const rooms = [
      new Room(0, 0, ["east", "west"], 1),
      new Room(1, 0, ["east", "west"], 1),
      new Room(2, 0, ["east", "west"], 1)
    ];
    return {
      level: 1,
      title: "Level 1: Training",
      instructions: "Click a room to rotate it clockwise. Use Arrow Keys or WASD to move through open doors.",
      nextLevel: "Level 2",
      columns,
      rows,
      rooms,
      entrance: { x: 0, y: 0 },
      exit: { x: 2, y: 0 },
      path,
      obstacles: []
    };
  }

  function createLevel2Puzzle() {
    const columns = 5;
    const rows = 4;
    const path = [[0, 2], [1, 2], [1, 1], [2, 1], [3, 1], [3, 0], [4, 0]];
    const roomData = [];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < columns; x++) {
        roomData.push({
          x,
          y,
          baseConnections: y === 0 || y === rows - 1
            ? ["east", "west"]
            : ["east", "west", "north", "south"]
        });
      }
    }

    const rooms = roomData.map(room => {
      const pathIndex = path.findIndex(([x, y]) => x === room.x && y === room.y);
      if (pathIndex < 0) return new Room(room.x, room.y, room.baseConnections);
      let baseConnections = getTargetConnections(path, pathIndex);
      const scrambleTurns = (pathIndex % 3) + 1;
      for (let turn = 0; turn < scrambleTurns; turn++) {
        baseConnections = rotateConnectionsClockwise(baseConnections);
      }
      return new Room(room.x, room.y, baseConnections);
    });

    return {
      level: 2,
      title: "Level 2: The Gauntlet",
      instructions: "Avoid moving blockers. Rotate rooms and reach the exit before time runs out.",
      timeLimit: 75,
      nextLevel: null,
      columns,
      rows,
      rooms,
      entrance: { x: 0, y: 2 },
      exit: { x: 4, y: 0 },
      path,
      obstacles: []
    };
  }

  class MovingBlocker {
    constructor(patrol, interval = 2) {
      this.patrol = patrol;
      this.interval = interval;
      this.phase = 0;
    }

    getPosition(elapsedSeconds) {
      if (this.patrol.length === 0) return null;
      if (this.patrol.length === 1) return { ...this.patrol[0] };
      const total = this.interval * this.patrol.length;
      const cycle = ((elapsedSeconds % total) + total) % total;
      const segment = Math.floor(cycle / this.interval) % this.patrol.length;
      const progress = (cycle % this.interval) / this.interval;
      const from = this.patrol[segment];
      const to = this.patrol[(segment + 1) % this.patrol.length];
      return {
        x: from.x + (to.x - from.x) * progress,
        y: from.y + (to.y - from.y) * progress
      };
    }

    getOccupiedCell(elapsedSeconds) {
      const position = this.getPosition(elapsedSeconds);
      if (!position) return null;
      return { x: Math.round(position.x), y: Math.round(position.y) };
    }
  }

  function findConnectedPath(puzzle) {
    const { columns, rows, rooms, entrance, exit } = puzzle;
    if (!Number.isInteger(columns) || !Number.isInteger(rows) ||
      !entrance || !exit || !rooms || rooms.length !== columns * rows) return null;

    const startIndex = entrance.y * columns + entrance.x;
    const goalIndex = exit.y * columns + exit.x;
    if (startIndex < 0 || goalIndex < 0 || startIndex >= rooms.length || goalIndex >= rooms.length) {
      return null;
    }

    const obstacles = new Set((puzzle.obstacles || []).map(obstacle =>
      obstacle.y * columns + obstacle.x
    ));
    if (obstacles.has(startIndex) || obstacles.has(goalIndex)) return null;

    const queue = [startIndex];
    const visited = new Set([startIndex]);
    const parent = new Map();

    while (queue.length) {
      const currentIndex = queue.shift();
      if (currentIndex === goalIndex) {
        const route = [];
        let cursor = goalIndex;
        while (cursor !== undefined) {
          route.push(cursor);
          cursor = parent.get(cursor);
        }
        route.reverse();
        return route;
      }

      const room = rooms[currentIndex];
      const connections = room.getConnections();
      if (obstacles.has(currentIndex)) continue;

      DIRECTION_ORDER.forEach(direction => {
        if (!connections[direction]) return;
        const delta = DIRECTION_DELTAS[direction];
        const nextX = room.x + delta.x;
        const nextY = room.y + delta.y;
        if (nextX < 0 || nextX >= columns || nextY < 0 || nextY >= rows) return;

        const nextIndex = nextY * columns + nextX;
        if (visited.has(nextIndex)) return;
        const nextRoom = rooms[nextIndex];
        if (obstacles.has(nextIndex)) return;
        if (!nextRoom.getConnections()[delta.opposite]) return;

        visited.add(nextIndex);
        parent.set(nextIndex, currentIndex);
        queue.push(nextIndex);
      });
    }

    return null;
  }

  function isEntranceConnected(puzzle) {
    const entranceIndex = puzzle.entrance.y * puzzle.columns + puzzle.entrance.x;
    const entranceConnections = puzzle.rooms[entranceIndex].getConnections();
    return entranceConnections[DIRECTIONS.WEST];
  }

  function isExitConnected(puzzle) {
    const exitIndex = puzzle.exit.y * puzzle.columns + puzzle.exit.x;
    const exitConnections = puzzle.rooms[exitIndex].getConnections();
    return exitConnections[DIRECTIONS.EAST];
  }

  function isPuzzleSolved(puzzle) {
    return isEntranceConnected(puzzle) &&
      isExitConnected(puzzle) &&
      findConnectedPath(puzzle) !== null;
  }

  function areRoomsConnected(firstRoom, secondRoom) {
    if (!firstRoom || !secondRoom) return false;
    const dx = secondRoom.x - firstRoom.x;
    const dy = secondRoom.y - firstRoom.y;
    let firstDirection;
    let secondDirection;
    if (dx === 1 && dy === 0) {
      firstDirection = DIRECTIONS.EAST;
      secondDirection = DIRECTIONS.WEST;
    } else if (dx === -1 && dy === 0) {
      firstDirection = DIRECTIONS.WEST;
      secondDirection = DIRECTIONS.EAST;
    } else if (dx === 0 && dy === 1) {
      firstDirection = DIRECTIONS.SOUTH;
      secondDirection = DIRECTIONS.NORTH;
    } else if (dx === 0 && dy === -1) {
      firstDirection = DIRECTIONS.NORTH;
      secondDirection = DIRECTIONS.SOUTH;
    } else {
      return false;
    }
    const firstConnections = firstRoom.getConnections();
    const secondConnections = secondRoom.getConnections();
    return firstConnections[firstDirection] && secondConnections[secondDirection];
  }

  function isPlayerAtExit(puzzle, player) {
    if (!puzzle || !player) return false;
    return player.x === puzzle.exit.x && player.y === puzzle.exit.y;
  }

  function isLevelComplete(puzzle, player) {
    return isPuzzleSolved(puzzle) && isPlayerAtExit(puzzle, player);
  }

  class Player {
    constructor(x, y) {
      this.x = x;
      this.y = y;
    }

    tryMove(direction, puzzle) {
      const delta = DIRECTION_DELTAS[direction];
      if (!delta) return false;

      const roomIndex = this.y * puzzle.columns + this.x;
      const room = puzzle.rooms[roomIndex];
      if (!room.getConnections()[direction]) return false;

      const nextX = this.x + delta.x;
      const nextY = this.y + delta.y;
      if (nextX < 0 || nextX >= puzzle.columns || nextY < 0 || nextY >= puzzle.rows) {
        return false;
      }

      const nextRoomIndex = nextY * puzzle.columns + nextX;
      const nextRoom = puzzle.rooms[nextRoomIndex];
      if (!nextRoom.getConnections()[delta.opposite]) return false;

      if (puzzle.obstacles && puzzle.obstacles.some(obstacle =>
        obstacle.x === nextX && obstacle.y === nextY
      )) return false;

      this.x = nextX;
      this.y = nextY;
      return true;
    }

    getPosition() {
      return { x: this.x, y: this.y };
    }
  }

  return {
    DIRECTIONS,
    DIRECTION_ORDER,
    Room,
    Player,
    createPuzzle,
    createLevel1Puzzle,
    createLevel2Puzzle,
    MovingBlocker,
    rotateConnectionsClockwise,
    areRoomsConnected,
    findConnectedPath,
    isPuzzleSolved,
    isPlayerAtExit,
    isLevelComplete
  };
});
