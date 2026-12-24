// Discovery probe for a Teamworks (and Sportlogiq, which Teamworks is reported to own) tracking-coordinates API, run from a GitHub Actions runner.
// UNAUTHENTICATED ONLY: it reads public pages and common public spec paths and reports what answered. It sends no credential and guesses no auth scheme.
// It prints raw facts (status, final URL, title, links, keyword counts) rather than asserting a result; the verdict is read from the output.
// Coverage is printed in the output itself: hosts tried, hosts that answered, pages fetched, spec paths tried.
const UA = 'Mozilla/5.0 (compatible; field-probe/1.0)'
const HOSTS = process.env.PROBE_HOSTS ? process.env.PROBE_HOSTS.split(',').map(x => x.trim()).filter(Boolean) : ['www.teamworks.com', 'teamworks.com', 'developer.teamworks.com', 'developers.teamworks.com', 'docs.teamworks.com', 'api.teamworks.com',
  'www.sportlogiq.com', 'sportlogiq.com', 'docs.sportlogiq.com', 'api.sportlogiq.com']
const SPEC_PATHS = ['/openapi.json', '/swagger.json', '/api-docs', '/docs', '/developers']
const LINK_RE = /api|developer|docs?\b|swagger|openapi|integrat|partner|tracking|data[- ]?feed/i
const KEY_RE = /coordinat|tracking|\bx\s?[,&/]\s?y\b|positional|optical|gps|player position/gi
const ORIGIN = h => process.env.PROBE_ORIGIN || `https://${h}`   // PROBE_ORIGIN is only for the local self-test against a throwaway server
const get = async url => {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 15000)
  try {
    const r = await fetch(url, { redirect: 'follow', signal: c.signal, headers: { 'user-agent': UA, accept: 'text/html,application/json;q=0.9,*/*;q=0.5' } })
    const body = await r.text()
    return { ok: true, status: r.status, url: r.url, type: r.headers.get('content-type'), server: r.headers.get('server'), auth: r.headers.get('www-authenticate'), body }
  } catch (e) { return { ok: false, error: String(e.cause?.code || e.cause?.message || e.message).slice(0, 120) } } finally { clearTimeout(t) }
}
// BINARY FETCH MODE: PROBE_FETCH_BINARY=url downloads the URL's raw bytes to ./fetched-binary.bin (e.g. a PDF this script cannot read as text) and prints status/type/bytes only. Unauthenticated GET, no credential.
if (process.env.PROBE_FETCH_BINARY) {
  const fs = await import('node:fs')
  const u = process.env.PROBE_FETCH_BINARY
  const c = new AbortController(), t = setTimeout(() => c.abort(), 30000)
  try {
    const r = await fetch(u, { redirect: 'follow', signal: c.signal, headers: { 'user-agent': UA, accept: '*/*' } })
    const buf = Buffer.from(await r.arrayBuffer())
    fs.writeFileSync('fetched-binary.bin', buf)
    console.log('=== teamworks-probe result ===')
    console.log(JSON.stringify({ ranAt: new Date().toISOString(), coverage: 'binary fetch, 1 URL', url: u, finalUrl: r.url, status: r.status, type: r.headers.get('content-type'), bytes: buf.length }, null, 1))
    console.log('=== end ===')
  } catch (e) {
    console.log('=== teamworks-probe result ===')
    console.log(JSON.stringify({ ranAt: new Date().toISOString(), coverage: 'binary fetch, 1 URL', url: u, error: String(e.cause?.code || e.message).slice(0, 120) }, null, 1))
    console.log('=== end ===')
  } finally { clearTimeout(t) }
  process.exit(0)
}
const title = b => (b.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]?.replace(/\s+/g, ' ').trim().slice(0, 120) || null
const text = b => b.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const links = (b, base) => { const out = new Set(); for (const m of b.matchAll(/<a\s[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) { if (!URL.canParse(m[1], base)) continue; const u = new URL(m[1], base).toString(); if (LINK_RE.test(u) || LINK_RE.test(text(m[2]).slice(0, 60))) out.add(u) } return [...out] }
const kw = b => { const m = text(b).match(KEY_RE) || []; const c = {}; for (const w of m) c[w.toLowerCase()] = (c[w.toLowerCase()] || 0) + 1; return c }
// CRAWL MODE: PROBE_CRAWL=https://site reads robots.txt and the sitemap(s), picks URLs that look like API, developer, integration or tracking pages, fetches up to 25 and reports title, status and keyword counts. Same site, unauthenticated GETs only.
if (process.env.PROBE_CRAWL) {
  const base = new URL(process.env.PROBE_CRAWL), found = new Set(), notes = []
  const robots = await get(new URL('/robots.txt', base).toString()); const maps = new Set()
  if (robots.ok && robots.status < 400) for (const m of robots.body.matchAll(/^sitemap:\s*(\S+)/gim)) maps.add(m[1]); notes.push({ robots: robots.ok ? robots.status : robots.error, sitemapsListed: maps.size })
  if (!maps.size) maps.add(new URL('/sitemap.xml', base).toString())
  const queue = [...maps]; let read = 0
  while (queue.length && read < 12) { const u = queue.shift(); const r = await get(u); read++; notes.push({ sitemap: u, status: r.ok ? r.status : r.error, bytes: r.ok ? r.body.length : 0 }); if (!r.ok || r.status >= 400) continue
    for (const m of r.body.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)) { const loc = m[1]; if (/\.xml(\.gz)?$/i.test(loc) || /sitemap/i.test(loc) && /\.xml/i.test(loc)) { if (queue.length + read < 40) queue.push(loc) } else found.add(loc) } }
  const all = [...found], pick = all.filter(u => /api|developer|integrat|docs?\b|coordinat|tracking|positional|catapult|sportlogiq|intelligence|data[-/]|partner/i.test(u))
  const pages = []
  for (const u of pick.slice(0, 25)) { const r = await get(u); pages.push(r.ok ? { url: u, status: r.status, finalUrl: r.url === u ? undefined : r.url, title: title(r.body), keywords: kw(r.body) } : { url: u, error: r.error }) }
  console.log('=== teamworks-probe result ===')
  console.log(JSON.stringify({ ranAt: new Date().toISOString(), coverage: `crawl ${base.origin}: sitemap files read ${read}, URLs in sitemaps ${all.length}, URLs matching api/developer/integration/tracking terms ${pick.length}, fetched ${pages.length}`, notes, allUrlSample: all.slice(0, 15), matched: pick, pages }, null, 1))
  console.log('=== end ===')
  process.exit(0)
}
// PEEK MODE: PROBE_URLS=a,b prints status, selected headers, the first 3000 characters of each body and every link found. Unauthenticated GETs of public URLs only.
if (process.env.PROBE_URLS) {
  const out = []
  for (const u of process.env.PROBE_URLS.split(',').map(x => x.trim()).filter(Boolean)) { const r = await get(u); out.push(r.ok ? { url: u, openapi: (() => { try { const d = JSON.parse(r.body); if (!d.paths) return null; const props = []; const walk = (o, path, depth) => { if (!o || typeof o !== 'object' || depth > 7) return; for (const [k, v] of Object.entries(o)) { if (k === 'properties' && v && typeof v === 'object') for (const pk of Object.keys(v)) props.push(`${path}.${pk}`); walk(v, `${path}/${k}`.slice(-60), depth + 1) } }; walk(d.components || d.definitions || {}, '', 0); return { title: d.info?.title, version: d.info?.version, servers: d.servers || d.host, security: Object.keys(d.components?.securitySchemes || d.securityDefinitions || {}), paths: Object.entries(d.paths).flatMap(([p, o]) => Object.entries(o).filter(([m]) => /^(get|post|put|delete|patch)$/.test(m)).map(([m, op]) => `${m.toUpperCase()} ${p} :: ${(op.summary || op.description || '(no summary)').replace(/\s+/g, ' ').slice(0, 90)}`)), schemas: Object.keys(d.components?.schemas || d.definitions || {}), coordinateLikeProperties: props.filter(x => /coord|\bx$|\by$|\bz$|pos|loc|track|frame|skater|player/i.test(x)).slice(0, 80), propertyCount: props.length, coordinateNamed: (() => { const found = new Set(); const all = (o, name, depth) => { if (!o || typeof o !== 'object' || depth > 60) return; if (o.properties && typeof o.properties === 'object') for (const pk of Object.keys(o.properties)) if (/coord|^[xyz]$|_[xyz]$|latitude|longitude|^lat$|^lon$|^lng$|track/i.test(pk)) found.add(`${name}.${pk}`); for (const [k, v] of Object.entries(o)) all(v, /^(properties|items|schema|content|schemas|components|definitions|responses|allOf|oneOf|anyOf|\d+)$/.test(k) || k.includes('json') ? name : k, depth + 1) }; all(d, 'spec', 0); return [...found] })(), rawMentions: Object.fromEntries(['coord', 'tracking', 'latitude'].map(t => [t, r.body.toLowerCase().split(t).length - 1])) } } catch { return null } })(), status: r.status, finalUrl: r.url, type: r.type, server: r.server, wwwAuthenticate: r.auth || null, bytes: r.body.length, title: title(r.body), keywords: kw(r.body), links: [...new Set([...r.body.matchAll(/href=["']([^"'#]+)["']/gi)].map(m => { try { return new URL(m[1], r.url).toString() } catch { return null } }).filter(Boolean))].slice(0, 40), head: r.body.slice(0, 3000), tail: r.body.length > 3000 ? r.body.slice(-1500) : null, grep: process.env.PROBE_GREP ? [...r.body.matchAll(new RegExp(process.env.PROBE_GREP, 'gi'))].slice(0, 40).map(m => r.body.slice(Math.max(0, m.index - 90), m.index + 130).replace(/\s+/g, ' ')) : null } : { url: u, answered: false, error: r.error }) }
  for (const o of out) if (o.openapi) console.log('SPEC-SUMMARY ' + JSON.stringify({ spec: o.url.split('/').pop(), status: o.status, paths: o.openapi.paths.length, mentions: o.openapi.rawMentions, fields: o.openapi.coordinateNamed }))
  // PROBE_TEXT=regex: print the visible text of each page from the first match on, in short lines, plus every .xml reference in the raw body.
  if (process.env.PROBE_TEXT) for (const u of process.env.PROBE_URLS.split(',').map(x => x.trim()).filter(Boolean)) {
    const r = await get(u); if (!r.ok) { console.log(`TEXT-ERROR ${u} ${r.error}`); continue }
    const refs = [...new Set([...r.body.matchAll(/[^"'\s<>()=]*\.xml\b[^"'\s<>()]*/gi)].map(m => m[0]))]
    const vis = r.body.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<\/(tr|h\d|p|caption|table)>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/[^\S\n]+/g, ' ').replace(/\n\s*\n+/g, '\n')
    const at = vis.search(new RegExp(process.env.PROBE_TEXT, 'i'))
    console.log(`TEXT-META ${u} status=${r.status} visibleChars=${vis.length} firstMatchAt=${at} xmlRefs=${refs.length} ${JSON.stringify(refs.slice(0, 10))}`)
    if (at >= 0) for (const line of vis.slice(at, at + Number(process.env.PROBE_TEXT_CHARS || 6000)).split('\n')) for (let i = 0; i < line.length; i += 180) console.log('TEXT ' + line.slice(i, i + 180))
  }
  console.log('=== teamworks-probe result ===')
  console.log(JSON.stringify({ ranAt: new Date().toISOString(), coverage: `peek mode, ${out.length} URLs`, peek: out }, null, 1))
  console.log('=== end ===')
  process.exit(0)
}
const rows = [], pages = [], specs = []
const LIST = process.env.PROBE_ORIGIN ? ['local'] : HOSTS
for (const h of LIST) {
  const r = await get(`${ORIGIN(h)}/`)
  if (!r.ok) { rows.push({ host: h, answered: false, error: r.error }); continue }
  rows.push({ host: h, answered: true, status: r.status, finalUrl: r.url, type: r.type?.split(';')[0], server: r.server, wwwAuthenticate: r.auth || null, title: title(r.body), bytes: r.body.length, keywords: kw(r.body), discoveredLinks: links(r.body, r.url).slice(0, 15) })
  if (r.status < 400) for (const p of SPEC_PATHS) { const s = await get(`${ORIGIN(h)}${p}`); specs.push({ host: h, path: p, answered: s.ok, status: s.ok ? s.status : null, finalUrl: s.ok ? s.url : null, type: s.ok ? s.type.split(';')[0] : null, error: s.ok ? null : s.error }) }
}
const seen = new Set(rows.filter(r => r.answered).map(r => r.finalUrl))
const follow = [...new Set(rows.filter(r => r.answered && r.status < 400).flatMap(r => r.discoveredLinks).filter(u => /developer|docs?\.|\/docs|\/api|swagger|openapi|partner/i.test(u) && !seen.has(u)))].slice(0, 12)
for (const u of follow) { const r = await get(u); pages.push(r.ok ? { url: u, status: r.status, finalUrl: r.url, type: r.type?.split(';')[0], title: title(r.body), bytes: r.body.length, keywords: kw(r.body) } : { url: u, answered: false, error: r.error }) }
const answered = rows.filter(r => r.answered).length
console.log('=== teamworks-probe result ===')
console.log(JSON.stringify({ ranAt: new Date().toISOString(), coverage: `hosts tried ${LIST.length}, hosts that answered ${answered}, spec paths tried ${specs.length}, linked pages fetched ${pages.length}`, hosts: rows, specPaths: specs.filter(s => s.answered), specPathsUnanswered: specs.filter(s => !s.answered).length, linkedPages: pages }, null, 1))
console.log('=== end ===')
