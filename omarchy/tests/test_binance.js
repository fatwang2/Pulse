const test = require("node:test")
const assert = require("node:assert/strict")

const { load } = require("./qmljs.js")

const SymbolID = load("SymbolID.js")
const Binance = load("BinanceAdapter.js")
const Sources = load("Sources.js")

const btc = SymbolID.parse("BTC/USDT")
// [openTime, open, high, low, close, volume, closeTime, ...]
const klines = [
  [1000, "100.0", "110.0", "95.0", "105.0", "2.0", 1299, "0", 1, "0", "0", "0"],
  [1300, "105.0", "120.0", "104.0", "118.0", "3.0", 1599, "0", 1, "0", "0", "0"],
  [1600, "118.0", "119.0", "90.0", "99.0", "5.0", 1899, "0", 1, "0", "0", "0"]
]

test("crypto pairs go to Binance, everything else to Yahoo", () => {
  assert.equal(Sources.adapterFor(btc).ID, "binance")
  assert.equal(Sources.adapterFor(SymbolID.parse("AAPL")).ID, "yahoo")
  assert.equal(Sources.adapterFor(SymbolID.parse("USDCNY=X")).ID, "yahoo")
  assert.equal(Binance.supports(SymbolID.parse("AAPL")), false)
  assert.match(Sources.requestFor(btc).url, /klines\?symbol=BTCUSDT&interval=5m&limit=288$/)
})

test("a klines response is a 24-hour quote with its intraday line", () => {
  const quote = Sources.parseQuote(btc, klines, null, 1700)
  assert.equal(quote.symbol, "BTC/USDT")
  assert.equal(quote.price, 99)
  assert.equal(quote.previousClose, 100)
  assert.equal(quote.high, 120)
  assert.equal(quote.low, 90)
  assert.equal(quote.volume, 10)
  assert.equal(quote.currencyCode, "USDT")
  assert.equal(quote.sourceDelaySeconds, 0)
  // The bar still forming closes in the future; the quote is stamped now.
  assert.equal(quote.timestampMs, 1700)
  assert.deepEqual(quote.series.points, [105, 118, 99])
})

test("an empty or malformed response is no quote, not a throw", () => {
  assert.equal(Binance.parseQuote(btc, [], 0), null)
  assert.equal(Binance.parseQuote(btc, { code: -1121, msg: "Invalid symbol." }, 0), null)
  assert.equal(Binance.parseQuote(btc, [["x"]], 0), null)
})

test("candles come from the matching kline interval", () => {
  assert.match(Sources.candleRequest(btc, "week").url, /interval=1w&limit=104$/)
  assert.equal(Sources.candleRequest(btc, "hour"), null)
  const candles = Sources.parseCandles(btc, klines)
  assert.equal(candles.length, 3)
  assert.deepEqual(candles[1], { timestampMs: 1300, open: 105, high: 120, low: 104, close: 118, volume: 3 })
})
