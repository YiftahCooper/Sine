// Update the owner's own Sine mods (Zen-Mods collection and forks) one at a time, using Sine's own update code.
//
// Why: Sine's "Check for updates" updates every mod at the same time. Mods that
// come from the Zen-Mods repository all pass through one shared
// sine-mods/temp folder, so updating several of them at once makes them collide
// and the update fails partway. This runs the same Sine code, one mod at a time.
//
// How: in Zen, open the Browser Console (Ctrl+Shift+J), paste this whole file,
// press Enter, and wait for "Done". Then restart Zen. The script only replaces
// files; it never reloads mods in the running window (that duplicated every mod
// and exhausted memory).
// It also moves debris left by earlier failed updates out of sine-mods into
// sine-mods-cleanup-<time> next to it (nothing is deleted). Only these seven
// mods are touched.
(async () => {
  const IDS = ["zen-site-appearance-toggle", "search-engine-select", "5b0aa51f-cea7-4de5-8344-3e86e77fb88d",
    "zen-icons-local", "context-menu-editor", "glance-button-position", "define-word"];
  const KEEP = { "5b0aa51f-cea7-4de5-8344-3e86e77fb88d": ["chrome.css", "preferences.json", "theme.json", "scripts", "README.md"] };
  const manager = ChromeUtils.importESModule("chrome://userscripts/content/core/manager.sys.mjs").default;
  const utils = ChromeUtils.importESModule("chrome://userscripts/content/core/utils.sys.mjs").default;
  const modsDir = utils.modsDir;
  const parking = PathUtils.join(PathUtils.parent(modsDir), "sine-mods-cleanup-" + Date.now());
  const park = async (path) => {
    await IOUtils.makeDirectory(parking, { ignoreExisting: true });
    await IOUtils.move(path, PathUtils.join(parking, PathUtils.filename(path)));
  };
  // 1. Debris from earlier failed updates.
  for (const name of ["temp", ...IDS.map((id) => "tmp-" + id), ...IDS.map((id) => id + ".zip")]) {
    const path = PathUtils.join(modsDir, name);
    if (await IOUtils.exists(path)) { await park(path); console.log("Moved aside:", name); }
  }
  for (const [id, keep] of Object.entries(KEEP)) {
    const folder = PathUtils.join(modsDir, id);
    if (!(await IOUtils.exists(folder))) continue;
    for (const child of await IOUtils.getChildren(folder)) {
      if (!keep.includes(PathUtils.filename(child))) {
        const target = PathUtils.join(parking, id);
        await IOUtils.makeDirectory(target, { ignoreExisting: true, createAncestors: true });
        await IOUtils.move(child, PathUtils.join(target, PathUtils.filename(child)));
        console.log("Moved aside:", id + "/" + PathUtils.filename(child));
      }
    }
  }
  // 2. One mod at a time, with Sine's own per-mod update.
  const updated = [];
  for (const id of IDS) {
    const mods = await utils.getMods();
    if (!mods[id]) { console.log("Not installed, skipped:", id); continue; }
    const before = mods[id].version;
    try {
      const result = await manager.processModUpdate(mods[id], mods, null);
      const after = (await utils.getMods())[id]?.version;
      console.log(result.changed ? `Updated ${id}: ${before} -> ${after}` : `Already current: ${id} ${before}`);
      if (result.changed) updated.push(id);
    } catch (error) {
      console.error(`FAILED ${id} (still ${before}):`, error);
    }
  }
  // Do NOT call manager.rebuildMods() here. In a running window Sine then starts a
  // second copy of every mod's script on top of the running ones, and Zen's memory
  // runs away (25 GB on 2026-11-08). New files take effect only after a restart.
  console.log(`Done. Updated ${updated.length} mod(s). Now fully quit and restart Zen; until then the old versions keep running.`);
})();
