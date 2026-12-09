// AI provider calls (Gemini and Claude), safe JSON parsing, validation and one retry.
// Runs only in the background service worker.

import { RETRY_NUDGE } from "./prompts.js";

export class SLError extends Error {
  /** @param {"NO_KEY"|"RATE_LIMIT"|"AUTH"|"MODEL"|"BAD_RESPONSE"|"NETWORK"|"API"} code */
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const TIMEOUT_MS = 90000;          // whole request, non-streaming (Claude)
const FIRST_CHUNK_MS = 75000;      // Gemini: time allowed before the answer starts
const PRIMARY_FIRST_CHUNK_MS = 40000; // ...shorter when a faster fallback model is waiting
export const FAST_GEMINI = "gemini-3.5-flash-lite"; // Google's fastest model, same free key
export const BIG_GEMINI = "gemini-3.8-flash";       // backup when the fast model is over quota
const IDLE_MS = 25000;             // Gemini: longest gap between streamed chunks
const TOTAL_MS = 150000;           // Gemini: hard cap

const TOO_SLOW = "The AI took too long to answer. Try again, or pick a faster model in Settings.";

function httpError(status, data) {
  const msg = data?.error?.message || `HTTP ${status}`;
  if (status === 429) return new SLError("RATE_LIMIT", "Rate limit reached. Wait a minute and try again.");
  if (status === 401 || status === 403) return new SLError("AUTH", "The API key was rejected. Check it in Settings.");
  if (status === 400 && /api key/i.test(msg)) return new SLError("AUTH", "The API key was rejected. Check it in Settings.");
  // Only a missing model is a model problem. A 400 about a setting (thinking
  // level, schema) is retried with simpler settings by callGemini.
  if (status === 404 || (status !== 400 && /models\/\S+ is not found|model .* (not found|does not exist)/i.test(msg))) {
    return new SLError("MODEL", `Model not available: ${msg}. Change the model name in Settings.`);
  }
  if (status === 503 || /overloaded|unavailable/i.test(msg)) {
    return new SLError("API", "The AI model is overloaded right now. Try again in a minute.");
  }
  const e = new SLError("API", msg.slice(0, 240));
  e.status = status;
  return e;
}

async function fetchJson(url, init) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let res;
  try {
    res = await fetch(url, { ...init, signal: ctrl.signal });
  } catch (e) {
    throw new SLError("NETWORK", e.name === "AbortError" ? TOO_SLOW : "Could not reach the AI provider. Check your connection.");
  } finally {
    clearTimeout(timer);
  }
  let data = null;
  try { data = await res.json(); } catch { /* non-JSON error body */ }
  if (!res.ok) throw httpError(res.status, data);
  return data;
}

/**
 * Gemini settings, from most to least tuned. If a model rejects a setting
 * (HTTP 400), the next level drops it; the level that worked is remembered.
 *  - Gemini 3 and later: keep the default temperature (Google advises it;
 *    lower values can make the model loop) and keep thinking short.
 *  - Gemini 2.x: low temperature, no thinking budget on Flash.
 *  - A response schema stops runaway output in JSON mode.
 */
function geminiConfig(model, level, opts) {
  const cfg = { responseMimeType: "application/json", maxOutputTokens: opts.maxTokens || 8192 };
  const m = /gemini-(\d+)/i.exec(model || "");
  const modern = !m || +m[1] >= 3;
  const flash = /flash/i.test(model || "");
  if (!modern) cfg.temperature = 0.2;
  if (opts.schema && level < 3) cfg.responseSchema = opts.schema;
  // "low" is the shortest thinking level every Gemini 3+ model accepts
  // (gemini-3.8-flash rejects "minimal").
  if (modern) {
    if (level <= 1) cfg.thinkingConfig = { thinkingLevel: "low" };
  } else if (flash && level <= 1) {
    cfg.thinkingConfig = { thinkingBudget: 0 };
  }
  return cfg;
}
const geminiLevel = new Map(); // model -> lowest level that worked

