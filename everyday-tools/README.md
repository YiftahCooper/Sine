# Everyday tools for an installed Sine

Two stop-gap scripts for running Sine 2.3.4.1c (commit `fb0bd4c`) day to day until the
upstream bug [CosmoCreeper/Sine#790](https://github.com/CosmoCreeper/Sine/issues/790) is
fixed. The source fix itself is on this fork's `fix/updates-and-double-loading` branch.
These files are not part of Sine and are not loaded by it.

| File | What it does | How to run |
| --- | --- | --- |
| `patch-sine.mjs` | Patches an installed Sine so mods are never loaded twice in one window (which ran Zen out of memory on 2026-11-08), and gives each mod its own temporary folder during updates (also #790). Keeps each original as `<file>.before-sine-fix`; running it again changes nothing; stops without changes if the files differ from `fb0bd4c`. | With Zen fully closed, on Windows: `node patch-sine.mjs --profile "<profile folder>"`. For a test copy: `node patch-sine.mjs <chrome/JS dir>`. |
| `update-my-zen-mods.js` | Updates the owner's mods (the Zen-Mods collection plus two forks) one at a time with Sine's own update code, because updating several mods from one repo at once makes them collide. Moves debris from earlier failed updates aside; deletes nothing. | Paste into Zen's Browser Console (Ctrl+Shift+J), wait for "Done", then restart Zen. |

Checked on 2026-12-03: `patch-sine.mjs` applies cleanly to a copy of `fb0bd4c`, is a no-op
on a second run, and the patched Sine still loads in a disposable Zen 1.25b profile.
`update-my-zen-mods.js` was last used on 2026-11-08 and has not been re-run since.
