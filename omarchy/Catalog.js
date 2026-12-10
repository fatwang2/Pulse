// On-device search over Pulse's symbol catalog, ported from the Raycast
// extension's SymbolIndex (itself a port of the Mac app's SymbolSearchIndex).
//
// Yahoo's search index knows English names and tickers only and answers 400 to
// Chinese, Japanese and Korean text. Pulse publishes its own catalog — every
// listing in the markets it covers, named in English, Simplified and
// Traditional Chinese, Japanese and Korean — so `茅台`, `トヨタ` and `삼성전자`
// find their stocks. Every spelling is folded once when the index is built; a
// query ranks exact over prefix over substring matches, then by popularity.

.import "SymbolID.js" as SymbolID
.import "Sources.js" as Sources
.import "YahooAdapter.js" as Yahoo

var CATALOG_URL = "https://www.pulseticker.app/catalog/symbols-v1.json"
var DAY_MS = 24 * 60 * 60 * 1000

var LANGUAGES = ["en", "zh-Hans", "zh-Hant", "ja", "ko"]
var SECURITY_MARKETS = ["us", "hk", "sh", "sz", "jp", "kr", "kq", "tw", "two", "uk", "de", "fr", "nl", "ch"]
// The language a market's exchange names its listings in, the last fallback.
var LISTING_LANGUAGE = {
  us: "en", hk: "zh-Hant", tw: "zh-Hant", two: "zh-Hant", sh: "zh-Hans", sz: "zh-Hans",
  jp: "ja", kr: "ko", kq: "ko", uk: "en", de: "en", fr: "en", nl: "en", ch: "en"
}

// Pulse's own index list, named in every language Pulse speaks. `codes` are
// extra search spellings on top of SymbolID's aliases and Yahoo's ticker.
var INDEX_NAMES = {
  sp500: { codes: ["SP500"], names: ["S&P 500", "标普500指数", "標普500指數", "S&P 500", "S&P 500"] },
  nasdaqComposite: { codes: [], names: ["Nasdaq Composite", "纳斯达克综合指数", "那斯達克綜合指數", "ナスダック総合指数", "나스닥 종합지수"] },
  dowJonesIndustrial: { codes: ["DJIA", "DOW"], names: ["Dow Jones Industrial Average", "道琼斯工业平均指数", "道瓊工業平均指數", "ダウ平均", "다우존스 산업평균지수"] },
  nasdaq100: { codes: ["NASDAQ100"], names: ["Nasdaq 100", "纳斯达克100指数", "那斯達克100指數", "ナスダック100", "나스닥 100"] },
  vix: { codes: [], names: ["CBOE Volatility Index", "CBOE波动率指数", "CBOE波動率指數", "VIX指数", "VIX 변동성지수"] },
  russell1000: { codes: [], names: ["Russell 1000", "罗素1000指数", "羅素1000指數", "ラッセル1000", "러셀 1000"] },
  russell2000: { codes: [], names: ["Russell 2000", "罗素2000指数", "羅素2000指數", "ラッセル2000", "러셀 2000"] },
  hangSeng: { codes: [], names: ["Hang Seng Index", "恒生指数", "恒生指數", "ハンセン指数", "항셍지수"] },
  hangSengTech: { codes: [], names: ["Hang Seng TECH Index", "恒生科技指数", "恒生科技指數", "ハンセンテック指数", "항셍테크지수"] },
  shanghaiComposite: { codes: ["SSEC"], names: ["Shanghai Composite", "上证指数", "上證指數", "上海総合指数", "상하이종합지수"] },
  shenzhenComponent: { codes: ["SZI"], names: ["Shenzhen Component Index", "深证成指", "深證成指", "深セン成分指数", "선전성분지수"] },
  chiNext: { codes: ["CHINEXT"], names: ["ChiNext Index", "创业板指", "創業板指", "創業板指数", "차이넥스트지수"] },
  nikkei225: { codes: ["NIKKEI"], names: ["Nikkei 225", "日经225指数", "日經225指數", "日経平均株価", "닛케이 225"] },
  kospi: { codes: [], names: ["KOSPI Composite Index", "韩国综合指数", "韓國綜合指數", "韓国総合株価指数", "코스피"] },
  taiex: { codes: [], names: ["TAIEX", "台湾加权指数", "台灣加權指數", "台湾加権指数", "대만 가권지수"] },
  tpex: { codes: [], names: ["TPEx Index", "台湾柜买指数", "櫃買指數", "台湾店頭指数", "대만 장외지수"] },
  ftse100: { codes: [], names: ["FTSE 100", "英国富时100指数", "英國富時100指數", "FTSE100指数", "영국 FTSE 100 지수"] },
  dax: { codes: ["DAX"], names: ["DAX 40", "德国DAX指数", "德國DAX指數", "ドイツDAX指数", "독일 DAX 지수"] },
  cac40: { codes: [], names: ["CAC 40", "法国CAC40指数", "法國CAC40指數", "フランスCAC40指数", "프랑스 CAC 40 지수"] },
  aex: { codes: [], names: ["AEX Index", "荷兰AEX指数", "荷蘭AEX指數", "オランダAEX指数", "네덜란드 AEX 지수"] },
  smi: { codes: ["SMI"], names: ["Swiss Market Index", "瑞士SMI指数", "瑞士SMI指數", "スイスSMI指数", "스위스 SMI 지수"] }
}