/** Stream a Gemini reply so a slow answer can be told apart from a stuck one. */
async function geminiStream(url, key, body, firstChunkMs = FIRST_CHUNK_MS) {
  const ctrl = new AbortController();
  let why = "slow";
  let idle = setTimeout(() => ctrl.abort(), firstChunkMs);
  const total = setTimeout(() => { why = "slow"; ctrl.abort(); }, TOTAL_MS);
  const rearm = () => { clearTimeout(idle); idle = setTimeout(() => ctrl.abort(), IDLE_MS); };
  const started = Date.now();
  try {
    let res;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify(body),
        signal: ctrl.signal
      });
    } catch (e) {
      throw new SLError("NETWORK", e.name === "AbortError" ? TOO_SLOW : "Could not reach the AI provider. Check your connection.");
    }
    if (!res.ok) {
      let data = null;
      try { data = await res.json(); } catch { /* ignore */ }
      throw httpError(res.status, data);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "", text = "", finish = null, block = null;
    const handle = evt => {
      const data = evt.split(/\r?\n/).filter(l => l.startsWith("data:")).map(l => l.slice(5).trim()).join("");
      if (!data || data === "[DONE]") return;
      let obj;
      try { obj = JSON.parse(data); } catch { return; }
      if (obj.error) throw httpError(obj.error.code || 500, obj);
      block = obj.promptFeedback?.blockReason || block;
      const cand = obj.candidates?.[0];
      if (!cand) return;
      for (const p of cand.content?.parts || []) if (!p.thought && p.text) text += p.text;
      finish = cand.finishReason || finish;
    };
    for (;;) {
      let chunk;
      try { chunk = await reader.read(); }
      catch (e) {
        if (why === "runaway") throw new SLError("BAD_RESPONSE", "The AI reply ran on without finishing.");
        throw new SLError("NETWORK", e.name === "AbortError" ? TOO_SLOW : "The connection to the AI dropped.");
      }
      if (chunk.done) break;
      rearm();
      buf += decoder.decode(chunk.value, { stream: true });
      const events = buf.split(/\r?\n\r?\n/);
      buf = events.pop();
      events.forEach(handle);
      // JSON mode can degenerate into endless whitespace: stop early.
      if (text.length > 4000 && text.replace(/\s+/g, "").length < text.length * 0.4) {
        why = "runaway";
        ctrl.abort();
      }
    }
    if (buf.trim()) handle(buf);
    return { text, finish, block, ms: Date.now() - started };
  } finally {
    clearTimeout(idle);
    clearTimeout(total);
  }
}

async function callGeminiModel(s, model, system, messages, opts, firstChunkMs) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
  const contents = messages.map(m => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));
  let level = geminiLevel.get(model) || 0;
  let out;
  for (;;) {
    try {
      out = await geminiStream(url, s.geminiKey, {
        systemInstruction: { parts: [{ text: system }] },
        contents,
        generationConfig: geminiConfig(model, level, opts)
      }, firstChunkMs);
      geminiLevel.set(model, level);
      break;
    } catch (e) {
      // A 400 that isn't about the key: this model rejects one of our settings.
      if (e instanceof SLError && e.code === "API" && e.status === 400 && level < 3) { level = level < 2 ? 2 : 3; continue; }
      throw e;
    }
  }
  console.info(`[SalaryLens] ${model} answered in ${(out.ms / 1000).toFixed(1)}s (settings level ${level}, finish ${out.finish})`);
  if (!out.text) {
    if (out.block) throw new SLError("BAD_RESPONSE", `The AI declined to answer (${out.block}).`);
    throw new SLError("BAD_RESPONSE", out.finish && out.finish !== "STOP" ? `The AI stopped early (${out.finish}).` : "The AI returned no answer.");
  }
  return out.text;
}

/** Errors where the fast fallback model is worth trying. */
function shouldFallBack(e) {
  if (!(e instanceof SLError)) return false;
  if (e.code === "NETWORK" && e.message === TOO_SLOW) return true;
  if (e.code === "RATE_LIMIT" || e.code === "MODEL") return true;          // free-tier quota is per model
  return e.code === "API" && (!e.status || e.status >= 500);               // overloaded / server error
}

/**
 * Ask the chosen Gemini model; if it is slow to start, over quota, overloaded
 * or gone, ask the fast model instead. opts.usedModel / opts.fellBack report
 * which one answered.
 */
