// Which source prices which instrument. Crypto pairs go to Binance, which is
// the sole source of truth for pairs; everything else to Yahoo. Callers ask
// here rather than naming an adapter, so the quote queue and the candle cache
// stay one code path for both.

.import "YahooAdapter.js" as Yahoo
.import "BinanceAdapter.js" as Binance

function adapterFor(symbol) {
  if (Binance.supports(symbol)) return Binance
  if (Yahoo.supports(symbol)) return Yahoo
  return null
}

function supports(symbol) {
  return adapterFor(symbol) !== null
}

function requestFor(symbol) {
  var adapter = adapterFor(symbol)
  return adapter ? adapter.requestFor(symbol) : null
}

function parseQuote(symbol, payload, spec, nowMs) {
  var adapter = adapterFor(symbol)
  if (adapter === Binance) return Binance.parseQuote(symbol, payload, nowMs)
  if (adapter === Yahoo) return Yahoo.parseQuote(symbol, payload, spec && spec.extended)
  return null
}

function candleRequest(symbol, period) {
  var adapter = adapterFor(symbol)
  return adapter ? adapter.candleRequest(symbol, period) : null
}

function parseCandles(symbol, payload) {
  var adapter = adapterFor(symbol)
  return adapter ? adapter.parseCandles(payload) : null
}

if (typeof module !== "undefined") module.exports = {
  adapterFor: adapterFor,
  supports: supports,
  requestFor: requestFor,
  parseQuote: parseQuote,
  candleRequest: candleRequest,
  parseCandles: parseCandles
}