var METAL_CATEGORY = ["贵金属", "貴金属", "metals", "precious metals"]

// The metals Yahoo prices: the COMEX and NYMEX futures. Spot gold and silver
// have no Yahoo quote, so they are not offered rather than answered with a
// future under a spot name.
var METAL_NAMES = {
  gold: { names: ["COMEX Gold", "纽约金", "紐約金", "NY金", "COMEX 금"],
          aliases: ["gold", "comex gold", "comex", "黄金", "纽约黄金", "美黄金", "金", "ゴールド", "きん"] },
  silver: { names: ["COMEX Silver", "纽约银", "紐約銀", "NY銀", "COMEX 은"],
            aliases: ["silver", "comex silver", "白银", "纽约白银", "美白银", "银", "シルバー", "ぎん"] },
  platinum: { names: ["NYMEX Platinum", "纽约铂金", "紐約鉑金", "NYプラチナ", "NYMEX 백금"],
              aliases: ["platinum", "nymex platinum", "铂金", "白金", "プラチナ", "はっきん"] },
  palladium: { names: ["NYMEX Palladium", "纽约钯金", "紐約鈀金", "NYパラジウム", "NYMEX 팔라듐"],
               aliases: ["palladium", "nymex palladium", "钯金", "パラジウム"] }
}

// The Mac app's forex list: yuan pairs first, then the majors, then other
// Asian and emerging-market dollars.
var FOREX_PAIRS = ["USDCNY", "USDCNH", "EURCNY", "GBPCNY", "HKDCNY", "CNYJPY", "AUDCNY",
                   "CADCNY", "CHFCNY", "SGDCNY", "EURCNH", "EURUSD", "USDJPY", "GBPUSD",
                   "USDHKD", "AUDUSD", "USDCAD", "USDCHF", "NZDUSD", "EURJPY", "EURGBP",
                   "EURCHF", "USDKRW", "USDTWD", "USDSGD", "USDTHB", "USDINR", "USDMXN",
                   "USDTRY", "USDBRL"]
var FOREX_CATEGORY = ["外汇", "汇率", "fx", "forex", "currency", "currencies", "exchange rate", "為替", "환율"]

// Currency names in LANGUAGES order, as Intl.DisplayNames gives them — the
// shell's JavaScript engine has no Intl, so they are spelled out here.
var CURRENCY_NAMES = {
  USD: ["US Dollar", "美元", "美元", "米ドル", "미국 달러"],
  CNY: ["Chinese Yuan", "人民币", "人民幣", "中国人民元", "중국 위안화"],
  CNH: ["Chinese Yuan (offshore)", "人民币（离岸）", "人民幣（離岸）", "中国人民元(オフショア)", "중국 위안화(역외)"],
  EUR: ["Euro", "欧元", "歐元", "ユーロ", "유로"],
  GBP: ["British Pound", "英镑", "英鎊", "英国ポンド", "영국 파운드"],
  HKD: ["Hong Kong Dollar", "港元", "港幣", "香港ドル", "홍콩 달러"],
  JPY: ["Japanese Yen", "日元", "日圓", "日本円", "일본 엔화"],
  AUD: ["Australian Dollar", "澳大利亚元", "澳幣", "オーストラリア ドル", "호주 달러"],
  CAD: ["Canadian Dollar", "加拿大元", "加幣", "カナダ ドル", "캐나다 달러"],
  CHF: ["Swiss Franc", "瑞士法郎", "瑞士法郎", "スイス フラン", "스위스 프랑"],
  SGD: ["Singapore Dollar", "新加坡元", "新加坡幣", "シンガポール ドル", "싱가포르 달러"],
  NZD: ["New Zealand Dollar", "新西兰元", "紐西蘭幣", "ニュージーランド ドル", "뉴질랜드 달러"],
  KRW: ["South Korean Won", "韩元", "韓元", "韓国ウォン", "대한민국 원"],
  TWD: ["New Taiwan Dollar", "新台币", "新台幣", "新台湾ドル", "신 타이완 달러"],
  THB: ["Thai Baht", "泰铢", "泰銖", "タイ バーツ", "태국 바트"],
  INR: ["Indian Rupee", "印度卢比", "印度盧比", "インド ルピー", "인도 루피"],
  MXN: ["Mexican Peso", "墨西哥比索", "墨西哥披索", "メキシコ ペソ", "멕시코 페소"],
  TRY: ["Turkish Lira", "土耳其里拉", "土耳其里拉", "トルコ リラ", "튀르키예 리라"],
  BRL: ["Brazilian Real", "巴西雷亚尔", "巴西雷亞爾", "ブラジル レアル", "브라질 레알"]
}