async function callGemini(s, system, messages, opts = {}) {
  if (!s.geminiKey) throw new SLError("NO_KEY", "Add your API key in Settings.");
  const primary = s.geminiModel;
  // Fast model first → fall back to the bigger Flash only when it is over quota,
  // gone or erroring (it is never slower, so slowness is not a reason).
  // Bigger model first → fall back to the fast one, including when it is slow.
  const primaryIsFast = primary === FAST_GEMINI;
  const fallback = primaryIsFast ? BIG_GEMINI : FAST_GEMINI;
  const canFallBack = e => shouldFallBack(e) && !(primaryIsFast && e.code === "NETWORK");
  try {
    const text = await callGeminiModel(s, primary, system, messages, opts, primaryIsFast ? FIRST_CHUNK_MS : PRIMARY_FIRST_CHUNK_MS);
    opts.usedModel = primary;
    opts.fellBack = false;
    return text;
  } catch (e) {
    if (primary === fallback || !canFallBack(e)) throw e;
    console.info(`[SalaryLens] ${primary} failed (${e.code}: ${e.message}); trying ${fallback}`);
    const text = await callGeminiModel(s, fallback, system, messages, opts, FIRST_CHUNK_MS);
    opts.usedModel = fallback;
    opts.fellBack = true;
    return text;
  }
}

async function callClaude(s, system, messages) {
  if (!s.claudeKey) throw new SLError("NO_KEY", "Add your API key in Settings.");
  const data = await fetchJson("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": s.claudeKey,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true"
    },
    body: JSON.stringify({
      model: s.claudeModel,
      max_tokens: 6000,
      temperature: 0.2,
      system,
      messages
    })
  });
  return (data?.content || []).filter(b => b.type === "text").map(b => b.text).join("");
}

