// SalaryLens India: toolbar popup.
const F = globalThis.SLFormat;
const $ = id => document.getElementById(id);
const VIEWS = ["vSetup", "vHome", "vLoading", "vResult", "vError"];

function show(id) {
  for (const v of VIEWS) $(v).hidden = v !== id;
}

async function send(msg) {
  try { return await chrome.runtime.sendMessage(msg); }
  catch (e) { return { ok: false, error: { code: "API", message: e.message || "The extension could not respond." } }; }
}

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise(r => setTimeout(() => r(null), ms))]);
}

// ---------- errors ----------

function showError(err) {
  const code = err?.code;
  $("errText").textContent = err?.message || "Something went wrong.";
  const action = $("errAction");
  action.hidden = false;
  if (code === "NO_KEY" || code === "AUTH" || code === "MODEL") {
    action.textContent = "Open settings";
    action.onclick = () => chrome.runtime.openOptionsPage();
  } else if (lastRun) {
    action.textContent = "Try again";
    action.onclick = () => lastRun(true);
  } else {
    action.hidden = true;
  }
  show("vError");
}

function showRefresh(tab) {
  $("errText").textContent = "SalaryLens was updated, but this LinkedIn tab is still running the old version. Refresh the tab once and the salaries load on their own.";
  const action = $("errAction");
  action.hidden = false;
  action.textContent = "Refresh page";
  action.onclick = () => { chrome.tabs.reload(tab.id); window.close(); };
  show("vError");
}

function loading(text) {
  $("loadingText").textContent = text;
  show("vLoading");
}

// ---------- rendering ----------

function dots(conf) {
  const n = conf === "high" ? 3 : conf === "medium" ? 2 : 1;
  const wrap = document.createElement("span");
  const d = document.createElement("span");
  d.className = "dots";
  for (let i = 1; i <= 3; i++) { const el = document.createElement("i"); if (i <= n) el.className = "on"; d.append(el); }
  wrap.append(d, F.confidenceLabel(conf));
  return wrap;
}

function row(label, value) {
  const div = document.createElement("div");
  const dt = document.createElement("dt");
  const dd = document.createElement("dd");
  dt.textContent = label;
  if (value instanceof Node) dd.append(value); else dd.textContent = value;
  div.append(dt, dd);
  return div;
}

/**
 * @param {object} r normalised result:
 *  { role, company, meta, kind, ctc, stipend, inHand, today, confidence, reasoning, caveats, statedSalary, eyebrow }
 */
function render(r) {
  const isIntern = r.kind === "internship";
  const isVaries = r.kind === "freelance" || r.kind === "volunteer";
  const range = isIntern ? r.stipend : r.ctc;

  $("rEyebrow").textContent = r.eyebrow || (isIntern ? "Estimated stipend" : "Estimated CTC");
  $("rHero").textContent = isVaries ? "Varies" : isIntern ? `${F.rupees(range?.mid)}/mo` : F.ctc(range?.mid);
  $("rRange").textContent = isVaries ? "" : isIntern ? `Range ${F.stipendRange(range)}` : `Range ${F.ctcRange(range)}`;

  const bar = $("rFill").parentElement;
  if (range && range.high > 0) {
    const max = range.high * 1.3;
    bar.hidden = false;
    $("rFill").style.left = `${(range.low / max) * 100}%`;
    $("rFill").style.width = `${Math.max(((range.high - range.low) / max) * 100, 2)}%`;
    $("rMid").style.left = `${(range.mid / max) * 100}%`;
  } else {
    bar.hidden = true;
  }

  $("rRole").textContent = r.role || "";
  $("rMeta").textContent = r.meta || "";

  if (r.statedSalary) {
    $("rStated").replaceChildren(Object.assign(document.createElement("b"), { textContent: "Stated on post: " }), r.statedSalary);
    $("rStated").hidden = false;
  } else {
    $("rStated").hidden = true;
  }

  const rows = $("rRows");
  rows.replaceChildren();
  if (r.inHand != null && !isVaries) rows.append(row(isIntern ? "Monthly stipend" : "In-hand / month", F.rupees(r.inHand)));
  if (r.today) rows.append(row("Same role today", isIntern ? F.stipendRange(r.today) : F.ctcRange(r.today)));
  rows.append(row("Confidence", dots(r.confidence)));

  $("rReason").textContent = r.reasoning || "";
  $("rCaveat").textContent = r.caveats || (isVaries ? "" : isIntern ? "" : "In-hand assumes PF and new-regime tax (FY 2025-26 slabs).");

  const links = $("rLinks");
  links.replaceChildren(...F.searchLinks(r.role, r.company).map(l =>
    Object.assign(document.createElement("a"), { href: l.href, target: "_blank", rel: "noopener noreferrer", textContent: l.label })));

  show("vResult");
}

function fromJob(j) {
  return {
    role: j.role,
    company: j.company,
    meta: [j.company, j.location, j.experience ? `${j.experience} yrs exp` : null, j.seniority].filter(Boolean).join(" · "),
    kind: j.kind, ctc: j.ctc, stipend: j.stipend, inHand: j.inHand,
    confidence: j.confidence, reasoning: j.reasoning, caveats: j.caveats, statedSalary: j.statedSalary
  };
}

