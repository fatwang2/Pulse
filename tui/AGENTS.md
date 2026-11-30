# Pulse TUI (formerly Pulse for Rex)

- A Node CLI (npm package `pulse-tui`, bins `pulse-tui` and `pulse`, one
  file) that runs the watchlist in any terminal, plus `lua/pulse.lua`, which
  Rex's `init.lua` loads. Rex lets config draw no UI, so in Rex the watchlist
  is the same program in a pane; the Lua only registers `rex.action`s and
  runs `pulse-tui`. No runtime dependencies.
- Every terminal comes first: Ghostty, iTerm2, Terminal, tmux, SSH. Rex calls
  (`session.new_layer`, `session.resize_pane`) happen only when `REX_SESSION`
  is set, and each has a fallback that works without Rex (the detail shows
  in place; the width is left alone). Never make a plain terminal need `rex`.
- Rex setup lives under `pulse-tui rex install|uninstall`. The bare
  `install`/`uninstall` are kept as old names for Pulse for Rex users.
- `src/quotes.js` and `src/watchlist.js` are copies of the Herdr mod's
  (`herdr/pulse/mods/pulse/`): only the header comment and `PULSE_URLS` differ,
  and a test checks it. Change all copies together. Keep them, `src/format.js`
  and `src/store.js` free of Rex calls so `node --test` can run them.
- `src/format.js` is pure: state in, lines out. Every line must fit its pane
  width (a test draws many sizes); measure with `cells`, cut with `fit`.
- The watchlist lives in `~/.config/pulse-tui` (`PULSE_TUI_HOME`, or the old
  `PULSE_REX_HOME`). Until it is first saved, `~/.config/pulse-rex/watchlist.json`
  is read so Pulse for Rex users keep their list. Never write to or delete the
  old file.
- `pulse-tui rex install` only adds or replaces the block between
  `-- >>> pulse >>>` and `-- <<< pulse <<<` in Rex's `init.lua`, runs
  `rex config check`, and restores the file when the check fails. Never touch
  the rest of the file, and never rewrite it on start or on use. The markers
  are the same as Pulse for Rex's, so installing replaces an old block.
- Pane width in Rex: Rex sizes splits by fraction and the app evens out a new
  split after it shows, so `pulse_open` passes `--beside` and `--ratio` and the
  pane calls `session.resize_pane` itself after it starts.
- The only hosts are `query1.finance.yahoo.com` and `data-api.binance.vision`.
  The only program is `rex`, and only in Rex (layers, resizing, config check
  and reload). Pulse for Mac links are OSC 8 hyperlinks; Pulse never opens a
  browser itself. Keep README and code in step on hosts, programs, storage and
  behavior.
- Promote Pulse for Mac only, modestly (the footer link, the detail's card,
  the README); name no other edition. Links carry `utm_source=tui`.
- Respect Yahoo cooldowns; never show cached data as fresh or unknown delay as
  real time. Crypto never waits on Yahoo.
- `preview.png` must be a screenshot of the real program running in a terminal.
- Test before release: run `pulse-tui` in a plain terminal and in tmux (list,
  `Enter` for the detail, `Esc`, the band in a short pane); and in a real Rex,
  `rex config check` on an `init.lua` that loads the Lua,
  `rex do <that file> --action pulse_open`, and a look at the pane, the layer
  and the band.
- Releases: bump `version` in `package.json` (the User-Agent reads it), merge
  to main, then push the tag `tui-v<version>`. `.github/workflows/release-tui.yml`
  checks the tag, tests, publishes `pulse-tui` to npm with provenance through
  npm trusted publishing (repository `fatwang2/Pulse`, workflow
  `release-tui.yml`, environment `npm`; no token is stored) and creates a
  GitHub release. A version npm already has is skipped. `rex-v*` tags are the
  old `rex-pulse-ticker` releases; that package is no longer published.
- `pulse-tui rex install` writes node and the package through a version
  manager's stable link when there is one (`…/node/current/bin/node`), so
  upgrading node doesn't break Rex's config.
