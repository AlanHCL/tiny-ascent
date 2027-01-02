# Tiny Ascent

A mixed reality climbing game for Meta Quest 3, built with WebXR and Three.js.
A 15 cm mountaineer with an ice axe works up icy ledges on one of your real walls: run and jump between platforms,
take caves that come out somewhere else, and paraglide down when you fall.

This is a first prototype. It has been tested with an emulator, not yet on a headset.

## Play

WebXR needs the page to be served over HTTPS (or from `localhost`).
There is no build step: host the folder as it is.

On a desktop, without a headset:

```bash
npm start
```

Then open http://localhost:8080.

On the Quest 3, open the hosted page in the Quest browser, press **Start in my
room**, and mark your walls (below).

## The web page

It opens on a splash screen: **Play**, **Start in my room (AR)** on a headset,
the default room or your own, one wall or all round, a new layout, music, and how
to play. **Menu** (or Escape) brings it back and pauses the game. Behind the climb
is a night sky with stars, moon and peaks, over rocky grassland. The walls are drawn as mountain faces.

The flat view follows the climber up close. The zoom button (or C, or pinching)
switches to a wider view or the whole view. AR options appear only on headsets.

## Hands, no controllers

Put the controllers down and the Quest switches to hand tracking. To play, put your
palms together as if praying.

| To do this | Gesture |
|---|---|
| Stand still | Palms together, fingers pointing up |
| Walk | Lean your joined hands left or right |
| Run | Lean them further |
| Jump | Flick your joined hands up |
| Enter a cave | Hold them upright at the cave mouth and flick up |
| Drop off a ledge | Flick them down |
| Swing the ice axe | Automatic when an animal or snowball is in reach |

With your hands apart:

| To do this | Gesture |
|---|---|
| Options | Left thumb to middle finger; point and pinch to choose |
| Mark a corner | Point at it and pinch with your right hand |
| Finish marking | Pinch with your left hand |

## Controls

| Action | Quest controllers | Keyboard | Gamepad |
|---|---|---|---|
| Walk / steer the glider | Thumbstick | Arrows or A, D | Left stick or D-pad |
| Run (hold) | Grip | Shift | Right bumper or trigger |
| Swing the ice axe | Trigger | F or J | X |
| Jump (hold for higher) | A or X | Space | A |
| Enter a cave | B | Up or W | Stick up |
| Drop off a ledge | Pull the thumbstick down | Down or S | D-pad down |
| Restart | In the menu | R | Start |
| Options menu | Y | | | |
| New level | | N | Y |
| Music on or off | Press a thumbstick in | M | |

Gamepads are read in the desktop preview. In the headset, use the Quest controllers.
Press C on desktop to make the camera follow the climber.
Add `?seed=7` to the address for a different level.

## In a flat browser window

Before starting AR, including in the Quest browser, use the control pad at the
bottom left: point and hold left or right to walk, up to jump (or to go through
a door), down to drop off a ledge, and the corners to jump sideways. The axe,
run and restart buttons are at the bottom right. The Quest does not pass
controller buttons or sticks to an ordinary web page.

## All round the room

By default the climb stays on one wall. Turn on **all round** to make the route
travel right round the room: in AR, mark more than one wall; on the web page, use
the **Walls** button or add `?walls=all` to the address.

## Your own room on the web page

1. On the Quest, press **Start in my room** and mark your walls. They are saved in
   that browser, and the web page then shows your room when you leave AR.
2. For another device, open **Room link and files**, then **Copy room link** (or
   **Save room file**) and open it there.

The room link and file contain your room's measurements, so share them only with
people you are happy to see them.

## The options menu

In AR, press **Y**. (The Quest keeps the menu button for its own menu.) The game pauses. Point and pull the trigger, or move with the stick
and press A, to carry on, restart, mark the walls again, choose tower mode, switch between one
wall and all round, turn music on or off, or leave AR. To go back into AR, press
**Start in my room** on the web page.

## Tower mode

A mountain in the middle of the floor, with the ledges spiralling up it and caves
that tunnel through to the far side. On the web page choose **Tower** on the
splash screen. In AR open the options (**Y**), pick **Tower mode**, then point at
the floor and pull the trigger, or press **A** for the middle of the room.

The mountain turns so that the climber stays in front of you, so you can play sitting
down. To walk round it yourself, switch off **Tower faces you** in the options (**Y**).

## Marking your walls

Point a controller at the floor where one end of a wall starts (its bottom corner)
and squeeze **grip**, then do the same at the other end. Press **A** to play. For
more walls, keep going corner by corner before pressing A; marking the first corner
again closes the room. **B** undoes, and the stick sets the wall height. Marks last
until you leave AR.

## The summit

Reach the flag for fireworks, confetti, a fanfare and a cheering mountaineer.

## Animals

A Yeti stands on a ledge near the highest doorway and throws snowballs, which
roll along the ledges and drop to the ones below. Jump over them or smash them
with the axe. He takes five hits to beat.

Wolves and bears patrol some ledges and charge if you get onto theirs. Face one
and swing the axe: a wolf takes one hit, a bear three. Bumping into one knocks
you back, and off the ledge if you are near the edge. Restarting brings them back.

## How the level is built

- `src/marking.js` turns the corners you mark into walls.
- `src/room.js` turns a wall's shape into one wall: its size, areas to keep
  clear, and furniture tops that act as ledges.
- `src/level.js` lays a route to the top where every jump is in reach, adds door
  pairs, then scatters side platforms.
- `src/surface.js` and `src/noise.js` give the rock, snow, fur and cloth their detail.
- `src/physics.js` handles running, jumping, doors and gliding.

`npm test` has a bot play the generated routes with the real physics.

## Not done yet

- Real objects do not hide the climber.
- Music only: there are no sound effects.
- The level is not anchored: recentring the headset asks you to mark the walls again.
