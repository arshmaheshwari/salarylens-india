// Pulls just the job-relevant text from a page: the heading, the top of the
// posting and the description. Never the whole page.
// Classic script: exposes globalThis.SLExtract. Also injected by the popup.
(() => {
  if (globalThis.SLExtract) return;

  const MAX_DESC = 6000;
  const MAX_HEADER = 900;
  const DESC_HEADING = /^(about (the|this) (job|role|position|opportunity)|job description|description|role description|job details|about the role|the role|role overview|position overview|overview|responsibilities|key responsibilities|what you('|’)ll do|what you will do|job summary|job highlights)\s*:?$/i;
  const SALARY_LINE = /(₹|\brs\.?\s?\d|\binr\b|\blpa\b|\blakh|\blacs?\b|\bper annum\b|\bp\.a\.|\bctc\b|\bstipend\b|\bsalary\b|\bcompensation\b|\/\s?month|per month)/i;

  const clean = s => (s || "").replace(/[ \t ]+/g, " ").replace(/\n\s*\n\s*\n+/g, "\n\n").trim();
  const visible = el => !!(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length));
  const notOurs = el => !el.closest?.("[data-salarylens-host]");

  function textOf(el, max) {
    if (!el) return "";
    return clean(el.innerText || el.textContent || "").slice(0, max);
  }

  function siteName() {
    const host = location.hostname.replace(/^www\./, "");
    const og = document.querySelector('meta[property="og:site_name"]')?.content;
    return og ? `${og} (${host})` : host;
  }

  /** The job title heading, preferring a visible h1. */
  function findTitle(scope) {
    const root = scope || document;
    const h1 = [...root.querySelectorAll("h1")].find(el => visible(el) && notOurs(el) && textOf(el, 200).length > 1);
    if (h1) return h1;
    return [...root.querySelectorAll("h2,[role=heading]")].find(el => visible(el) && notOurs(el) && textOf(el, 200).length > 2) || null;
  }

  /** Smallest ancestor of the title that holds a useful amount of header text. */
  function headerBlock(titleEl) {
    let el = titleEl;
    for (let i = 0; el && i < 6; i++) {
      const len = (el.innerText || "").length;
      if (len > 140) return len <= MAX_HEADER * 2 ? el : null;
      el = el.parentElement;
    }
    return titleEl;
  }

  /** The description container: found by a stable id, a heading, or the main region. */
  function findDescription(scope) {
    const root = scope || document;
    const byId = root.querySelector("#job-details, #jobDescriptionText, [data-testid*='description' i], [class*='job-description' i], [class*='jobDescription' i]");
    if (byId && textOf(byId, 400).length > 150) return byId;

    const candidates = root.querySelectorAll("h1,h2,h3,h4,strong,b,[role=heading],div,span,p");
    for (const el of candidates) {
      if (el.children.length > 2 || !visible(el) || !notOurs(el)) continue;
      const t = (el.textContent || "").trim();
      if (t.length > 50 || !DESC_HEADING.test(t)) continue;
      let box = el.parentElement;
      for (let i = 0; box && i < 5; i++, box = box.parentElement) {
        if ((box.innerText || "").length > 300) return box;
      }
    }
    return root.querySelector("main, [role=main], article") || null;
  }

  function salaryHints(...texts) {
    const seen = new Set();
    const out = [];
    for (const t of texts) {
      for (const line of (t || "").split("\n")) {
        const s = line.trim();
        if (s.length < 3 || s.length > 160 || !/\d/.test(s) || !SALARY_LINE.test(s)) continue;
        if (seen.has(s)) continue;
        seen.add(s);
        out.push(s);
        if (out.length >= 5) return out;
      }
    }
    return out;
  }

  /**
   * @param {{scope?: Element}} [opts] scope = container of the posting (e.g. LinkedIn's detail pane)
   */
  function jobPosting(opts = {}) {
    const scope = opts.scope || null;
    const titleEl = findTitle(scope);
    const title = textOf(titleEl, 200) || clean(document.title).slice(0, 200);
    const header = textOf(headerBlock(titleEl), MAX_HEADER);
    const descEl = findDescription(scope);
    let description = textOf(descEl, MAX_DESC);
    if (!description || description.length < 120) {
      description = textOf(scope || document.querySelector("main, [role=main], article") || document.body, MAX_DESC);
    }
    // Don't send the header twice when the description container already includes it.
    const dupHeader = !header || description.includes(header.slice(0, 120));
    return {
      url: location.origin + location.pathname,
      site: siteName(),
      title,
      header: dupHeader ? "" : header,
      description,
      salaryHints: salaryHints(header, description)
    };
  }

  globalThis.SLExtract = { jobPosting, salaryHints, clean };
})();
