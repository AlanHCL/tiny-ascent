// Hands-only controls: pinches and movements turned into game actions.
// Takes joint positions and returns plain flags. No DOM or rendering here.

export const PINCH_ON = 0.018;
export const PINCH_OFF = 0.035; // wider than PINCH_ON, so a pinch does not flicker
export const DEAD_ZONE = 0.025; // how far the pinching hand moves before he walks
export const RUN_REACH = 0.12;
export const DROP_REACH = 0.09;
export const CHOP_SPEED = 0.9; // metres per second, downwards
const CHOP_HOLD = 0.12;
const CHOP_REST = 0.4;

const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

export function createHands() {
  const pinched = { left: false, right: false, menu: false };
  let origin = null; // where the walking pinch began
  let wristWas = null;
  let chop = 0;
  let rest = 0;

  const pinch = (name, gap) => {
    pinched[name] = gap < (pinched[name] ? PINCH_OFF : PINCH_ON);
    return pinched[name];
  };

  return {
    /**
     * `left` and `right` are { thumb, index, middle, wrist } positions, or null when the hand
     * is not seen. `across` is the player's right-hand direction, flat on the floor.
     */
    update({ left, right }, across, dt) {
      const out = { move: 0, run: false, jump: false, attack: false, down: false, menu: false, leftPinch: false, rightPinch: false, stick: null };

      if (left) {
        const index = apart(left.thumb, left.index);
        const middle = apart(left.thumb, left.middle);
        out.menu = pinch('menu', middle < index ? middle : 1);
        out.leftPinch = pinch('left', !out.menu && index <= middle ? index : 1);
      } else pinched.left = pinched.menu = false;

      // Walking: the pinch is a joystick, centred where it began.
      if (out.leftPinch) {
        const now = mid(left.thumb, left.index);
        origin ??= now;
        const side = (now[0] - origin[0]) * across[0] + (now[2] - origin[2]) * across[2];
        const up = now[1] - origin[1];
        if (-up > DROP_REACH && -up > Math.abs(side)) out.down = true;
        else if (Math.abs(side) > DEAD_ZONE) {
          out.move = Math.sign(side) * Math.min(1, 0.4 + (Math.abs(side) - DEAD_ZONE) / 0.05);
          out.run = Math.abs(side) > RUN_REACH;
        }
        out.stick = { origin, now };
      } else origin = null;

      if (right) out.rightPinch = out.jump = pinch('right', apart(right.thumb, right.index));
      else pinched.right = false;

      // A quick chop of the open right hand swings the axe.
      chop = Math.max(0, chop - dt);
      rest = Math.max(0, rest - dt);
      if (right && wristWas && dt > 0 && !out.rightPinch && !rest) {
        if ((wristWas[1] - right.wrist[1]) / dt > CHOP_SPEED) {
          chop = CHOP_HOLD;
          rest = CHOP_REST;
        }
      }
      wristWas = right ? right.wrist : null;
      out.attack = chop > 0;
      return out;
    },
  };
}
