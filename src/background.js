// SalaryLens India: background service worker.
// All AI calls happen here. Content scripts and the popup send messages.

import { getSettings, hasKey, publicFlags, SETTING_KEYS } from "./settings.js";
import { askJson, validateProfileReply, validateJobReply, SLError } from "./ai.js";
import { profileSystemPrompt, profileUserPrompt, jobSystemPrompt, jobUserPrompt, PROFILE_SCHEMA, JOB_SCHEMA } from "./prompts.js";
import { monthlyInHand } from "./tax.js";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const CACHE_PREFIX = "cache:";
const MAX_CACHE_ITEMS = 400;
const inflight = new Map();

// ---------- cache ----------

async function cacheGet(key) {
  const k = CACHE_PREFIX + key;
  const rec = (await chrome.storage.local.get(k))[k];
  if (!rec || Date.now() - rec.ts > WEEK_MS) return null;
  return rec;
}

async function cacheSet(key, value) {
  await chrome.storage.local.set({ [CACHE_PREFIX + key]: { ...value, ts: Date.now() } });
}

// Several batches of one profile finish at about the same time and merge into
// the same cache record, so writes to one key run one after another.
const locks = new Map();
function withLock(key, fn) {
  const prev = locks.get(key) || Promise.resolve();
  const run = prev.then(fn, fn);
  const tail = run.catch(() => {});
  locks.set(key, tail);
  tail.then(() => { if (locks.get(key) === tail) locks.delete(key); });
  return run;
}

// Chrome stops an idle service worker after about 30 seconds, which would cut
// off a slow AI answer. While a request is running, a cheap extension API call
// every 20 seconds keeps the worker alive, so nothing depends on the popup.
let busy = 0;
let keepAliveTimer = null;
async function keepAlive(fn) {
  if (busy++ === 0) keepAliveTimer = setInterval(() => chrome.runtime.getPlatformInfo(() => {}), 20000);
  try { return await fn(); }
  finally { if (--busy === 0) { clearInterval(keepAliveTimer); keepAliveTimer = null; } }
}

async function cachePrune() {
  const all = await chrome.storage.local.get(null);
  const items = Object.entries(all).filter(([k]) => k.startsWith(CACHE_PREFIX));
  const now = Date.now();
  const expired = items.filter(([, v]) => !v?.ts || now - v.ts > WEEK_MS).map(([k]) => k);
  const live = items.filter(([k]) => !expired.includes(k)).sort((a, b) => b[1].ts - a[1].ts);
  const overflow = live.slice(MAX_CACHE_ITEMS).map(([k]) => k);
  const remove = [...expired, ...overflow];
  if (remove.length) await chrome.storage.local.remove(remove);
}

async function cacheClear() {
  const all = await chrome.storage.local.get(null);
  const keys = Object.keys(all).filter(k => k.startsWith(CACHE_PREFIX));
  if (keys.length) await chrome.storage.local.remove(keys);
  return keys.length;
}

// ---------- helpers ----------