/** Pull the first JSON object out of a model reply. Throws SLError on failure. */
export function parseJsonReply(text) {
  if (typeof text !== "string" || !text.trim()) throw new SLError("BAD_RESPONSE", "Empty reply from the AI.");
  const cleaned = text.replace(/```(?:json)?/gi, "").trim();
  try { return JSON.parse(cleaned); } catch { /* fall through */ }
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end <= start) throw new SLError("BAD_RESPONSE", "The AI reply was not JSON.");
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    // Common slip: trailing commas.
    try { return JSON.parse(cleaned.slice(start, end + 1).replace(/,\s*([}\]])/g, "$1")); }
    catch { throw new SLError("BAD_RESPONSE", "The AI reply was not valid JSON."); }
  }
}

/**
 * Ask the model, parse and validate. On a malformed reply, retry once with a nudge.
 * @param {object} settings
 * @param {string} system
 * @param {string} user
 * @param {(raw:any)=>any} validate throws SLError("BAD_RESPONSE") when unusable
 * @param {{schema?: object, maxTokens?: number}} [opts] Gemini response schema and output budget
 */
export async function askJson(settings, system, user, validate, opts = {}) {
  const call = settings.provider === "claude" ? callClaude : callGemini;
  const messages = [{ role: "user", content: user }];
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    let text;
    try {
      text = await call(settings, system, messages, opts);
    } catch (e) {
      // A runaway reply is worth one fresh try; everything else goes to the user.
      if (attempt === 0 && e instanceof SLError && e.code === "BAD_RESPONSE") { lastErr = e; continue; }
      throw e;
    }
    try {
      return validate(parseJsonReply(text));
    } catch (e) {
      if (!(e instanceof SLError) || e.code !== "BAD_RESPONSE") throw e;
      lastErr = e;
      messages.push({ role: "assistant", content: (text || "").slice(0, 4000) || "(empty)" });
      messages.push({ role: "user", content: RETRY_NUDGE });
    }
  }
  throw lastErr;
}

// ---------- validation ----------

const KINDS = ["full_time", "internship", "part_time", "contract", "freelance", "volunteer"];
const CONF = ["low", "medium", "high"];

function num(x) {
  if (typeof x === "string") x = parseFloat(x.replace(/[^\d.]/g, ""));
  return Number.isFinite(x) && x >= 0 ? x : null;
}

/** Normalise a {low, mid, high} range; returns null when unusable. */
export function range(r, min, max) {
  if (!r || typeof r !== "object") return null;
  let low = num(r.low), mid = num(r.mid), high = num(r.high);
  const vals = [low, mid, high].filter(v => v != null);
  if (!vals.length) return null;
  if (low == null) low = Math.min(...vals);
  if (high == null) high = Math.max(...vals);
  if (mid == null) mid = (low + high) / 2;
  [low, mid, high] = [low, mid, high].sort((a, b) => a - b);
  if (high <= 0 || high < min || low > max) return null;
  // A band wider than about 2x says little; pull it in around the mid.
  if (low > 0 && high / low > 2.2) {
    low = Math.max(low, mid / 1.45);
    high = Math.min(high, mid * 1.45);
  }
  return { low: Math.max(low, 0), mid, high: Math.min(high, max) };
}

const str = (x, n = 200) => (typeof x === "string" && x.trim() ? x.trim().slice(0, n) : null);
const kind = x => (KINDS.includes(x) ? x : "full_time");
const conf = x => (CONF.includes(String(x).toLowerCase()) ? String(x).toLowerCase() : "low");

// Sanity bounds: 0.3 LPA to 50 crore; stipend Rs 0 to 5 lakh/month.
const CTC_MIN = 0.3, CTC_MAX = 5000, STIP_MIN = 0, STIP_MAX = 500000;

export function validateProfileReply(raw, count) {
  const list = Array.isArray(raw?.entries) ? raw.entries : Array.isArray(raw) ? raw : null;
  if (!list) throw new SLError("BAD_RESPONSE", "The AI reply had no entries.");
  const out = [];
  for (const e of list) {
    if (!e || typeof e !== "object") continue;
    const index = Number.isInteger(e.index) ? e.index : parseInt(e.index, 10);
    const k = kind(e.kind);
    const item = {
      index: Number.isInteger(index) && index >= 0 && index < count ? index : null,
      title: str(e.title, 160),
      company: str(e.company, 160),
      kind: k,
      companyType: str(e.company_type, 40),
      yearBasis: Number.isInteger(+e.year_basis) && +e.year_basis > 1970 ? +e.year_basis : null,
      ctc: k === "internship" ? null : range(e.ctc_lpa, CTC_MIN, CTC_MAX),
      stipend: k === "internship" ? range(e.stipend_monthly, STIP_MIN, STIP_MAX) : null,
      todayCtc: k === "internship" ? null : range(e.today_ctc_lpa, CTC_MIN, CTC_MAX),
      todayStipend: k === "internship" ? range(e.today_stipend_monthly, STIP_MIN, STIP_MAX) : null,
      confidence: conf(e.confidence),
      reasoning: str(e.reasoning, 220),
      note: str(e.note, 160)
    };
    // A paid role with no usable amount is not an answer.
    const paid = k === "full_time" || k === "part_time" || k === "contract" || k === "internship";
    if (paid && !item.ctc && !item.stipend) continue;
    out.push(item);
  }
  if (!out.length || out.length < Math.ceil(count / 2)) {
    throw new SLError("BAD_RESPONSE", "The AI skipped most roles.");
  }
  return out;
}

export function validateJobReply(raw) {
  if (!raw || typeof raw !== "object") throw new SLError("BAD_RESPONSE", "The AI reply was empty.");
  if (raw.found_job === false) return { foundJob: false };
  const k = kind(raw.kind);
  const job = {
    foundJob: true,
    pageType: str(raw.page_type, 20) || "other",
    role: str(raw.role, 160),
    company: str(raw.company, 160),
    companyType: str(raw.company_type, 40),
    location: str(raw.location, 80),
    experience: raw.experience_years == null ? null : str(String(raw.experience_years), 30),
    seniority: str(raw.seniority, 40),
    kind: k,
    statedSalary: str(raw.stated_salary, 120),
    ctc: k === "internship" ? null : range(raw.ctc_lpa, CTC_MIN, CTC_MAX),
    stipend: k === "internship" ? range(raw.stipend_monthly, STIP_MIN, STIP_MAX) : null,
    confidence: conf(raw.confidence),
    reasoning: str(raw.reasoning, 260),
    caveats: str(raw.caveats, 200)
  };
  if (!job.role) throw new SLError("BAD_RESPONSE", "The AI reply had no role.");
  if (k !== "freelance" && !job.ctc && !job.stipend) throw new SLError("BAD_RESPONSE", "The AI reply had no salary range.");
  return job;
}
