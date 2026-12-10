import QtQuick
import "YahooAdapter.js" as Yahoo
import "Catalog.js" as Catalog

// Symbol lookup for the search page.
//
// Search runs on-device over Pulse's symbol catalog (Catalog.js), which names
// every listing in English, Chinese, Japanese and Korean. The catalog is
// downloaded the first time search is used, folded into an index over several
// frames, and dropped again after half an hour without a search — the shell
// runs for days, and fifty thousand listings are not worth holding for a page
// that is open a few seconds at a time. Until the index is ready, and if the
// download fails, Yahoo's search index answers as before.
//
// Typing is throttled rather than sent per keystroke: Yahoo rate-limits per IP
// and the same budget pays for the quotes on screen. A request already in
// flight is superseded rather than cancelled, and a late response for an older
// query is dropped — otherwise a fast typist sees results for a prefix they
// have already finished typing.
QtObject {
  id: root

  property string query: ""
  property var results: []
  property bool searching: false
  property string message: ""

  property string catalogUrl: Catalog.CATALOG_URL
  property string _pendingQuery: ""
  property string _servedQuery: ""

  // The catalog index, and the download/build that fills it.
  property var _index: null
  property var _building: null
  property bool catalogLoading: false
  property double _catalogFailedMs: 0
  readonly property bool catalogReady: !!root._index && root._index.complete

  // Starts the catalog download if there is no fresh index. Cheap to call on
  // every keystroke; it does nothing while one is loading or ready.
  function prepare() {
    idleRelease.restart()
    if (root.catalogLoading) return
    if (root.catalogReady && !Catalog.isStale(root._index.loadedMs, Date.now())) return
    // A failed download is not retried on every keystroke.
    if (root._catalogFailedMs && Date.now() - root._catalogFailedMs < 5 * 60 * 1000) return
    root.catalogLoading = true
    var xhr = new XMLHttpRequest()
    xhr.open("GET", root.catalogUrl)
    xhr.timeout = 60000
    xhr.setRequestHeader("Accept", "application/json")
    xhr.onreadystatechange = function () {
      if (xhr.readyState !== XMLHttpRequest.DONE) return
      var doc = null
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          doc = JSON.parse(xhr.responseText)
        } catch (e) {
          doc = null
        }
      }
      if (!Catalog.validCatalog(doc)) {
        root.catalogLoading = false
        root._catalogFailedMs = Date.now()
        return
      }
      var index = Catalog.newIndex(doc.generatedAt)
      Catalog.addBuiltins(index)
      root._building = { index: index, document: doc, position: 0 }
      buildStep.start()
    }
    xhr.send()
  }

  // Folding fifty thousand listings takes the shell's interpreter several
  // seconds, so it runs in slices of about ten milliseconds, one per frame,
  // and the bar keeps drawing while the index fills.
  property Timer buildStep: Timer {
    id: buildStep
    interval: 16
    repeat: true
    onTriggered: {
      var job = root._building
      if (!job) { stop(); return }
      var securities = job.document.securities
      job.position = Catalog.addSecurities(job.index, securities, job.position, securities.length, Date.now() + 10)
      if (job.position < securities.length) return
      stop()
      Catalog.addCoins(job.index, job.document.crypto)
      job.index.complete = true
      job.index.loadedMs = Date.now()
      job.index.seen = null
      root._building = null
      root._index = job.index
      root.catalogLoading = false
      root._catalogFailedMs = 0
      // Whatever is in the field now gets the catalog's answer.
      root._servedQuery = ""
      if (String(root.query || "").replace(/^\s+|\s+$/g, "")) root._run(root.query)
    }
  }

  property Timer idleRelease: Timer {
    id: idleRelease
    interval: 30 * 60 * 1000
    repeat: false
    onTriggered: {
      if (root.catalogLoading) return
      root._index = null
    }
  }

  function clear() {
    root.query = ""
    root.results = []
    root.searching = false
    root.message = ""
    debounce.stop()
  }

  function _run(text) {
    root.prepare()
    if (root.catalogReady) {
      var query = String(text || "").replace(/^\s+|\s+$/g, "")
      root._pendingQuery = query
      root._servedQuery = query
      root.searching = false
      root.results = query ? Catalog.lookup(root._index, query, 30) : []
      root.message = (query && root.results.length === 0) ? "Nothing found for “" + query + "”." : ""
      return
    }

    var spec = Yahoo.searchRequest(text)
    if (!spec) {
      root.results = []
      root.searching = false
      root.message = ""
      return
    }

    root.searching = true
    root._pendingQuery = spec.query

    var xhr = new XMLHttpRequest()
    xhr.open("GET", spec.url)
    xhr.timeout = 8000
    xhr.setRequestHeader("User-Agent", "Mozilla/5.0 (X11; Linux x86_64) Pulse/0.1 (+https://www.pulseticker.app)")
    xhr.setRequestHeader("Accept", "application/json")
    xhr.onreadystatechange = function () {
      if (xhr.readyState !== XMLHttpRequest.DONE) return
      // A response for a query the user has moved past is not an answer.
      if (spec.query !== root._pendingQuery) return
      root.searching = false
      root._servedQuery = spec.query

      if (xhr.status === 400) {
        // Yahoo answers 400 to queries its index cannot parse, which includes
        // Chinese, Japanese and Korean text. That is an empty result, not a
        // fault: those markets are reached by code until a native-language
        // index is wired.
        // Yahoo's index cannot parse this, but a code the user typed still
        // resolves locally — which is exactly the fallback the message names.
        root.results = Yahoo.parseSearch(null, spec.query)
        root.message = root.results.length > 0
          ? ""
          : (root.catalogLoading
              ? "Loading the symbol list for names in other languages…"
              : "Yahoo indexes English names and tickers. Try a code, like 600519.SH.")
        return
      }
      if (xhr.status === 429) {
        root.results = Yahoo.parseSearch(null, spec.query)
        root.message = "Rate limited. Try again in a moment."
        return
      }
      if (xhr.status < 200 || xhr.status >= 300) {
        root.results = Yahoo.parseSearch(null, spec.query)
        root.message = xhr.status === 0 ? "Offline." : ("Search failed (HTTP " + xhr.status + ").")
        return
      }

      var parsed = []
      try {
        parsed = Yahoo.parseSearch(JSON.parse(xhr.responseText), spec.query)
      } catch (e) {
        parsed = Yahoo.parseSearch(null, spec.query)
      }
      root.results = parsed
      root.message = parsed.length === 0 ? "Nothing found for “" + spec.query + "”." : ""
    }
    xhr.send()
  }

  onQueryChanged: {
    var text = String(root.query || "").replace(/^\s+|\s+$/g, "")
    if (!text) {
      root.results = []
      root.searching = false
      root.message = ""
      debounce.stop()
      return
    }
    if (text === root._servedQuery) return
    root.prepare()
    // The local index answers in milliseconds; Yahoo's is rate-limited.
    debounce.interval = root.catalogReady ? 120 : 350
    debounce.restart()
  }

  property Timer debounce: Timer {
    id: debounce
    interval: 350
    repeat: false
    onTriggered: root._run(root.query)
  }
}
