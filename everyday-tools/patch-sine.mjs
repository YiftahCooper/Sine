// Patch Sine 2.3.4.1c (commit fb0bd4c) so mods are never loaded twice in one window.
//
// Why (found 2026-11-08): Sine could start a second copy of every mod in a window that
// already had them. With Browse-Bot's Library feature, two copies fight forever and Zen
// grows by ~100 MB per second until the PC freezes. It happened in two ways:
//   1. After a mod update (or "Check for updates", or the old update script), Sine
//      reloads mods in open windows. Mods loaded by the module loader were recorded under
//      the loader's own name, so Sine never saw them as loaded and imported them again.
//   2. On a slow start (e.g. after a hard power-off), Sine's startup rebuild and its
//      new-window listener both loaded mods into the first window.
// The patch also gives each mod its own temporary folder during updates (part of Sine issue #790; the earlier report #789 was closed in its favour).
//
// Usage (Windows; Zen must be fully closed):
//   node patch-sine.mjs --profile "<profile folder>"   patches that Zen profile, e.g. the
//                                                     folder name under %APPDATA%\zen\Profiles
//   node patch-sine.mjs <chrome/JS dir>               patches another Sine copy (for testing)
// Originals are kept next to each file as <name>.before-sine-fix. Running it again on a
// patched copy changes nothing. If the files differ from the version this was written for,
// it stops without changing anything.
import { readFileSync, writeFileSync, existsSync, renameSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

const live = process.argv[2] === "--profile";
const PROFILE = live ? process.argv[3] : undefined;
if ((live && !PROFILE) || process.argv[2] === undefined) {
  console.error('Usage: node patch-sine.mjs --profile "<profile folder>"  or  node patch-sine.mjs <chrome/JS dir>');
  process.exit(1);
}
const jsDir = live ? join(process.env.APPDATA, "zen", "Profiles", PROFILE, "chrome", "JS") : process.argv[2];

if (live) {
  const running = execFileSync("tasklist", ["/FI", "IMAGENAME eq zen.exe", "/NH"], { encoding: "utf8" });
  if (/zen\.exe/i.test(running)) {
    console.error("Zen is running. Quit Zen completely, then run this again. Nothing was changed.");
    process.exit(1);
  }
}

const MARKER = "sine-fix:no-duplicate-mods";
const edits = {
  "core/manager.sys.mjs": [
    [
`    window.addUnloadListener = (callback, scriptPath) => {
      let script;

      // Only allow custom script paths if it's from a trusted file.
      if (script === "chrome://userscripts/content/services/module_loader.mjs") {
        script = scriptPath;
      } else {
        script = Components.stack.caller?.filename.split("?")[0];
      }
`,
`    window.addUnloadListener = (callback, scriptPath) => {
      // ${MARKER}: the module loader registers each mod module under the mod's own path.
      // Recording it under the loader's path made every later rebuild import a second copy.
      // Only allow custom script paths if it's from a trusted file.
      const caller = Components.stack.caller?.filename.split("?")[0];
      const script =
        caller === "chrome://userscripts/content/services/module_loader.mjs" && scriptPath
          ? scriptPath
          : caller;
`,
    ],
    [
`  async rebuildMods(rebuildJS = true, reloadStyles = true) {`,
`  async rebuildMods(rebuildJS = true, reloadStyles = true, injectIntoWindows = true) {`,
    ],
    [
`    // TODO: Only refresh scripts that must be refreshed.
    const processes = utils.getProcesses();`,
`    // ${MARKER}: at startup the window listener loads mods into every window; injecting here
    // as well raced with it on slow starts and loaded every mod twice.
    if (!injectIntoWindows) return;

    // TODO: Only refresh scripts that must be refreshed.
    const processes = utils.getProcesses();`,
    ],
    [
`        for (const scriptPath of Object.keys(scripts)) {
          if (scriptPath.endsWith(".uc.js")) {
            Services.scriptloader.loadSubScriptWithOptions(\`chrome://sine/content/\${scriptPath}\`, {
              target: window,
              ignoreCache: true,
            });
          }
        }`,
`        for (const scriptPath of Object.keys(scripts)) {
          if (scriptPath.endsWith(".uc.js")) {
            const chromePath = \`chrome://sine/content/\${scriptPath}\`;
            // ${MARKER}: record the load so a later rebuild does not run a second copy here.
            if (this.#unloadListeners.get(chromePath)?.has(window)) continue;
            this.addUnloadListener(chromePath, window, null);
            Services.scriptloader.loadSubScriptWithOptions(chromePath, {
              target: window,
              ignoreCache: true,
            });
          }
        }`,
    ],
    [
`      const tempFolder = PathUtils.join(utils.modsDir, "temp");
`,
`      // Mods update in parallel, so each one needs its own temporary folder.
      const tempFolder = PathUtils.join(utils.modsDir, \`temp-\${newThemeData.id}\`);
      await IOUtils.remove(tempFolder, { recursive: true });
`,
    ],
  ],
  "sine.sys.mjs": [
    [
`    manager.rebuildMods();

    // Check for mod updates.`,
`    // ${MARKER}: windows get their mods from the window listener registered above.
    manager.rebuildMods(true, true, false);

    // Check for mod updates.`,
    ],
  ],
};

// Check everything first; write nothing unless every edit applies cleanly.
const planned = [];
for (const [rel, list] of Object.entries(edits)) {
  const file = join(jsDir, ...rel.split("/"));
  const text = readFileSync(file, "utf8");
  if (text.includes(MARKER)) { console.log(`Already patched: ${rel}`); continue; }
  let next = text;
  for (const [before, after] of list) {
    if (next.split(before).length !== 2) {
      console.error(`Not changed: ${rel} differs from the Sine version this patch was written for. Nothing was changed.`);
      process.exit(1);
    }
    next = next.replace(before, after);
  }
  planned.push([file, text, next, rel]);
}
for (const [file, text, next, rel] of planned) {
  if (!existsSync(file + ".before-sine-fix")) writeFileSync(file + ".before-sine-fix", text);
  writeFileSync(file, next);
  console.log(`Patched: ${rel}`);
}

if (live && planned.length) {
  // Zen keeps compiled copies of these files in its startup cache; set it aside so the
  // patched files are used on the next start (Zen rebuilds the cache by itself).
  const cache = join(process.env.LOCALAPPDATA, "zen", "Profiles", PROFILE, "startupCache");
  if (existsSync(cache)) {
    const aside = `${cache}.before-sine-fix-${Date.now()}`;
    renameSync(cache, aside);
    console.log(`Startup cache set aside: ${aside}`);
  }
}
console.log(planned.length ? "Done. Start Zen normally." : "Nothing to do.");
