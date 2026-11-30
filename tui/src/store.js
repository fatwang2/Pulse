// Where Pulse TUI keeps the watchlist: one JSON file, shared by every Pulse
// pane and by the `pulse-tui` commands (Rex's palette runs them too). A second
// file is only touched, to ask running panes for a refresh. Before the first
// save, a watchlist left by Pulse for Rex (~/.config/pulse-rex) is read.
import { mkdirSync, readFileSync, renameSync, statSync, unwatchFile, watchFile, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const configHome = (env) => env.XDG_CONFIG_HOME || join(env.HOME || homedir(), ".config");

export function storeDir(env = process.env) {
  if (env.PULSE_TUI_HOME) return env.PULSE_TUI_HOME;
  if (env.PULSE_REX_HOME) return env.PULSE_REX_HOME;
  return join(configHome(env), "pulse-tui");
}

/** Pulse for Rex's watchlist, read once until this edition saves its own; none when a home is set. */
export function legacyFile(env = process.env) {
  if (env.PULSE_TUI_HOME || env.PULSE_REX_HOME) return null;
  return join(configHome(env), "pulse-rex", "watchlist.json");
}

export function createStore(dir = storeDir(), legacy = dir === storeDir() ? legacyFile() : null) {
  const file = join(dir, "watchlist.json");
  const refresh = join(dir, "refresh");
  const watched = [];
  return {
    file,
    /** The saved preferences, or undefined before the first edit (the starter list then applies). */
    load() {
      for (const path of [file, legacy]) {
        if (!path) continue;
        try { return JSON.parse(readFileSync(path, "utf8")); } catch { /* next */ }
      }
      return undefined;
    },
    save(preferences) {
      mkdirSync(dir, { recursive: true });
      // Written whole and renamed, so a pane never reads half a file.
      const temporary = `${file}.${process.pid}.tmp`;
      writeFileSync(temporary, JSON.stringify(preferences, null, 2) + "\n");
      renameSync(temporary, file);
    },
    requestRefresh() {
      mkdirSync(dir, { recursive: true });
      writeFileSync(refresh, String(Date.now()));
    },
    /** Calls `onEdit` when another process saves, `onRefresh` when one asks for a refresh. */
    watch(onEdit, onRefresh) {
      const poll = { interval: 700, persistent: false };
      const changed = (callback) => (current, previous) => {
        if (current.mtimeMs !== previous.mtimeMs) callback();
      };
      watchFile(file, poll, changed(onEdit));
      watchFile(refresh, poll, changed(onRefresh));
      watched.push(file, refresh);
    },
    close() {
      for (const path of watched.splice(0)) unwatchFile(path);
    },
    exists() {
      try { return statSync(file).isFile(); } catch { return false; }
    },
  };
}
