// input.js — keyboard and mouse, merged into one driving input.
//
// Keyboard: arrows or WASD to drive, Space to brake, R to restart, P to
// pause, M to mute, Enter to start. Mouse: click the on-screen buttons, or
// hold the left button on the road — the car steers toward the pointer and
// the hold itself is the throttle, so the game is fully playable by mouse.

export function createInput(canvas) {
  const keys = new Set();
  const mouse = { down: false, x: 0, y: 0, inside: false };
  const pressed = new Set();

  function codeOf(e) {
    return e.code;
  }

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    if (!e.repeat) pressed.add(e.code);
    keys.add(e.code);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => {
    keys.clear();
    mouse.down = false;
  });

  canvas.addEventListener('pointerdown', (e) => {
    mouse.down = true;
    const rect = canvas.getBoundingClientRect();
    mouse.x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    mouse.y = ((e.clientY - rect.top) / rect.height) * canvas.height;
  });
  canvas.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    mouse.y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    mouse.inside = true;
  });
  canvas.addEventListener('pointerup', () => {
    mouse.down = false;
  });
  canvas.addEventListener('pointerleave', () => {
    mouse.inside = false;
    mouse.down = false;
  });

  function keyDown(code) {
    return keys.has(code);
  }

  return {
    keys,
    mouse,
    /** True once for the frame after the key went down. */
    wasPressed(code) {
      return pressed.has(code);
    },
    /** Clear the just-pressed set; call once per frame. */
    endFrame() {
      pressed.clear();
    },
    /**
     * Driving input for the player car. `carAngle` lets the mouse steer by
     * pointing: the car turns toward where the pointer sits relative to it.
     */
    driving(carAngle, carX, carY, camera) {
      let throttle = 0;
      let brake = 0;
      let steer = 0;
      if (keyDown('ArrowUp') || keyDown('KeyW')) throttle = 1;
      if (keyDown('ArrowDown') || keyDown('KeyS')) brake = 1;
      if (keyDown('Space')) brake = Math.max(brake, 1);
      if (keyDown('ArrowLeft') || keyDown('KeyA')) steer -= 1;
      if (keyDown('ArrowRight') || keyDown('KeyD')) steer += 1;

      if (mouse.down && mouse.inside && camera) {
        // Pointer in world space; steer toward it, hold to accelerate.
        const world = camera.screenToWorld(mouse.x, mouse.y);
        const dx = world.x - carX;
        const dy = world.y - carY;
        const dist = Math.hypot(dx, dy);
        if (dist > 30) {
          const want = Math.atan2(dy, dx);
          let diff = want - carAngle;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          steer = Math.max(-1, Math.min(1, diff * 2.2));
          throttle = 1;
        }
      }
      return { throttle, brake, steer };
    },
  };
}
