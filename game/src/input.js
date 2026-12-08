// Input: keyboard and mouse, turned into the semantic actions the
// match reads each fixed step. Pressed edges (pass/shoot/tackle) fire
// once per keypress, not once per held frame.

export function createInput() {
  return {
    up: false, down: false, left: false, right: false,
    sprint: false,
    passPressed: false, shootPressed: false, tacklePressed: false,
    shootHigh: false,
    clickPass: false, clickX: 0, clickY: 0,
  };
}

const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  ShiftLeft: 'sprint', ShiftRight: 'sprint',
};

// Attach listeners. `onFirstGesture` runs once (audio unlock, start).
// `onAnyKey` receives every keydown code for menu handling.
export function bindInput(input, canvas, onFirstGesture, onAnyKey) {
  let gestured = false;
  const gesture = () => {
    if (!gestured) {
      gestured = true;
      onFirstGesture();
    }
  };

  window.addEventListener('keydown', (e) => {
    gesture();
    onAnyKey(e.code);
    const dir = KEYMAP[e.code];
    if (dir) {
      input[dir] = true;
      e.preventDefault();
    }
    if (e.code === 'Space') {
      if (!e.repeat) {
        input.shootPressed = true;
        input.shootHigh = input.up; // aim high: hold up while shooting
      }
      e.preventDefault();
    }
    if (e.code === 'KeyX' && !e.repeat) input.passPressed = true;
    if (e.code === 'KeyC' && !e.repeat) input.tacklePressed = true;
  });
  window.addEventListener('keyup', (e) => {
    const dir = KEYMAP[e.code];
    if (dir) input[dir] = false;
  });
  canvas.addEventListener('pointerdown', (e) => {
    gesture();
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    input.clickX = (e.clientX - rect.left) * scaleX;
    input.clickY = (e.clientY - rect.top) * scaleY;
    input.clickPass = true;
  });
  window.addEventListener('blur', () => {
    input.up = input.down = input.left = input.right = false;
    input.sprint = false;
  });
}

// Clear the one-shot edges after the match has consumed them.
export function clearEdges(input) {
  input.passPressed = false;
  input.shootPressed = false;
  input.tacklePressed = false;
  input.clickPass = false;
}