// A coin leads with its best-quoted pair; the catalog names coins, not pairs,
// and nearly every listed coin trades against USDT.
var CRYPTO_QUOTE = "USDT"

// --- Folding --------------------------------------------------------------
//
// Case, full width, Latin accents, spaces and punctuation fold away: `ＡＡＰＬ`,
// `Nestlé` and `BRK.B` become `aapl`, `nestle` and `brkb`. The shell's engine
// has no Unicode property escapes, so punctuation is listed rather than
// classified. Traditional Chinese is not converted to Simplified — the catalog
// carries both spellings for the names that differ.

var PUNCTUATION = /[\s!-\/:-@\[-`{-~\u00a0-\u00bf\u2000-\u206f\u3000-\u303f\u30fb\uff01-\uff0f\uff1a-\uff20\uff3b-\uff40\uff5b-\uff65]/g
var HAS_NORMALIZE = typeof String.prototype.normalize === "function"

function fold(raw) {
  var text = String(raw === null || raw === undefined ? "" : raw)
  // Most spellings are plain ASCII, and building the index folds every one of
  // them, so those skip the Unicode passes.
  if (/^[\x00-\x7f]*$/.test(text)) return text.toLowerCase().replace(PUNCTUATION, "")
  if (HAS_NORMALIZE) {
    text = text.normalize("NFKC").toLowerCase()
    // Accents only matter on Latin letters; Han, kana and Hangul skip the pass.
    if (/[\u00c0-\u024f\u1e00-\u1eff]/.test(text)) {
      text = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC")
    }
  } else {
    text = text.toLowerCase()
  }
  return text.replace(PUNCTUATION, "")
}

function isAscii(text) {
  return /^[\x20-\x7e]*$/.test(text)
}

// The reader's language, from the script they typed. Omarchy itself speaks
// English, so a Latin query reads English names.
function readerLanguage(query) {
  var text = String(query || "")
  if (/[\u3040-\u30ff]/.test(text)) return "ja"
  if (/[\uac00-\ud7af\u1100-\u11ff\u3130-\u318f]/.test(text)) return "ko"
  if (/[\u3400-\u9fff]/.test(text)) return "zh-Hans"
  return "en"
}

var NAME_FALLBACKS = {
  en: ["en"],
  "zh-Hans": ["zh-Hans", "zh-Hant", "en"],
  "zh-Hant": ["zh-Hant", "zh-Hans", "en"],
  ja: ["ja", "en", "zh-Hant", "zh-Hans"],
  ko: ["ko", "en", "zh-Hant", "zh-Hans"]
}

function displayName(names, language, market) {
  if (!names) return null
  var order = (NAME_FALLBACKS[language] || ["en"]).slice()
  if (LISTING_LANGUAGE[market]) order.push(LISTING_LANGUAGE[market])
  for (var i = 0; i < order.length; i++) {
    var name = names[order[i]]
    if (typeof name === "string" && name.replace(/\s+/g, "")) return name
  }
  for (var key in names) {
    if (typeof names[key] === "string" && names[key].replace(/\s+/g, "")) return names[key]
  }
  return null
}

function namesFrom(list) {
  var out = {}
  for (var i = 0; i < LANGUAGES.length; i++) if (list[i]) out[LANGUAGES[i]] = list[i]
  return out
}

function unique(keys) {
  var out = []
  var seen = {}
  for (var i = 0; i < keys.length; i++) {
    var key = keys[i]
    if (!key || seen[key]) continue
    seen[key] = true
    out.push(key)
  }
  return out
}

function foldAll(values) {
  var out = []
  for (var i = 0; i < values.length; i++) out.push(fold(values[i]))
  return unique(out)
}

function nameKeys(names) {
  var values = []
  for (var key in names) if (typeof names[key] === "string") values.push(names[key])
  return foldAll(values)
}

function padded(code, width) {
  var value = String(code)
  while (value.length < width) value = "0" + value
  return value
}

// Every way a listing's code is written: bare, zero-padded, with Pulse's
// suffix and with Yahoo's.
function codeSpellings(symbol, market, code) {
  var codes = [code, SymbolID.toString(symbol), Yahoo.wireSymbol(symbol)]
  if (market === "hk") codes.push(padded(code, 4), padded(code, 5), padded(code, 5) + ".HK")
  if (market === "sh") codes.push("SH" + code)
  if (market === "sz") codes.push("SZ" + code)
  return foldAll(codes)
}

// --- Building -------------------------------------------------------------

function validCatalog(document) {
  return !!document && document.schema === 1 && typeof document.generatedAt === "string"
    && !!document.securities && typeof document.securities.length === "number"
}

// Every folded spelling of a candidate lives in one string: codes, names and
// aliases as three groups, each key between separators. A query that is not
// anywhere in that string — nearly every candidate, for nearly every query —
// costs one indexOf, which is what keeps a keystroke fast over fifty thousand
// listings in the shell's interpreter.
var KEY = "\u0001", GROUP = "\u0002"

function candidate(symbol, kind, names, popularity, codes, aliases, exchange) {
  return {
    key: SymbolID.toString(symbol),
    symbol: symbol,
    kind: kind,
    names: names,
    exchange: exchange || null,
    popularity: Math.min(Math.max(Number(popularity) || 0, 0), 1),
    hay: codes.join(KEY) + GROUP + nameKeys(names).join(KEY) + GROUP
      + (aliases ? foldAll(aliases) : []).join(KEY),
    minLatin: 0,
    noSubstring: false
  }
}

// The searchable index. Pulse's own indices, metals and currency pairs are
// always in it; the catalog adds every listing and coin. Building is split
// into steps so the shell can spread fifty thousand listings over several
// frames instead of freezing the bar while it folds them.
function newIndex(generatedAt) {
  return { candidates: [], seen: {}, generatedAt: generatedAt || null, complete: false }
}

function push(index, entry) {
  if (!entry || index.seen[entry.key]) return
  index.seen[entry.key] = true
  index.candidates.push(entry)
}

function addBuiltins(index) {
  for (var id in INDEX_NAMES) {
    if (!Object.prototype.hasOwnProperty.call(INDEX_NAMES, id)) continue
    var meta = SymbolID.INDEXES[id]
    var benchmark = SymbolID.create(meta.market, meta.code)
    if (!benchmark) continue
    var wire = Yahoo.wireSymbol(benchmark)
    push(index, candidate(benchmark, "index", namesFrom(INDEX_NAMES[id].names), 0.95,
      foldAll([SymbolID.toString(benchmark), wire, wire.replace(/^\^/, "")]
        .concat(SymbolID.INDEX_ALIASES[id] || [], INDEX_NAMES[id].codes)), null, null))
  }

  // "黄金" means the contract to most people who type it, so metals rank at
  // full popularity; a one-letter Latin query is not a metal.
  for (var metalID in METAL_NAMES) {
    if (!Object.prototype.hasOwnProperty.call(METAL_NAMES, metalID)) continue
    var metal = SymbolID.create("metal", SymbolID.METALS[metalID].code)
    var code = SymbolID.code(metal)
    var entry = candidate(metal, "metal", namesFrom(METAL_NAMES[metalID].names), 1,
      foldAll([code, code + "=F", code + "F"]),
      METAL_NAMES[metalID].aliases.concat(METAL_CATEGORY),
      code === "PL" || code === "PA" ? "NYMEX" : "COMEX")
    entry.minLatin = 2
    push(index, entry)
  }

  // A currency pair is found by its code or by both currencies' names, and
  // only from the start of a word: "yuan" is not every yuan pair.
  for (var f = 0; f < FOREX_PAIRS.length; f++) {
    var pair = SymbolID.create("fx", FOREX_PAIRS[f])
    if (!pair) continue
    var base = CURRENCY_NAMES[pair.pair.base], quote = CURRENCY_NAMES[pair.pair.quote]
    var names = {}
    var joined = []
    for (var l = 0; l < LANGUAGES.length; l++) {
      names[LANGUAGES[l]] = base[l] + "/" + quote[l]
      if (l === 1 || l === 2) joined.push(base[l] + "兑" + quote[l], base[l] + "对" + quote[l])
    }
    var fx = candidate(pair, "fx", names, 0.5,
      foldAll([FOREX_PAIRS[f], SymbolID.toString(pair)]), joined.concat(FOREX_CATEGORY), "Forex")
    fx.minLatin = 3
    fx.noSubstring = true
    push(index, fx)
  }
}

function pickNames(source) {
  var out = {}
  for (var n = 0; n < LANGUAGES.length; n++) {
    var name = source && source[LANGUAGES[n]]
    if (typeof name === "string" && name) out[LANGUAGES[n]] = name
  }
  return out
}

// A catalog listing is a security by construction, so it skips the index and
// metal lookups `SymbolID.create` runs for a hand-typed code — fifty thousand
// times over, those are most of the build.
function catalogSecurity(market, code) {
  var normalized = SymbolID.normalizeSecurityCode(code, market)
  if (!SymbolID.isValidSecurityCode(normalized, market)) return null
  return { kind: SymbolID.KIND_SECURITY, market: market, code: normalized }
}

// Listings `from` up to `to` of the catalog's securities, stopping early once
// `deadlineMs` has passed so the shell keeps drawing frames. Returns where it
// stopped.
function addSecurities(index, securities, from, to, deadlineMs) {
  var end = Math.min(to, securities.length)
  for (var s = from; s < end; s++) {
    if (deadlineMs && (s - from) % 64 === 63 && Date.now() >= deadlineMs) return s
    var item = securities[s]
    if (!item || typeof item.c !== "string" || SECURITY_MARKETS.indexOf(item.m) < 0) continue
    var security = catalogSecurity(item.m, item.c)
    if (!security) continue
    push(index, candidate(security, item.t === "etf" ? "etf" : "equity", pickNames(item.n), item.p,
      codeSpellings(security, item.m, item.c), item.a, typeof item.x === "string" ? item.x : null))
  }
  return end
}

function addCoins(index, coins) {
  var list = coins || []
  for (var c = 0; c < list.length; c++) {
    var coin = list[c]
    if (!coin || typeof coin.b !== "string" || !coin.b) continue
    var asset = coin.b.toUpperCase()
    var crypto = SymbolID.create("crypto", asset + "/" + CRYPTO_QUOTE)
    if (!crypto) continue
    var coinNames = pickNames(coin.n)
    if (!coinNames.en) coinNames.en = asset
    push(index, candidate(crypto, "crypto", coinNames, coin.p === undefined ? 0.1 : coin.p,
      foldAll([asset, asset + CRYPTO_QUOTE]), coin.a, "Binance Spot"))
  }
}

// The whole index in one call, for tests and small documents.
function buildIndex(document) {
  var index = newIndex(document ? document.generatedAt : null)
  addBuiltins(index)
  var securities = (document && document.securities) || []
  addSecurities(index, securities, 0, securities.length)
  addCoins(index, document && document.crypto)
  index.complete = true
  return index
}

// --- Searching ------------------------------------------------------------

var EXACT_CODE = 0, EXACT_NAME = 1, EXACT_ALIAS = 2
var CODE_PREFIX = 3, NAME_PREFIX = 4, ALIAS_PREFIX = 5, SUBSTRING = 6

// Exact, prefix and substring match kinds for codes, names and aliases. A
// code is never matched inside: `AAPL` is not a hit for `AP`.
var MATCH_RULES = [[EXACT_CODE, CODE_PREFIX, -1],
                   [EXACT_NAME, NAME_PREFIX, SUBSTRING],
                   [EXACT_ALIAS, ALIAS_PREFIX, SUBSTRING]]

function tier(match) {
  return match <= EXACT_ALIAS ? 0 : (match <= ALIAS_PREFIX ? 1 : 2)
}

function result(entry, language) {
  return {
    key: entry.key,
    symbol: entry.symbol,
    displayCode: SymbolID.displayCode(entry.symbol),
    market: entry.symbol.market,
    name: displayName(entry.names, language, entry.symbol.market),
    exchangeName: entry.exchange,
    type: entry.kind
  }
}

function search(index, rawQuery, limit) {
  var query = fold(rawQuery)
  if (!index || !query) return []
  var max = limit || 30
  var language = readerLanguage(rawQuery)
  // A Latin fragment under three letters is inside half the names in the
  // catalog; one Han character is a word.
  var ascii = isAscii(query)
  var substrings = ascii ? query.length >= 3 : true

  var hits = []
  var candidates = index.candidates
  for (var i = 0; i < candidates.length; i++) {
    var entry = candidates[i]
    if (entry.hay.indexOf(query) < 0) continue
    var short = ascii && query.length < entry.minLatin
    var best = -1
    var closeness = 0
    var parts = entry.hay.split(GROUP)
    for (var g = 0; g < 3; g++) {
      var rule = MATCH_RULES[g]
      var keys = parts[g] ? parts[g].split(KEY) : []
      for (var j = 0; j < keys.length; j++) {
        var key = keys[j]
        var found = -1
        if (key === query) found = rule[0]
        else if (short) continue
        else if (key.indexOf(query) === 0) found = rule[1]
        else if (rule[2] >= 0 && substrings && !entry.noSubstring && key.indexOf(query) > 0) found = rule[2]
        if (found < 0) continue
        var keyCloseness = query.length / Math.max(key.length, 1)
        if (best < 0 || found < best || (found === best && keyCloseness > closeness)) {
          best = found
          closeness = keyCloseness
        }
      }
    }
    if (best < 0) continue
    hits.push({ entry: entry, match: best, order: i,
                score: 25 * entry.popularity + 6 * Math.min(closeness, 1) })
  }

  hits.sort(function (a, b) {
    return (tier(a.match) - tier(b.match)) || (b.score - a.score)
      || (a.match - b.match) || (a.order - b.order)
  })
  var out = []
  for (var h = 0; h < hits.length && out.length < max; h++) out.push(result(hits[h].entry, language))
  return out
}

// A code typed outright that names its venue — `600519.SH`, `7203.T`,
// `USDCNY=X`, `EUR/USD`, `ETH/BTC` — resolves locally whether or not the
// catalog lists it, as long as a source can price it. A bare US ticker is
// left to the index, because `nvidia` parses as a ticker too.
function directMatch(rawQuery) {
  var text = String(rawQuery || "").replace(/^\s+|\s+$/g, "")
  if (!text) return null
  var symbol = null
  var forex = SymbolID.parseForexPair(text)
  // `EUR/USD` is a currency pair; `BTC/USDT` is not, so it stays crypto.
  if (forex && /[\/=\-_\s]/.test(text)) symbol = SymbolID.create("fx", text)
  if (!symbol) symbol = SymbolID.parse(text) || Yahoo.symbolFromWire(text)
  if (!symbol) return null
  var namesItsVenue = /[.\/=]/.test(text)
  if (!namesItsVenue && symbol.kind === SymbolID.KIND_SECURITY && symbol.market === "us") return null
  if (!Sources.supports(symbol)) return null
  return {
    key: SymbolID.toString(symbol),
    symbol: symbol,
    displayCode: SymbolID.displayCode(symbol),
    market: symbol.market,
    name: null,
    exchangeName: null,
    type: "direct"
  }
}

// The typed code first, then the index; the same instrument appears once,
// carrying the index's name.
function lookup(index, rawQuery, limit) {
  var max = limit || 30
  var hits = search(index, rawQuery, max)
  var direct = directMatch(rawQuery)
  if (!direct) return hits
  var out = [direct]
  for (var i = 0; i < hits.length; i++) {
    if (hits[i].key === direct.key) {
      direct.name = hits[i].name
      direct.exchangeName = hits[i].exchangeName
      direct.type = hits[i].type
      continue
    }
    if (out.length < max) out.push(hits[i])
  }
  return out
}

function isStale(loadedMs, nowMs) {
  return !loadedMs || (Number(nowMs) - Number(loadedMs)) >= DAY_MS
}

if (typeof module !== "undefined") module.exports = {
  CATALOG_URL: CATALOG_URL,
  DAY_MS: DAY_MS,
  INDEX_NAMES: INDEX_NAMES,
  METAL_NAMES: METAL_NAMES,
  FOREX_PAIRS: FOREX_PAIRS,
  CURRENCY_NAMES: CURRENCY_NAMES,
  fold: fold,
  readerLanguage: readerLanguage,
  displayName: displayName,
  validCatalog: validCatalog,
  newIndex: newIndex,
  addBuiltins: addBuiltins,
  addSecurities: addSecurities,
  addCoins: addCoins,
  buildIndex: buildIndex,
  search: search,
  directMatch: directMatch,
  lookup: lookup,
  isStale: isStale
}