function fromProfile(ctx) {
  const c = ctx.current;
  const e = c.est;
  return {
    eyebrow: e.kind === "internship" ? "Current stipend" : "Current CTC",
    role: c.title,
    company: c.company,
    meta: [c.company, c.location, `${ctx.estimated} of ${ctx.roles} roles estimated on the page`].filter(Boolean).join(" · "),
    kind: e.kind, ctc: e.ctc, stipend: e.stipend, inHand: e.inHand,
    today: null, confidence: e.confidence, reasoning: e.reasoning, caveats: null
  };
}

// ---------- page estimate ----------

let lastRun = null;

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function estimatePage(force = false) {
  lastRun = estimatePage;
  loading("Reading the page");
  const tab = await activeTab();
  if (!tab?.id || !/^https?:/.test(tab.url || "")) {
    showError({ message: "Open a web page (a LinkedIn profile, a job post or a careers page) and try again." });
    return;
  }

  // 1. Pages our content scripts already understand. The page answers at once;
  // the estimate runs in the background, so the popup can be closed any time.
  let ctx = null, unreachable = false;
  try {
    ctx = await withTimeout(chrome.tabs.sendMessage(tab.id, { type: "SL_PAGE_CONTEXT", activate: true, retry: force }), 8000);
  } catch { ctx = null; unreachable = true; }

  // A LinkedIn tab opened before the extension was installed or updated runs an
  // old copy that Chrome has cut off. Only a page refresh fixes it, so say so
  // instead of guessing from the page text.
  if (/^https:\/\/www\.linkedin\.com\//.test(tab.url) && (unreachable || !ctx)) {
    showRefresh(tab);
    return;
  }

  if (ctx?.kind === "profile" && ctx.found) { await followProfile(tab, ctx); return; }

  let payload, cacheKey;
  if (ctx?.kind === "job") {
    if (ctx.result && !force) { render(fromJob(ctx.result)); return; }
    payload = ctx.payload;
    cacheKey = ctx.cacheKey;
  } else {
    // 2. Any other page: inject the extractor and read only the job text.
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content/extract.js"] });
      const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => globalThis.SLExtract.jobPosting() });
      payload = result;
      const u = new URL(tab.url);
      cacheKey = "page:" + u.origin + u.pathname;
    } catch {
      showError({ message: "Chrome does not let extensions read this page. Use the form instead." });
      return;
    }
  }

  if (!payload || (payload.description || "").length < 80) {
    showError({ message: "Couldn't find job details on this page. Scroll so the content loads, or use the form." });
    return;
  }

  loading("Estimating salary");
  const res = await send({ type: "SL_ESTIMATE_JOB", cacheKey, payload, force });
  if (!res?.ok) { showError(res?.error); return; }
  if (!res.data.result.foundJob) {
    showError({ message: "No job or role found on this page. Try a job post or a LinkedIn profile, or use the form." });
    return;
  }
  render(fromJob(res.data.result));
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
let watch = 0;

/** Shows progress while the page's pills fill in, then the current role. */
async function followProfile(tab, ctx) {
  const token = ++watch;
  while (token === watch) {
    if (ctx.current) { render(fromProfile(ctx)); return; }
    if (!ctx.pending) {
      if (ctx.error) {
        showError({ ...ctx.error, message: `Salary not available for ${ctx.failed} of ${ctx.roles} roles. ${ctx.error.message}` });
      } else {
        showError({ message: ctx.hasCurrent
          ? "No salary for the current role (it may be freelance or volunteer). Hover the pills next to each role to see the rest."
          : "Estimated the roles on this profile, but none is current. Hover the pills next to each role to see them." });
      }
      return;
    }
    loading(`Estimating ${ctx.roles} roles · ${ctx.estimated} done. You can close this popup: the pills fill in on the page.`);
    await sleep(1200);
    if (token !== watch) return;
    try { ctx = await withTimeout(chrome.tabs.sendMessage(tab.id, { type: "SL_PAGE_CONTEXT" }), 5000); }
    catch { ctx = null; }
    if (ctx?.kind !== "profile" || !ctx.found) { showError({ message: "Lost track of the page. Reopen the popup to see the result." }); return; }
  }
}

// ---------- wiring ----------

$("settingsBtn").addEventListener("click", () => chrome.runtime.openOptionsPage());
$("setupBtn").addEventListener("click", () => chrome.runtime.openOptionsPage());
$("scanBtn").addEventListener("click", () => estimatePage(false));
$("errBack").addEventListener("click", () => { watch++; show("vHome"); });

(async () => {
  const res = await send({ type: "SL_GET_FLAGS" });
  if (!(res?.ok && res.data.hasKey)) { show("vSetup"); return; }
  // On a LinkedIn profile the page estimates itself, so show the result straight
  // away instead of asking for a click.
  const tab = await activeTab().catch(() => null);
  if (/^https:\/\/www\.linkedin\.com\/in\//.test(tab?.url || "")) { estimatePage(false); return; }
  show("vHome");
})();

// Version tag, read from the manifest so it always matches the installed build.
try { $("ver").textContent = "v" + chrome.runtime.getManifest().version; } catch { $("ver").hidden = true; }
