#!/usr/bin/env node
// pulse-tui (also installed as `pulse`): the Pulse watchlist for any terminal,
// and the commands Rex's palette actions run.
import { realpathSync } from "node:fs";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";
import { QuoteError } from "../src/quotes.js";
import { Watchlist } from "../src/watchlist.js";
import { createStore } from "../src/store.js";

const name = basename(process.argv[1] ?? "") === "pulse" ? "pulse" : "pulse-tui";
const HELP = `${name} — stock and crypto quotes in your terminal

Usage:
  ${name}                   run the watchlist in this terminal
  ${name} add SYMBOL...     add tickers: AAPL, 0700.HK, ^GSPC, BTC/USDT
  ${name} remove SYMBOL...  remove tickers
  ${name} pause | resume | toggle-pause
  ${name} refresh           ask open Pulse panes for a round now
  ${name} list              print the watchlist
  ${name} rex install       add Pulse to Rex's command palette (edits Rex's init.lua)
  ${name} rex uninstall     take it out again
  ${name} --version
`;

const self = [process.execPath, realpathSync(fileURLToPath(import.meta.url))];
let [command = "tui", ...args] = process.argv.slice(2);
// `install` and `uninstall` are what Pulse for Rex called them; they still work.
if (command === "rex") {
  const [sub, ...rest] = args;
  [command, args] = sub === "install" || sub === "uninstall" ? [sub, rest] : ["rex-usage", []];
} else if (command === "install" || command === "uninstall") process.stderr.write(`(now \`${name} rex ${command}\`)\n`);

function editor() {
  const store = createStore();
  const offline = () => Promise.reject(new Error("not used"));
  return { store, watch: new Watchlist({ load: store.load, save: store.save, fetch: offline, now: Date.now, sleep: offline, changed() {} }) };
}

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

async function main() {
  switch (command) {
    case "tui": {
      const { runPane } = await import("../src/tui.js");
      const option = (name) => { const at = args.indexOf(name); return at === -1 ? undefined : args[at + 1]; };
      const ratio = Number(option("--ratio"));
      const beside = option("--beside");
      return runPane(self, beside && ratio > 0 && ratio < 1 ? { beside, ratio } : null);
    }
    case "detail": {
      const { runDetail } = await import("../src/tui.js");
      const at = args.indexOf("--quote");
      return runDetail(at === -1 ? "" : args[at + 1]);
    }
    case "prompt": {
      const { runPrompt } = await import("../src/tui.js");
      return runPrompt();
    }
    case "add": case "remove": {
      if (!args.length) {
        if (command === "add" && process.stdin.isTTY) {
          const { runPrompt } = await import("../src/tui.js");
          return runPrompt();
        }
        fail(`Usage: ${name} ${command} SYMBOL...`);
      }
      const { watch } = editor();
      for (const symbol of args) {
        try { console.log(watch[command](command === "remove" ? symbol.trim().toUpperCase() : symbol)); } catch (error) {
          fail(error instanceof QuoteError ? error.message : String(error?.message ?? error));
        }
      }
      return;
    }
    case "pause": case "resume": case "toggle-pause": {
      const { watch } = editor();
      const paused = command === "toggle-pause" ? !watch.preferences.paused : command === "pause";
      console.log(watch.pause(paused));
      return;
    }
    case "refresh": {
      createStore().requestRefresh();
      console.log("Asked open Pulse panes to refresh.");
      return;
    }
    case "list": {
      const { watch } = editor();
      console.log(watch.preferences.symbols.join("\n") || "Your watchlist is empty.");
      if (watch.preferences.paused) console.log("(automatic refresh is paused)");
      return;
    }
    case "install": case "uninstall": {
      const installer = await import("../src/install.js");
      try { console.log(installer[command]()); } catch (error) { fail(String(error?.message ?? error)); }
      return;
    }
    case "--version": case "-v": case "version": {
      const { VERSION } = await import("../src/tui.js");
      console.log(VERSION);
      return;
    }
    case "rex-usage":
      fail(`Usage: ${name} rex install | ${name} rex uninstall`);
      return;
    case "--help": case "-h": case "help":
      process.stdout.write(HELP);
      return;
    default:
      process.stderr.write(HELP);
      process.exit(2);
  }
}

main().catch((error) => fail(String(error?.stack ?? error)));
