// SalaryLens India: one floating card with the estimated CTC on job posts
// (LinkedIn Jobs, Naukri, Indeed, Instahyre, Wellfound and common careers-page
// hosts like Greenhouse, Lever, Workday, Ashby and SmartRecruiters).
(() => {
  if (globalThis.__salaryLensJobs) return;
  globalThis.__salaryLensJobs = true;

  const UI = globalThis.SLUI;
  const X = globalThis.SLExtract;

  const segs = u => u.pathname.split("/").filter(Boolean);

  /** Which job, if any, this URL shows. Returns { key, scope() } or null. */
  function jobContext() {
    const u = new URL(location.href);
    const host = u.hostname.replace(/^www\./, "");

    if (host.endsWith("linkedin.com")) {
      const view = /^\/jobs\/view\/(\d+)/.exec(u.pathname)?.[1];
      const id = view || (u.pathname.startsWith("/jobs/") ? u.searchParams.get("currentJobId") : null);
      if (!id) return null;
      return {
        key: `linkedin:${id}`,
        scope() {
          const d = document.getElementById("job-details");
          if (!d) return null;
          let el = d;
          for (let i = 0; el && i < 12; i++, el = el.parentElement) {
            if (el.querySelector("h1, h2") && (el.innerText || "").length > 400) return el;
          }
          return d.parentElement;
        },
        ready: () => (document.getElementById("job-details")?.innerText || "").trim().length > 150
      };
    }
    let ok = false;
    if (host.endsWith("naukri.com")) ok = /job-listings-/.test(u.pathname);
    else if (host.endsWith("indeed.com")) ok = /\/viewjob/.test(u.pathname) || u.searchParams.has("vjk") || u.searchParams.has("jk");
    else if (host.endsWith("instahyre.com")) ok = /^\/job-/.test(u.pathname);
    else if (host.endsWith("wellfound.com")) ok = /\/jobs\/\d+/.test(u.pathname) || (/\/jobs/.test(u.pathname) && u.searchParams.has("job_listing_slug"));
    else if (host.endsWith("greenhouse.io")) ok = /\/jobs\/\d+/.test(u.pathname);
    else if (host.endsWith("myworkdayjobs.com")) ok = /\/job\//.test(u.pathname);
    else if (host === "jobs.lever.co" || host === "jobs.ashbyhq.com" || host === "jobs.smartrecruiters.com") ok = segs(u).length >= 2;
    if (!ok) return null;
    const extra = u.searchParams.get("vjk") || u.searchParams.get("jk") || u.searchParams.get("job_listing_slug") || "";
    return {
      key: `${host}${u.pathname.replace(/\/$/, "")}${extra ? "#" + extra : ""}`,
      scope: () => null,
      ready: () => (document.querySelector("h1")?.innerText || "").trim().length > 1 &&
        (document.body?.innerText || "").length > 600
    };
  }

  let enabled = false;
  let card = null;
  let currentKey = null;
  let lastDescription = "";
  let run = 0;
  const memo = new Map(); // key -> result, for the popup

  async function send(msg) {
    try { return await chrome.runtime.sendMessage(msg); }
    catch { return { ok: false, error: { code: "API", message: "SalaryLens was updated. Reload this page." } }; }
  }

  const wait = ms => new Promise(r => setTimeout(r, ms));

  /** Wait until the posting has rendered and (on LinkedIn) is not the previous job's text. */
  async function waitForPosting(ctx, myRun) {
    for (let i = 0; i < 24; i++) {
      if (myRun !== run) return null;
      if (ctx.ready()) {
        const payload = X.jobPosting({ scope: ctx.scope() });
        const changed = payload.description.slice(0, 300) !== lastDescription.slice(0, 300);
        if (payload.description.length > 120 && (changed || i > 10)) return payload;
      }
      await wait(400);
    }
    return myRun === run ? X.jobPosting({ scope: ctx.scope() }) : null;
  }

  function removeCard() {
    card?.remove();
    card = null;
  }

  async function estimate(ctx, force = false) {
    const myRun = ++run;
    if (!card || !card.host.isConnected) { card = UI.createFloatingCard(); document.documentElement.append(card.host); }
    card.loading();
    const payload = await waitForPosting(ctx, myRun);
    if (!payload || myRun !== run) return;
    lastDescription = payload.description;
    const res = await send({ type: "SL_ESTIMATE_JOB", cacheKey: ctx.key, payload, force });
    if (myRun !== run || !card) return;
    if (!res?.ok) { card.error(res?.error, () => estimate(ctx, true), "Estimate unavailable"); return; }
    if (!res.data.result.foundJob) {
      card.error({ code: "NONE", message: "No job details found on this page." }, () => estimate(ctx, true), "No job found");
      return;
    }
    memo.set(ctx.key, res.data.result);
    card.result(res.data.result);
  }

  function check() {
    const ctx = enabled ? jobContext() : null;
    if (!ctx) {
      if (currentKey) { currentKey = null; run++; removeCard(); }
      return;
    }
    if (ctx.key === currentKey && card?.host.isConnected) return;
    currentKey = ctx.key;
    estimate(ctx);
  }

  setInterval(check, 700);
  window.addEventListener("popstate", check);

  async function loadFlags() {
    const res = await send({ type: "SL_GET_FLAGS" });
    enabled = !!res?.ok && res.data.autoJobs;
    if (!enabled) { currentKey = null; run++; removeCard(); }
    check();
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && ("autoJobs" in changes || "geminiKey" in changes || "claudeKey" in changes || "provider" in changes)) {
      currentKey = null;
      loadFlags();
    }
  });
  loadFlags();

  // Popup bridge: hand over the cache key and the extracted text, so the popup
  // reuses the same cached estimate instead of making a second AI call.
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type !== "SL_PAGE_CONTEXT") return false;
    const ctx = jobContext();
    if (!ctx) return false;
    sendResponse({ kind: "job", cacheKey: ctx.key, result: memo.get(ctx.key) || null, payload: X.jobPosting({ scope: ctx.scope() }) });
    return false;
  });
})();
