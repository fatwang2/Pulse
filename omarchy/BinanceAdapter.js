// Binance Spot over REST, for crypto pairs.
//
// The macOS app streams Binance's 1-second ticker over a WebSocket; this port
// keeps to the shell's polling loop instead, which is the Raycast extension's
// shape too. One klines request per pair carries everything a row shows: the
// last 24 hours in five-minute bars give the price (the last close), the
// 24-hour change (against the first bar's open, which is Binance's own rolling
// 24-hour reference), the range, the volume and the intraday line. The public
// market-data host needs no key.

.import "SymbolID.js" as SymbolID

var ID = "binance"
var NAME = "Binance"
var BASE = "https://data-api.binance.vision/api/v3/"

function wireSymbol(symbol) {
  if (!SymbolID.isCrypto(symbol)) return null
  return symbol.pair.baseAsset + symbol.pair.quoteAsset
}

function supports(symbol) {
  return wireSymbol(symbol) !== null
}

function requestFor(symbol) {
  var wire = wireSymbol(symbol)
  if (!wire) return null
  return {
    url: BASE + "klines?symbol=" + encodeURIComponent(wire) + "&interval=5m&limit=288",
    wireSymbol: wire,
    extended: false
  }
}

function finite(value) {
  var n = Number(value)
  return (value !== null && value !== undefined && value !== "" && isFinite(n)) ? n : null
}

// Klines rows are arrays: [openTime, open, high, low, close, volume, closeTime, ...],
// prices as strings. Rows that do not parse are skipped, not guessed at.
function bars(payload) {
  var out = []
  if (!payload || typeof payload.length !== "number") return out
  for (var i = 0; i < payload.length; i++) {
    var row = payload[i]
    if (!row || typeof row.length !== "number" || row.length < 7) continue
    var bar = {
      openTimeMs: finite(row[0]),
      open: finite(row[1]),
      high: finite(row[2]),
      low: finite(row[3]),
      close: finite(row[4]),
      volume: finite(row[5]),
      closeTimeMs: finite(row[6])
    }
    if (bar.openTimeMs === null || bar.open === null || bar.high === null
        || bar.low === null || bar.close === null) continue
    out.push(bar)
  }
  return out
}

// One klines response into a quote. `nowMs` caps the last bar's close time,
// which for the bar still forming lies in the future.
function parseQuote(symbol, payload, nowMs) {
  var rows = bars(payload)
  if (rows.length === 0) return null
  var first = rows[0]
  var last = rows[rows.length - 1]
  var high = -Infinity, low = Infinity, volume = 0
  var points = []
  for (var i = 0; i < rows.length; i++) {
    high = Math.max(high, rows[i].high)
    low = Math.min(low, rows[i].low)
    volume += rows[i].volume || 0
    points.push(rows[i].close)
  }
  var now = finite(nowMs)
  var closeTime = last.closeTimeMs !== null ? last.closeTimeMs : last.openTimeMs
  return {
    symbol: SymbolID.toString(symbol),
    market: "crypto",
    name: null,
    currencyCode: symbol.pair.quoteAsset,
    price: last.close,
    previousClose: first.open,
    open: first.open,
    high: high,
    low: low,
    volume: volume,
    turnover: null,
    timestampMs: now !== null ? Math.min(closeTime, now) : closeTime,
    marketState: "regular",
    sourceID: ID,
    sourceName: NAME,
    sourceDelaySeconds: 0,
    regularSession: null,
    series: points.length >= 2
      ? { points: points, min: Math.min.apply(null, points), max: Math.max.apply(null, points) }
      : null
  }
}

// The detail chart's periods, as Binance names its intervals.
var CANDLE_PERIODS = {
  day: { interval: "1d", limit: 180 },
  week: { interval: "1w", limit: 104 },
  month: { interval: "1M", limit: 120 }
}

function candleRequest(symbol, period) {
  var spec = CANDLE_PERIODS[String(period || "")]
  var wire = wireSymbol(symbol)
  if (!spec || !wire) return null
  return {
    url: BASE + "klines?symbol=" + encodeURIComponent(wire)
      + "&interval=" + spec.interval + "&limit=" + spec.limit,
    period: period
  }
}

function parseCandles(payload) {
  var rows = bars(payload)
  var candles = []
  for (var i = 0; i < rows.length; i++) {
    candles.push({
      timestampMs: rows[i].openTimeMs,
      open: rows[i].open, high: rows[i].high, low: rows[i].low, close: rows[i].close,
      volume: rows[i].volume || 0
    })
  }
  return candles.length > 0 ? candles : null
}

if (typeof module !== "undefined") module.exports = {
  ID: ID,
  NAME: NAME,
  wireSymbol: wireSymbol,
  supports: supports,
  requestFor: requestFor,
  parseQuote: parseQuote,
  CANDLE_PERIODS: CANDLE_PERIODS,
  candleRequest: candleRequest,
  parseCandles: parseCandles
}
