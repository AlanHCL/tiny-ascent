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

Then open http://localhost:8080. It shows a pretend room.

On the Quest 3:

1. Run Space Setup (Settings, Physical Space) and check your walls. Mark windows,
   doors, pictures, screens and tables so the level can use them.
2. Open the hosted page in the Quest browser and press **Start in my room**.
3. Aim at a wall and pull the trigger.

If the outlines do not match your walls, press **A** on the wall screen to scan
again (choose **Choose a wall or rescan** in the menu to get back to that screen). The headset allows
this once each time you start AR. If it is still wrong, clear and redo the scan
in Settings, Physical Space.

**Clear cache and reload**, on the page before you start AR, downloads the game
again. It does not touch your room scan: the game saves none, and only the headset
can delete it (in its Space Setup settings). The wall screen shows how many walls
and other surfaces the headset is reporting.

## The web page

It opens on a splash screen: **Play**, **Start in my room (AR)** on a headset,
the default room or your own, one wall or all round, a new layout, music, and how
to play. **Menu** (or Escape) brings it back and pauses the game. Behind the climb
is a night sky with stars, moon and peaks, over rocky grassland. The walls are drawn as mountain faces, apart from any
you have added a photo of.

The flat view follows the climber up close. The zoom button (or C, or pinching)
switches to a wider view or the whole view. AR options appear only on headsets.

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
travel right round the room: press **B** on the "Choose a wall" screen (or use the menu) (the
highlighted walls are the ones it will use), or the **Walls** button on the web
page, or add `?walls=all` to the address. It starts on the wall you choose and
goes to the right, so it needs a scan where the walls meet at the corners.

## Your own room on the web page

1. On the Quest, press **Start in my room** and choose a wall. The scan is saved
   in that browser, and the web page then shows your room when you leave AR.
2. To use a phone, open **Saved room**, then **Copy room link** (or **Save room
   file**) and open it on the phone.
3. On the phone, tap a wall, allow the camera (or choose a photo you already
   have), and drag the four dots to the wall's
   corners. The photo is straightened to fit that wall.

The headset scan holds shapes only. The room link and file contain your room's
measurements, so share them only with people you are happy to see them. Photos
stay in the browser where you added them.

## The options menu

In AR, press **Y**. (The Quest keeps the menu button for its own menu.) The game pauses. Point and pull the trigger, or move with the stick
and press A, to carry on, restart, choose a wall or rescan, switch between one
wall and all round, turn music on or off, or leave AR. To go back into AR, press
**Start in my room** on the web page.

## Tower mode

A mountain in the middle of the floor, with the ledges spiralling up it and caves
that tunnel through to the far side. On the web page choose **Tower** on the
splash screen. In AR open the options (**Y**), pick **Tower mode**, then point at
the floor and pull the trigger, or press **A** for the middle of the room.

## Marking walls yourself

If the scan is offset or wrong, squeeze **grip** while choosing a wall (or pick
**Mark walls myself** in the options). Point at the floor where a wall starts and
pull the trigger, then where it ends. Carry on round the room for more walls, and
press **A** to play. Grip marks the spot under the controller instead, so you can
touch a wall that has furniture in front of it. **B** undoes, and the stick sets
the height. Marks last until you leave AR.

## If walls overlap

The headset can report other rooms and older scans along with this one. The game
uses the floor you are standing on to pick your room and keeps the newest of any
overlapping walls. To remove the extras for good, delete old rooms in the
headset's Space Setup settings and scan once.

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

- `src/room.js` turns the scanned planes into one wall: its size, areas to keep
  clear, and furniture tops that act as ledges.
- `src/level.js` lays a route to the top where every jump is in reach, adds door
  pairs, then scatters side platforms.
- `src/physics.js` handles running, jumping, doors and gliding.

`npm test` has a bot play the generated routes with the real physics.

## Not done yet

- Real objects do not hide the climber, and the glider does not collide with the room mesh.
- Music only: there are no sound effects.
- The level is not anchored: recentring the headset asks you to pick the wall again.
