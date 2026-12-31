// Hands-only controls: palms together steer, pinches work menus and marking.
// Takes joint positions and returns plain flags. No DOM or rendering here.

export const PINCH_ON = 0.018;
export const PINCH_OFF = 0.035; // wider than PINCH_ON, so a pinch does not flicker
export const JOIN_WRISTS = 0.14; // closer than this, palms count as together
export const JOIN_TIPS = 0.09;
const PART = 1.5; // they must move this much further apart to count as parted
export const LEAN = 0.2; // sideways share of the fingers' direction before he walks (about 12 degrees)
export const RUN_LEAN = 0.6; // about 37 degrees
export const FLICK_UP = 0.5; // metres per second
export const FLICK_DOWN = 0.6;
const JUMP_HOLD = 0.3;
const FLICK_REST = 0.6; // the hand coming back after a flick is not another flick
const SETTLE = 0.25; // bringing the hands together is not a flick
const ALONE = 0.16; // how far a single remaining hand may be from where the pair was

const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

export function createHands() {
  const pinched = { left: false, right: false, menu: false };
  let pair = null; // { wrist, tip, seen } while the palms are together
  let together = 0;
  let jump = 0;
  let down = 0;
  let rest = 0;

  const pinch = (name, gap) => {
    pinched[name] = gap < (pinched[name] ? PINCH_OFF : PINCH_ON);
    return pinched[name];
  };

  /** The joined hands as one. Pressed palms can hide a hand, so one is enough once joined. */
  function join(left, right) {
    if (left && right) {
      const stretch = pair ? PART : 1;
      if (apart(left.wrist, right.wrist) > JOIN_WRISTS * stretch || apart(left.middle, right.middle) > JOIN_TIPS * stretch) return null;
      return { wrist: mid(left.wrist, right.wrist), tip: mid(left.middle, right.middle), seen: 'both' };
    }
    const one = left ?? right;
    if (!pair || !one || apart(one.wrist, pair.wrist) > ALONE) return null;
    return { wrist: one.wrist, tip: one.middle, seen: left ? 'left' : 'right' };
  }

  return {
    /**
     * `left` and `right` are { thumb, index, middle, wrist } positions, or null when the hand
     * is not seen. `across` is the player's right-hand direction, flat on the floor.
     */
    update({ left, right }, across, dt) {
      const out = { move: 0, run: false, jump: false, attack: false, down: false, menu: false, leftPinch: false, rightPinch: false, stick: null };
      const now = join(left, right);
      jump = Math.max(0, jump - dt);
      down = Math.max(0, down - dt);
      rest = Math.max(0, rest - dt);

      if (now) {
        together += dt;
        const along = [0, 1, 2].map((i) => now.tip[i] - now.wrist[i]);
        const lean = (along[0] * across[0] + along[2] * across[2]) / (Math.hypot(...along) || 1);
        if (Math.abs(lean) > LEAN) {
          out.move = Math.sign(lean) * Math.min(1, 0.5 + (Math.abs(lean) - LEAN) * 2);
          out.run = Math.abs(lean) > RUN_LEAN;
        }
        // Speed only means something between two readings of the same hands.
        if (pair?.seen === now.seen && dt > 0 && together > SETTLE && !rest) {
          const speed = (now.wrist[1] - pair.wrist[1]) / dt;
          if (speed > FLICK_UP) { jump = JUMP_HOLD; rest = FLICK_REST; }
          else if (-speed > FLICK_DOWN) { down = 0.15; rest = FLICK_REST; }
        }
        out.stick = { origin: now.wrist, now: now.tip };
      } else together = 0;
      pair = now;
      out.jump = jump > 0;
      out.down = down > 0;

      // Pinches are for menus and marking, and are ignored while the hands are together.
      if (left && !now) {
        const index = apart(left.thumb, left.index);
        const middle = apart(left.thumb, left.middle);
        out.menu = pinch('menu', middle < index ? middle : 1);
        out.leftPinch = pinch('left', !out.menu && index <= middle ? index : 1);
      } else pinched.left = pinched.menu = false;
      if (right && !now) out.rightPinch = pinch('right', apart(right.thumb, right.index));
      else pinched.right = false;
      return out;
    },
  };
}
