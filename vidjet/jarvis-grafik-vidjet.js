// Jarvis Grafik — iPhone vidjeti (Scriptable ilovasi uchun)
// O'rnatish: Scriptable → «+» → shu matnni joylang → nomi «Jarvis Grafik».
// Ekranga: uy ekranini bosib turing → «+» → Scriptable → vidjet → uni bosib turing → «Edit Widget» → Script: Jarvis Grafik.
// Parameter (ixtiyoriy): XAUUSD,XAGUSD,BTCUSD   yoki   ETHUSDT   yoki   SOLUSDT:futures
// Narx: Binance (24 soatlik o'zgarish). Vidjetni qachon yangilashni iOS o'zi belgilaydi (odatda bir necha daqiqada).

const APP_URL = '__APP_URL__'
const DEFAULT_LIST = 'XAUUSD,XAGUSD,BTCUSD'
const KNOWN = {
  XAUUSD: { name: 'Oltin', market: 'futures', api: 'XAUUSDT', dp: 2, metal: true },
  XAGUSD: { name: 'Kumush', market: 'futures', api: 'XAGUSDT', dp: 3, metal: true },
  BTCUSD: { name: 'BTC', market: 'spot', api: 'BTCUSDT', dp: 2, metal: false }
}
const HOSTS = {
  spot: ['https://api.binance.com/api/v3/ticker/24hr?symbol=', 'https://data-api.binance.vision/api/v3/ticker/24hr?symbol='],
  futures: ['https://fapi.binance.com/fapi/v1/ticker/24hr?symbol=']
}
const CACHE_FILE = 'jarvis-grafik-vidjet.json'
const COLORS = { bg: '#0e1117', text: '#e6edf3', muted: '#8b949e', up: '#26a69a', down: '#ef5350' }

// ---------- yordamchilar ----------
function parseList(param) {
  const raw = (param && String(param).trim()) || DEFAULT_LIST
  const out = []
  for (const part of raw.split(/[,;\s]+/)) {
    if (!part) continue
    const [sym, mk] = part.toUpperCase().split(':')
    if (KNOWN[sym]) out.push({ id: sym, ...KNOWN[sym] })
    else if (/^[A-Z0-9]{5,20}$/.test(sym)) out.push({ id: sym, name: sym.replace(/USDT$/, ''), market: mk === 'FUTURES' ? 'futures' : 'spot', api: sym, dp: null, metal: false })
    if (out.length >= 6) break
  }
  return out.length ? out : parseList(DEFAULT_LIST)
}

// AQSh yozgi vaqti: mart 2-yakshanba 07:00 UTC — noyabr 1-yakshanba 06:00 UTC
function nthSunday(y, m, n) {
  const dow = new Date(Date.UTC(y, m, 1)).getUTCDay()
  return 1 + ((7 - dow) % 7) + (n - 1) * 7
}
function nyOffsetMin(t) {
  const y = new Date(t).getUTCFullYear()
  const s = Date.UTC(y, 2, nthSunday(y, 2, 2), 7)
  const e = Date.UTC(y, 10, nthSunday(y, 10, 1), 6)
  return t >= s && t < e ? -240 : -300
}
// MT5 dagi oltin/kumush savdo vaqti: yakshanba 18:00 NY — juma 17:00 NY, har kuni 17:00–18:00 tanaffus
function metalOpen(t) {
  const d = new Date(t + nyOffsetMin(t) * 60000)
  const dow = d.getUTCDay()
  const mins = d.getUTCHours() * 60 + d.getUTCMinutes()
  if (dow === 6) return false
  if (dow === 0) return mins >= 18 * 60
  if (dow === 5) return mins < 17 * 60
  return !(mins >= 17 * 60 && mins < 18 * 60)
}

function decimalsOf(str) {
  const s = String(str)
  if (!s.includes('.')) return 0
  return s.split('.')[1].replace(/0+$/, '').length
}

function fmtPrice(v, dp) {
  const n = Number(v)
  if (!isFinite(n)) return '—'
  const d = dp !== null && dp !== undefined ? dp : n >= 1000 ? 2 : n >= 1 ? Math.min(4, Math.max(2, decimalsOf(v))) : 6
  const fixed = n.toFixed(d)
  const [int, frac] = fixed.split('.')
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  return frac ? grouped + '.' + frac : grouped
}

function fmtPct(p) {
  const n = Number(p)
  if (!isFinite(n)) return ''
  return (n >= 0 ? '+' : '') + n.toFixed(2) + '%'
}

function hhmm(t) {
  const d = new Date(t)
  const p = (x) => (x < 10 ? '0' + x : String(x))
  return p(d.getHours()) + ':' + p(d.getMinutes())
}

async function fetchTicker(item) {
  let lastErr = null
  for (const host of HOSTS[item.market]) {
    try {
      const req = new Request(host + encodeURIComponent(item.api))
      req.timeoutInterval = 10
      const j = await req.loadJSON()
      if (j && j.lastPrice !== undefined) return { price: j.lastPrice, pct: j.priceChangePercent }
      lastErr = new Error((j && j.msg) || 'javob noto\'g\'ri')
    } catch (e) {
      lastErr = e
    }
  }
  throw lastErr || new Error('ulanib bo\'lmadi')
}

