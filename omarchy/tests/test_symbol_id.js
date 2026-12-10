const test = require("node:test")
const assert = require("node:assert/strict")

const { load } = require("./qmljs.js")

const SymbolID = load("SymbolID.js")

test("canonical symbols round trip through parse and toString", () => {
  const cases = ["AAPL", "BRK-B", "700.HK", "600519.SH", "300750.SZ", "7203.T", "005930.KS", "035720.KQ"]
  for (const raw of cases) {
    assert.equal(SymbolID.toString(SymbolID.parse(raw)), raw, raw)
  }
})

test("HK codes are stored unpadded so one instrument has one identity", () => {
  assert.equal(SymbolID.toString(SymbolID.parse("00700.HK")), "700.HK")
  assert.equal(SymbolID.toString(SymbolID.parse("0700.HK")), "700.HK")
  assert.equal(SymbolID.toString(SymbolID.parse("700.HK")), "700.HK")
})

test("vendor index spellings resolve to one identity", () => {
  for (const raw of ["^GSPC", "INX", "SPX", "SPX.US", ".SPX"]) {
    const symbol = SymbolID.parse(raw)
    assert.equal(symbol.kind, SymbolID.KIND_INDEX, raw)
    assert.equal(symbol.id, "sp500", raw)
  }
  assert.equal(SymbolID.parse("^COMP").id, "nasdaqComposite")
  assert.equal(SymbolID.parse("NKY").id, "nikkei225")
  assert.equal(SymbolID.parse("^KS11").id, "kospi")
})

test("a numeric index code belongs only to the market that owns it", () => {
  // 000001 is the Shanghai Composite on the SSE and Ping An Bank on the SZSE.
  assert.equal(SymbolID.parse("000001.SH").kind, SymbolID.KIND_INDEX)
  assert.equal(SymbolID.parse("000001.SH").id, "shanghaiComposite")
  assert.equal(SymbolID.parse("000001.SZ").kind, SymbolID.KIND_SECURITY)
  assert.equal(SymbolID.parse("399006.SZ").id, "chiNext")
})

test("crypto is a structured pair, not a ticker", () => {
  const btc = SymbolID.parse("BTC/USDT")
  assert.equal(btc.kind, SymbolID.KIND_CRYPTO)
  assert.deepEqual(btc.pair, { baseAsset: "BTC", quoteAsset: "USDT" })
  assert.equal(SymbolID.displayCode(btc), "BTC/USDT")
  assert.equal(SymbolID.currencyCode(btc), "USDT")
})

test("metals resolve by code and know which are spot", () => {
  assert.equal(SymbolID.parse("GC").id, "gold")
  assert.equal(SymbolID.isSpotMetal(SymbolID.parse("GC")), false)
  assert.equal(SymbolID.isSpotMetal(SymbolID.parse("XAU")), true)
  assert.equal(SymbolID.parse("AU9999").market, "metalCN")
})

test("a hand-edited watchlist cannot smuggle in a code that can never quote", () => {
  for (const raw of ["garbage!!", "12345.SH", "TOOLONGTICKER", "", "   ", "72030.T"]) {
    assert.equal(SymbolID.parse(raw), null, raw)
  }
  // Tokyo codes may end in a letter since 2024.
  assert.equal(SymbolID.parse("130A.T").kind, SymbolID.KIND_SECURITY)
})

test("currency follows the market, and the quote asset for crypto", () => {
  assert.equal(SymbolID.currencyCode(SymbolID.parse("700.HK")), "HKD")
  assert.equal(SymbolID.currencyCode(SymbolID.parse("7203.T")), "JPY")
  assert.equal(SymbolID.currencyCode(SymbolID.parse("005930.KS")), "KRW")
  assert.equal(SymbolID.currencyCode(SymbolID.parse("600519.SH")), "CNY")
})

test("Taiwan and European listings round trip under their own suffixes", () => {
  const cases = { "2330.TW": "tw", "6488.TWO": "two", "00631L.TW": "tw", "VOD.L": "uk",
                  "SAP.DE": "de", "MC.PA": "fr", "ASML.AS": "nl", "NESN.SW": "ch" }
  for (const [raw, market] of Object.entries(cases)) {
    const symbol = SymbolID.parse(raw)
    assert.equal(symbol && symbol.market, market, raw)
    assert.equal(SymbolID.toString(symbol), raw, raw)
  }
})

test("a venue-suffixed code is never read as a metal contract", () => {
  // Air Liquide in Paris, not palladium; a bare PA still is.
  assert.equal(SymbolID.parse("AI.PA").kind, "security")
  assert.equal(SymbolID.parse("PA").kind, "metal")
  assert.equal(SymbolID.parse("GC.L").kind, "security")
})

test("currency pairs parse from Yahoo's spelling and print as a pair", () => {
  const pair = SymbolID.parse("USDCNY=X")
  assert.equal(pair.kind, "fx")
  assert.equal(SymbolID.toString(pair), "USDCNY=X")
  assert.equal(SymbolID.displayCode(pair), "USD/CNY")
  assert.equal(SymbolID.currencyCode(pair), "CNY")
  assert.equal(SymbolID.toString(SymbolID.create("fx", "eur/usd")), "EURUSD=X")
  // Two currencies, and two different ones.
  assert.equal(SymbolID.parse("USDUSD=X"), null)
  assert.equal(SymbolID.parse("ABCDEF=X"), null)
  // Without the marker a six-letter code is still a ticker.
  assert.equal(SymbolID.parse("USDCNY").kind, "security")
})

test("European and Taiwan indices resolve from Yahoo's and Pulse's spellings", () => {
  assert.equal(SymbolID.toString(SymbolID.parse("^FTSE")), "FTSE.L")
  assert.equal(SymbolID.toString(SymbolID.parse("FTSE.L")), "FTSE.L")
  assert.equal(SymbolID.toString(SymbolID.parse("^GDAXI")), "GDAXI.DE")
  assert.equal(SymbolID.toString(SymbolID.parse("TAIEX")), "TWII.TW")
  // DAX alone is a US-listed ETF, so it is not taken for the index.
  assert.equal(SymbolID.parse("DAX").kind, "security")
})
