# Rotating Rooms

Rotating Rooms is a browser-based puzzle game built with HTML5 Canvas and vanilla JavaScript. Rotate connected rooms, make a continuous route from the entrance to the exit, and guide the player through it.

## Objective and controls

- Click a room to rotate it 90 degrees clockwise.
- Click the on-screen direction buttons, use the arrow keys, or press **W A S D** to move one room at a time.
- Press **P** or the in-game **Pause** button to pause or resume. Pausing stops the timer and gameplay without losing your current position or score.
- Press **R** to restart the current level.
- Neighbouring rooms connect only when both sides have an open door.
- Reach the exit after creating a valid entrance-to-exit path.
- In Level 1, once the route is ready, press **Right Arrow** twice; the game will prompt you after the first move.
- Use **Restart** to reset the current level. **Back to Menu** returns to the main menu; leaving an active attempt asks for confirmation and discards only temporary level progress. Saved scores and completed levels remain intact, and the Level 2 timer and blockers stop while away.

## Levels and features

- **Level 1 — Training:** a 3-room tutorial with no countdown.
- **Level 2 — Gauntlet:** a larger 5×4 puzzle with moving blockers and a 75-second countdown.
- **Level selection:** choose a card from **Play Game** or the instructions screen. Level 1 is available immediately; Level 2 unlocks after completing Level 1. Completed levels are marked and can be replayed.
- The HUD tracks score, room rotations, current status, and the Level 2 timer.
- Completing either level opens a celebration with the final score and time. Level 1 offers progression to Level 2; Level 2 offers a replay. Both offer a return to the menu.
- Levels have win and lose states; finishing Level 1 enables progression to Level 2.
- Completed levels, highest unlocked level, overall and per-level best scores, and per-level fastest completion times are stored in browser `localStorage`. The completion popup shows the current level's best score and fastest time. Use **Reset Progress** in the main menu to clear them. Temporary gameplay state is not saved.

## Run locally

There are no project dependencies or build step. You need a modern browser to play and Node.js to run the tests.

1. Clone the repository and enter its folder:

   ```sh
   git clone https://github.com/shreeharini77/Rotatingrooms.git
   cd Rotatingrooms
   ```

2. Serve the project folder with a static file server. For example, from PowerShell or a terminal with Python installed:

   ```sh
   python -m http.server 8000
   ```

3. Open `http://localhost:8000` in your browser.

The game uses only static files; the local server does not provide a game backend. Progress remains in that browser's local storage.

## Tests

Run the test scripts from the project folder:

```sh
node test-core.js
node test-game.js
```

`test-core.js` covers room rotation, reciprocal connections, pathfinding, player movement and collision, blockers, and level completion. `test-game.js` exercises the game controller with mocked browser APIs, including Level 1/2 behavior, completion celebration actions, scoring, timer pause and timeout, restart, progression, per-level records, legacy progress migration, and local progress persistence/reset.
