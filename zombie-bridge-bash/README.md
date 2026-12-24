# Zombie Bridge Bash

A cartoon squad shooter for phones. Drag to slide your squad along a sea bridge while it fires on its own.

- **Blue lane:** break the small barricade, then stand in the lane to collect +1 signs.
- **Yellow lane:** a much tougher barricade guarding bigger bonuses.
- **Middle:** zombies in waves. Any that reach you take squad members with them.
- **Boss:** from level 2, the last wave brings a boss. Move out of the red circle before the slam.

## Run it

Serve this folder with any static web server (`python3 -m http.server`) and open it on a phone or computer. There is no build step.
On a computer, drag with the mouse or use the arrow keys.

## Change it

- `js/levels.js`: `getLevel(n)` returns the waves, zombie toughness, barricades and theme for any level number.
- `js/toon.js`: the cartoon look, the characters and the bridge.
- `js/game.js`: rules, controls, menus and saved progress.
- `js/audio.js`: sound effects.

`bridgeBash.simulate(n, { dmg, rate, crew })` in the browser console plays a level instantly, which is handy after changing the balance.

`lib/three.min.js` is three.js r128 (MIT licence).
