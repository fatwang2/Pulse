const test = require("node:test")
const assert = require("node:assert/strict")

const { load } = require("./qmljs.js")

const Catalog = load("Catalog.js")

// A slice of the published catalog's shape (schema 1).
const document = {
  schema: 1,
  generatedAt: "2026-12-09T22:42:17Z",
  markets: ["us", "sh", "hk", "jp", "kr", "tw", "de", "ch"],
  securities: [
    { m: "us", c: "AAPL", n: { en: "Apple Inc.", "zh-Hans": "苹果公司", "zh-Hant": "蘋果公司" }, p: 0.95, x: "NASDAQ" },
    { m: "us", c: "NVDA", n: { en: "NVIDIA Corporation", "zh-Hans": "英伟达" }, p: 0.94, x: "NASDAQ" },
    { m: "us", c: "DLTR", n: { en: "Dollar Tree", "zh-Hans": "美元树公司" }, p: 0.5 },
    { m: "sh", c: "600519", n: { en: "Kweichow Moutai", "zh-Hans": "贵州茅台", "zh-Hant": "貴州茅台" }, p: 0.9 },
    { m: "hk", c: "700", n: { en: "Tencent", "zh-Hans": "腾讯控股", "zh-Hant": "騰訊控股" }, p: 0.9 },
    { m: "jp", c: "7203", n: { en: "Toyota Motor", ja: "トヨタ自動車" }, p: 0.85 },
    { m: "kr", c: "005930", n: { en: "Samsung Electronics", ko: "삼성전자" }, p: 0.85 },
    { m: "tw", c: "2330", n: { en: "TSMC", "zh-Hant": "台積電" }, p: 0.9 },
    { m: "de", c: "SAP", n: { en: "SAP SE" }, p: 0.7 },
    { m: "ch", c: "NESN", n: { en: "Nestlé S.A." }, p: 0.7 },
    { m: "us", c: "GLD", t: "etf", n: { en: "SPDR Gold Shares", "zh-Hans": "SPDR黄金ETF" }, p: 0.6 },
    { m: "xx", c: "NOPE", n: { en: "Unknown venue" } }
  ],
  crypto: [{ b: "BTC", p: 0.8 }, { b: "ETH", n: { en: "Ethereum", "zh-Hans": "以太坊" }, p: 0.77 }]
}

const index = Catalog.buildIndex(document)
const keys = (query, limit) => Catalog.lookup(index, query, limit || 5).map(r => r.key)
const first = query => Catalog.lookup(index, query, 1)[0]

test("folding drops case, width, accents and punctuation", () => {
  assert.equal(Catalog.fold("ＡＡＰＬ"), "aapl")
  assert.equal(Catalog.fold("Nestlé S.A."), "nestlesa")
  assert.equal(Catalog.fold("BRK.B"), "brkb")
  assert.equal(Catalog.fold("貴州 茅台"), "貴州茅台")
})

test("names in every language find their listing, named in the reader's script", () => {
  assert.deepEqual([first("茅台").key, first("茅台").name], ["600519.SH", "贵州茅台"])
  assert.deepEqual([first("貴州茅台").key, first("貴州茅台").name], ["600519.SH", "贵州茅台"])
  assert.deepEqual([first("トヨタ").key, first("トヨタ").name], ["7203.T", "トヨタ自動車"])
  assert.deepEqual([first("삼성전자").key, first("삼성전자").name], ["005930.KS", "삼성전자"])
  assert.equal(first("台積電").key, "2330.TW")
  // A Latin query reads English names.
  assert.deepEqual([first("moutai").key, first("moutai").name], ["600519.SH", "Kweichow Moutai"])
  assert.equal(first("nestle").key, "NESN.SW")
})

test("codes match in every spelling, exact before prefix", () => {
  assert.equal(first("nvda").key, "NVDA")
  assert.equal(first("00700").key, "700.HK")
  assert.equal(first("0700.HK").key, "700.HK")
  assert.equal(first("600519.SS").key, "600519.SH")
  assert.equal(first("SAP.DE").key, "SAP.DE")
})

test("Pulse's indices, metals and currency pairs are searchable by name", () => {
  assert.equal(first("恒生指数").key, "HSI.HK")
  assert.equal(first("道琼斯").key, "DJI")
  assert.equal(first("ftse").key, "FTSE.L")
  assert.equal(first("dax").key, "GDAXI.DE")
  assert.equal(first("黄金").key, "GC")
  assert.equal(first("gold").key, "GC")
  assert.equal(first("usdcny").key, "USDCNY=X")
  assert.equal(first("美元兑人民币").key, "USDCNY=X")
  assert.ok(keys("外汇", 40).indexOf("EURUSD=X") >= 0)
})

test("one Latin letter is not a metal, and a currency word is not every pair", () => {
  assert.ok(keys("g", 40).indexOf("GC") < 0)
  // Pairs match from the start of their name, never inside.
  assert.ok(keys("us dollar", 40).indexOf("USDCNY=X") >= 0)
  assert.ok(keys("dollar", 40).indexOf("USDCNY=X") < 0)
})

test("coins search as their USDT pair", () => {
  assert.equal(first("btc").key, "BTC/USDT")
  assert.equal(first("以太坊").key, "ETH/USDT")
})

test("typed codes that name their venue lead, and take the catalog's name", () => {
  const moutai = Catalog.lookup(index, "600519.SH", 5)
  assert.equal(moutai[0].key, "600519.SH")
  assert.equal(moutai[0].name, "Kweichow Moutai")
  assert.equal(moutai.filter(r => r.key === "600519.SH").length, 1)
  assert.equal(first("EUR/USD").key, "EURUSD=X")
  assert.equal(first("ETH/BTC").key, "ETH/BTC")
  assert.equal(first("6488.TWO").key, "6488.TWO")
  // A bare word is left to the index, not offered as a US ticker.
  assert.equal(Catalog.directMatch("nvidia"), null)
  // Venues Pulse does not model are not offered at all.
  assert.equal(Catalog.directMatch("9TO.F"), null)
})

test("listings on venues Pulse does not model are left out", () => {
  assert.equal(Catalog.lookup(index, "unknown venue", 5).length, 0)
})

test("a malformed catalog is refused", () => {
  assert.equal(Catalog.validCatalog(null), false)
  assert.equal(Catalog.validCatalog({ schema: 2, generatedAt: "x", securities: [] }), false)
  assert.equal(Catalog.validCatalog({ schema: 1, generatedAt: "x" }), false)
  assert.equal(Catalog.validCatalog(document), true)
})

test("building in slices gives the same index as building at once", () => {
  const sliced = Catalog.newIndex(document.generatedAt)
  Catalog.addBuiltins(sliced)
  let position = 0
  while (position < document.securities.length) {
    position = Catalog.addSecurities(sliced, document.securities, position, position + 3)
  }
  Catalog.addCoins(sliced, document.crypto)
  assert.deepEqual(sliced.candidates.map(c => c.key), index.candidates.map(c => c.key))
})

test("the catalog is refreshed once a day", () => {
  assert.equal(Catalog.isStale(0, 1000), true)
  assert.equal(Catalog.isStale(1000, 1000 + Catalog.DAY_MS - 1), false)
  assert.equal(Catalog.isStale(1000, 1000 + Catalog.DAY_MS), true)
})