function loadCache(fm) {
  try {
    const path = fm.joinPath(fm.documentsDirectory(), CACHE_FILE)
    if (fm.fileExists(path)) return JSON.parse(fm.readString(path)) || {}
  } catch (e) {
    /* kesh bo'lmasa — bo'sh */
  }
  return {}
}

function saveCache(fm, cache) {
  try {
    fm.writeString(fm.joinPath(fm.documentsDirectory(), CACHE_FILE), JSON.stringify(cache))
  } catch (e) {
    /* jim */
  }
}

async function collect(items, now) {
  const fm = FileManager.local()
  const cache = loadCache(fm)
  const results = await Promise.all(items.map(async (it) => {
    try {
      const t = await fetchTicker(it)
      cache[it.id] = { price: t.price, pct: t.pct, at: now }
      return { ...it, price: t.price, pct: t.pct, at: now, stale: false }
    } catch (e) {
      const c = cache[it.id]
      if (c) return { ...it, price: c.price, pct: c.pct, at: c.at, stale: true }
      return { ...it, price: null, pct: null, at: null, stale: true, error: String((e && e.message) || e) }
    }
  }))
  saveCache(fm, cache)
  return results
}

// ---------- ko'rinish ----------
function addRow(stack, r, now, opts) {
  const row = stack.addStack()
  row.layoutHorizontally()
  row.centerAlignContent()
  const name = row.addText(r.name)
  name.font = Font.semiboldSystemFont(opts.nameSize)
  name.textColor = new Color(COLORS.muted)
  name.lineLimit = 1
  row.addSpacer()
  const right = row.addStack()
  right.layoutVertically()
  const price = right.addText(r.price === null ? '—' : fmtPrice(r.price, r.dp))
  price.font = Font.boldMonospacedSystemFont(opts.priceSize)
  price.textColor = new Color(COLORS.text)
  price.rightAlignText()
  price.lineLimit = 1
  price.minimumScaleFactor = 0.6
  const closed = r.metal && !metalOpen(now)
  const sub = closed ? 'yopiq' : fmtPct(r.pct)
  if (sub) {
    const ch = right.addText(sub)
    ch.font = Font.mediumSystemFont(opts.pctSize)
    ch.textColor = new Color(closed ? COLORS.muted : Number(r.pct) >= 0 ? COLORS.up : COLORS.down)
    ch.rightAlignText()
  }
}

function buildWidget(results, family, now) {
  const w = new ListWidget()
  if (APP_URL && APP_URL.indexOf('__') !== 0) w.url = APP_URL
  w.refreshAfterDate = new Date(now + 5 * 60 * 1000)

  if (family === 'accessoryInline') {
    const r = results[0]
    w.addText(`${r.name} ${r.price === null ? '—' : fmtPrice(r.price, r.dp)} ${fmtPct(r.pct)}`)
    return w
  }
  if (family === 'accessoryCircular') {
    const r = results[0]
    w.addAccessoryWidgetBackground = true
    const a = w.addText(r.name)
    a.font = Font.systemFont(10)
    a.centerAlignText()
    const b = w.addText(r.price === null ? '—' : fmtPrice(r.price, 0).replace(/ /g, ''))
    b.font = Font.boldSystemFont(12)
    b.minimumScaleFactor = 0.5
    b.centerAlignText()
    return w
  }
  if (family === 'accessoryRectangular') {
    for (const r of results.slice(0, 3)) {
      const t = w.addText(`${r.name}  ${r.price === null ? '—' : fmtPrice(r.price, r.dp)}  ${r.metal && !metalOpen(now) ? 'yopiq' : fmtPct(r.pct)}`)
      t.font = Font.mediumSystemFont(12)
      t.lineLimit = 1
      t.minimumScaleFactor = 0.6
    }
    return w
  }

  w.backgroundColor = new Color(COLORS.bg)
  w.setPadding(12, 14, 10, 14)
  const big = family === 'large'
  const max = family === 'small' ? 3 : big ? 6 : 3
  const opts = family === 'small' ? { nameSize: 11, priceSize: 14, pctSize: 10 } : { nameSize: 13, priceSize: 17, pctSize: 11 }
  const list = results.slice(0, max)
  for (let i = 0; i < list.length; i++) {
    addRow(w, list[i], now, opts)
    if (i < list.length - 1) w.addSpacer(family === 'small' ? 4 : 6)
  }
  w.addSpacer()
  const anyStale = results.some((r) => r.stale)
  const lastAt = Math.max(...results.map((r) => r.at || 0))
  const foot = w.addText(anyStale ? (lastAt ? `ulanish yo'q · ${hhmm(lastAt)}` : 'ulanish yo\'q') : `Binance · ${hhmm(now)}`)
  foot.font = Font.systemFont(9)
  foot.textColor = new Color(anyStale ? COLORS.down : COLORS.muted)
  return w
}

async function main() {
  const now = Date.now()
  const items = parseList(typeof args !== 'undefined' ? args.widgetParameter : null)
  const results = await collect(items, now)
  const family = (typeof config !== 'undefined' && config.widgetFamily) || 'medium'
  const w = buildWidget(results, family, now)
  if (typeof config !== 'undefined' && config.runsInWidget) Script.setWidget(w)
  else await w.presentMedium()
  Script.complete()
}

await main()
