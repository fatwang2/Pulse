# Pulse TUI

A stock and crypto watchlist for your terminal, from the makers of
[Pulse for Mac](https://www.pulseticker.app/?utm_source=tui&utm_medium=readme).
It runs in Ghostty, iTerm2, Terminal, tmux, over SSH, and in a
[Rex](https://www.superlogical.com/rex) pane beside your agents.
Each ticker shows its price and its change. The selected ticker's day fills
the rest of the screen: a chart, the open, high, low and previous close, and
where the numbers come from. Stocks and indices come from Yahoo Finance,
crypto pairs (`BTC/USDT`) from Binance's public Spot data. Squeezed to six
rows or fewer, it draws a one-line quote band instead.

![Pulse TUI: the watchlist with the selected ticker's day below it](preview.png)

## Install

Needs Node.js 18.17 or later.

```sh
npm install --global pulse-tui
pulse-tui
```

The package installs two commands that do the same thing: `pulse-tui`, and
the shorter `pulse`. If another program on your `PATH` is already called
`pulse`, use `pulse-tui`.

## Use

- It starts with `AAPL`, `NVDA`, `^GSPC` and `BTC/USDT`.
- `↑` `↓` (or `j` `k`, or the mouse wheel) select a ticker; a click selects
  one, a second click opens it.
- `Enter` opens the selected ticker's day (in Rex, in a floating layer);
  `Esc` closes it.
- `a` adds a ticker: `AAPL`, `0700.HK`, `^GSPC`, `BTC/USDT`. `x` removes the
  selected one.
- `r` refreshes now; `p` pauses or resumes automatic refresh; `q` quits.
- From a shell: `pulse-tui add NVDA`, `pulse-tui remove NVDA`,
  `pulse-tui pause`, `pulse-tui resume`, `pulse-tui refresh`, `pulse-tui list`.
  Open watchlists pick changes up within a second.

Quotes refresh 60 seconds after each round. Stock prices are Yahoo's
regular-session quotes; exchange delays vary and are shown when Yahoo reports
them. Crypto changes and lines are 24-hour. A quote from an earlier day
carries its date. Early in a session, today's line only reaches as far as the
day has gone.

Want quotes in your menu bar, with charts and positions? That's
[Pulse for Mac](https://www.pulseticker.app/?utm_source=tui&utm_medium=readme).

## In Rex

Rex's `rex` command must be on your `PATH`.

```sh
pulse-tui rex install
```

`pulse-tui rex install` adds one marked block to the end of Rex's `init.lua`
(`~/.config/rex/init.lua`, or where `REX_CONFIG` points), checks it with
`rex config check`, and reloads Rex's config. If the check fails, the file is
put back as it was. `pulse-tui rex uninstall` removes the block.

Then press **cmd+shift+p** in Rex and type **Pulse**:

| Action | Name | What it does |
| --- | --- | --- |
| Pulse: Open Watchlist | `pulse_open` | Opens the watchlist about 48 columns wide beside the focused pane, or focuses the one already open in this window |
| Pulse: Add Ticker… | `pulse_add` | A small prompt for a ticker; `rex do pulse_add symbol=0700.HK` adds one directly |
| Pulse: Refresh Quotes | `pulse_refresh` | One round now in every open Pulse pane |
| Pulse: Pause or Resume | `pulse_pause` | Stops automatic refresh, or starts it again |

No keys are bound by default. To bind one, add a line after the Pulse block in
`init.lua`, such as `rex.bind("cmd+shift+u", "pulse_open")`, or pass `keys` to
`setup`: `keys = { open = "cmd+shift+u" }`. `width = 56` makes the pane wider.

### Coming from Pulse for Rex

Pulse TUI is Pulse for Rex (`rex-pulse-ticker`, `pulse-rex`) under a new
name. The old package keeps working as it was. To move:

```sh
npm install --global pulse-tui
pulse-tui rex install        # replaces the Pulse block in init.lua
npm uninstall --global rex-pulse-ticker
```

Your watchlist in `~/.config/pulse-rex` is read until Pulse TUI saves its own
in `~/.config/pulse-tui`. `pulse-tui install` and `pulse-tui uninstall` still
work as the old names of `rex install` and `rex uninstall`.

## Privacy

The watchlist is saved in `~/.config/pulse-tui/watchlist.json` (or under
`XDG_CONFIG_HOME`, or `PULSE_TUI_HOME`); before its first save, Pulse reads
Pulse for Rex's `~/.config/pulse-rex/watchlist.json`. Watching a ticker sends
it to Yahoo Finance; watching a pair sends it to Binance. Pulse contacts no
other host and has no account or analytics. The Pulse for Mac links are
terminal hyperlinks to `https://www.pulseticker.app/`, tagged
`utm_source=tui&utm_medium=plugin`; your terminal opens them only when you
click one. The only program Pulse runs is `rex`, and only inside Rex: to open
its layers, set its pane's width, and check and reload Rex's config on
`rex install`. See the [Pulse privacy policy](https://www.pulseticker.app/privacy).

## How it fits into Rex

Rex has no plugin UI of its own, so in Rex, Pulse is this same terminal
program in a pane, and `lua/pulse.lua` is the glue Rex's config loads: four
`rex.action`s that open the pane with `rex.session.new_split` and change the
saved list by running `pulse-tui`. Inside Rex (`REX_SESSION` set), the pane
sizes itself with `session.resize_pane` once Rex shows it, and opens the
detail with `session.new_layer`; anywhere else it shows the detail in place.

## Development

```sh
node --test tui/tests/*.test.mjs
```

The tests cover drawing (every line fits its pane at every size, the chart,
the band, wide characters), keys, the shared watchlist file and the old one,
the CLI's names, the `init.lua` block, and that `quotes.js` and `watchlist.js`
match the Herdr mod's. The Lua needs Rex itself: write an `init.lua` that
`dofile`s `tui/lua/pulse.lua` and run `rex config check` on it.
