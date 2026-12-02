// Prismstorm Arena — keyboard and mouse state.
// The game loop polls this object once per step: movement axes from WASD or
// the arrow keys, the aim point in logical field coordinates, and whether
// the trigger is held (mouse button or Space). Enter is exposed as an edge
// trigger for starting and restarting.
export function createInput(canvas, toLogical) {
  const keys = new Set();
  const input = {
    mx: 0,
    my: 0,
    aimX: 0,
    aimY: 0,
    fire: false,
    startPressed: false,
    pausedPressed: false,
    consumeStart() {
      const was = this.startPressed;
      this.startPressed = false;
      return was;
    },
    consumePause() {
      const was = this.pausedPressed;
      this.pausedPressed = false;
      return was;
    },
  };

  let mouseDown = false;
  let mouseX = 0;
  let mouseY = 0;

  function refreshAxes() {
    const left = keys.has('a') || keys.has('arrowleft');
    const right = keys.has('d') || keys.has('arrowright');
    const up = keys.has('w') || keys.has('arrowup');
    const down = keys.has('s') || keys.has('arrowdown');
    input.mx = (right ? 1 : 0) - (left ? 1 : 0);
    input.my = (down ? 1 : 0) - (up ? 1 : 0);
    const len = Math.hypot(input.mx, input.my);
    if (len > 1) {
      input.mx /= len;
      input.my /= len;
    }
    input.fire = mouseDown || keys.has(' ');
  }

  function updateAim() {
    const p = toLogical(mouseX, mouseY);
    input.aimX = p.x;
    input.aimY = p.y;
  }

  window.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
    if (key === 'enter' && !event.repeat) input.startPressed = true;
    if ((key === 'p' || key === 'escape') && !event.repeat) input.pausedPressed = true;
    keys.add(key);
    refreshAxes();
  });
  window.addEventListener('keyup', (event) => {
    keys.delete(event.key.toLowerCase());
    refreshAxes();
  });
  window.addEventListener('blur', () => {
    keys.clear();
    mouseDown = false;
    refreshAxes();
  });
  canvas.addEventListener('mousemove', (event) => {
    const rect = canvas.getBoundingClientRect();
    mouseX = event.clientX - rect.left;
    mouseY = event.clientY - rect.top;
    updateAim();
  });
  canvas.addEventListener('mousedown', (event) => {
    if (event.button === 0) {
      mouseDown = true;
      input.startPressed = true;
      refreshAxes();
    }
  });
  window.addEventListener('mouseup', (event) => {
    if (event.button === 0) {
      mouseDown = false;
      refreshAxes();
    }
  });

  // Aim starts at field centre until the mouse first moves.
  mouseX = canvas.clientWidth / 2;
  mouseY = canvas.clientHeight / 3;
  updateAim();
  refreshAxes();
  return input;
}