/** Run one request per key at a time; later callers share the same promise. */
function once(key, fn) {
  if (inflight.has(key)) return inflight.get(key);
  const p = fn().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

const norm = s => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function similar(a, b) {
  const x = norm(a), y = norm(b);
  if (!x || !y) return false;
  return x === y || x.includes(y) || y.includes(x);
}

function withInHand(est) {
  if (!est) return est;
  if (est.ctc) est.inHand = monthlyInHand(est.ctc.mid);
  else if (est.stipend) est.inHand = Math.round(est.stipend.mid);
  else est.inHand = null;
  return est;
}

/**
 * Match AI results back to the entries we sent: by index first (checked against
 * the title and company), then by title + company for anything left over.
 */
function matchResults(entries, results) {
  const byIndex = new Map();
  const leftovers = [];
  for (const r of results) {
    const e = r.index != null ? entries[r.index] : null;
    const ok = e && !byIndex.has(r.index) &&
      (!r.title || similar(r.title, e.title)) &&
      (!r.company || !e.company || similar(r.company, e.company));
    if (ok) byIndex.set(r.index, r);
    else leftovers.push(r);
  }
  for (const r of leftovers) {
    const i = entries.findIndex((e, idx) => !byIndex.has(idx) &&
      similar(r.title, e.title) && (!e.company || !r.company || similar(r.company, e.company)));
    if (i !== -1) byIndex.set(i, r);
  }
  const out = {};
  entries.forEach((e, i) => {
    const r = byIndex.get(i);
    if (r) out[e.key] = withInHand({ ...r, index: i });
  });
  return out;
}

function errorPayload(e) {
  if (e instanceof SLError) return { code: e.code, message: e.message };
  console.warn("[SalaryLens]", e);
  return { code: "API", message: "Something went wrong. Try again." };
}

// ---------- estimators ----------

/** The kind LinkedIn itself states for a role, so the model cannot price an internship as a job. */
function kindHint(e) {
  const t = `${e.employmentType || ""} ${e.title || ""}`;
  if (/\bintern(ship)?\b/i.test(t)) return "internship";
  if (/\b(freelance|self[- ]employed)\b/i.test(e.employmentType || "")) return "freelance";
  if (/\bpart[- ]time\b/i.test(e.employmentType || "")) return "part_time";
  if (/\b(contract|contractual)\b/i.test(e.employmentType || "")) return "contract";
  return null;
}

async function estimateProfile({ profileKey, profile, entries, career, force }) {
  if (!profileKey || !Array.isArray(entries) || !entries.length) {
    throw new SLError("BAD_RESPONSE", "No roles found on this profile.");
  }
  entries = entries.slice(0, 40);
  const cacheKey = "profile3:" + profileKey; // "3": prompt with pay bands (older estimates are not reused)

  if (!force) {
    const rec = await cacheGet(cacheKey);
    if (rec && entries.every(e => rec.byKey?.[e.key])) {
      const byKey = {};
      entries.forEach(e => (byKey[e.key] = rec.byKey[e.key]));
      return { byKey, cached: true };
    }
  }

  const settings = await getSettings();
  if (!hasKey(settings)) throw new SLError("NO_KEY", "Add your API key in Settings.");

  const payload = {
    headline: profile?.headline || null,
    location: profile?.location || null,
    roles: entries.map((e, index) => ({
      index,
      title: e.title,
      company: e.company || null,
      employment_type: e.employmentType || null,
      dates: e.dates || null,
      start: e.start || null,
      end: e.end || null,
      duration: e.duration || null,
      location: e.location || null,
      approx_prior_experience_years: e.priorYears ?? null,
      kind_hint: kindHint(e),
      description: e.description || null
    }))
  };
  if (Array.isArray(career) && career.length > entries.length) {
    payload.full_career = career.slice(0, 40).map(c => [c.title, c.company, c.dates].filter(Boolean).join(" · ").slice(0, 200));
  }

  const opts = { schema: PROFILE_SCHEMA, maxTokens: Math.min(4096 + entries.length * 400, 16384) };
  const results = await askJson(
    settings,
    profileSystemPrompt(),
    profileUserPrompt(payload),
    raw => validateProfileReply(raw, entries.length),
    opts
  );
  if (opts.fellBack) results.forEach(r => (r.model = opts.usedModel));
  const byKey = matchResults(entries, results);
  // The profile states the employment type; trust it over the model.
  for (const e of entries) {
    const r = byKey[e.key];
    const hint = kindHint(e);
    if (!r || !hint || r.kind === hint) continue;
    if (hint === "freelance") {
      byKey[e.key] = { ...r, kind: "freelance", ctc: null, todayCtc: null, stipend: null, todayStipend: null, inHand: null };
    } else if (hint === "internship" && r.ctc && !r.stipend) {
      // Priced as a yearly CTC: turn it into a monthly stipend.
      const monthly = x => x && { low: Math.round(x.low * 1e5 / 12 / 500) * 500, mid: Math.round(x.mid * 1e5 / 12 / 500) * 500, high: Math.round(x.high * 1e5 / 12 / 500) * 500 };
      const stipend = monthly(r.ctc);
      byKey[e.key] = { ...r, kind: "internship", stipend, todayStipend: monthly(r.todayCtc), ctc: null, todayCtc: null, inHand: stipend.mid };
    }
  }

  await withLock(cacheKey, async () => {
    const prev = await cacheGet(cacheKey);
    await cacheSet(cacheKey, { byKey: { ...(prev?.byKey || {}), ...byKey } });
  });
  return { byKey, cached: false };
}

async function estimateJob({ cacheKey, payload, force }) {
  const key = cacheKey ? "job3:" + cacheKey : null;
  if (key && !force) {
    const rec = await cacheGet(key);
    if (rec?.result) return { result: rec.result, cached: true };
  }
  const settings = await getSettings();
  if (!hasKey(settings)) throw new SLError("NO_KEY", "Add your API key in Settings.");
  const opts = { schema: JOB_SCHEMA, maxTokens: 4096 };
  const result = withInHand(await askJson(settings, jobSystemPrompt(), jobUserPrompt(payload), validateJobReply, opts));
  if (opts.fellBack) result.model = opts.usedModel;
  if (key && result.foundJob) await cacheSet(key, { result });
  return { result, cached: false };
}

async function testConnection() {
  const settings = await getSettings();
  if (!hasKey(settings)) throw new SLError("NO_KEY", "Add your API key first.");
  const started = Date.now();
  const { result } = await estimateJob({
    payload: { manual: { role: "Software Engineer", company: "Infosys", city: "Bengaluru", years: "2" } }
  });
  return { ok: true, sample: result, seconds: Math.round((Date.now() - started) / 100) / 10 };
}

// ---------- messaging ----------

const handlers = {
  async SL_GET_FLAGS() {
    return publicFlags(await getSettings());
  },
  async SL_ESTIMATE_PROFILE(msg) {
    return once("p:" + msg.profileKey + ":" + (msg.force ? "f" : "") + msg.entries?.map(e => e.key).join("|"),
      () => estimateProfile(msg));
  },
  async SL_ESTIMATE_JOB(msg) {
    return once("j:" + (msg.cacheKey || JSON.stringify(msg.payload).slice(0, 400)) + (msg.force ? ":f" : ""),
      () => estimateJob(msg));
  },
  async SL_TEST() {
    return testConnection();
  },
  async SL_CLEAR_CACHE() {
    return { removed: await cacheClear() };
  },
  async SL_OPEN_OPTIONS() {
    await chrome.runtime.openOptionsPage();
    return {};
  }
};

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  const fn = handlers[msg?.type];
  if (!fn) return false;
  keepAlive(() => fn(msg))
    .then(data => sendResponse({ ok: true, data }))
    .catch(e => sendResponse({ ok: false, error: errorPayload(e) }));
  return true; // async response
});

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  // Keep existing keys on update; fill in any new defaults.
  const stored = await chrome.storage.local.get(SETTING_KEYS);
  const missing = {};
  if (stored.autoLinkedIn === undefined) missing.autoLinkedIn = true;
  if (stored.autoJobs === undefined) missing.autoJobs = true;
  // v3: the fast model is now the default (the old default timed out on the
  // free tier). Only switch people who still had the old default.
  if (reason === "update" && stored.geminiModel === "gemini-3.8-flash") missing.geminiModel = "gemini-3.5-flash-lite";
  if (Object.keys(missing).length) await chrome.storage.local.set(missing);
  await cachePrune();
  if (reason === "install") chrome.runtime.openOptionsPage();
});

chrome.runtime.onStartup.addListener(() => { cachePrune(); });
