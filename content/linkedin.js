// SalaryLens India: salary pills next to every role on a LinkedIn profile.
//
// LinkedIn's class names are obfuscated and change often, so this file never
// uses them. It finds things by stable anchors only: the #experience id, an
// "Experience" heading or aria-label, <section>/<li> structure, and text
// patterns (date ranges, employment types). A MutationObserver plus a URL
// watcher handle lazy loading and navigation inside the single-page app.
(() => {
  if (globalThis.__salaryLensLinkedIn) return;
  globalThis.__salaryLensLinkedIn = true;

  const UI = globalThis.SLUI;
  const HOST_SEL = "[data-salarylens-host]";

  // ---------- text patterns ----------

  const MONTH = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?";
  const POINT = `(?:${MONTH}\\s+)?(?:19|20)\\d{2}`;
  const RANGE_RE = new RegExp(`^(${POINT})\\s*(?:-|–|—|to)\\s*(present|current|now|${POINT})`, "i");
  const SINGLE_RE = new RegExp(`^(${POINT})\\s*(?:·|$)`, "i");
  const EMP_TYPE_RE = /^(full[- ]time|part[- ]time|self[- ]employed|freelance|contract|contractual|internship|apprenticeship|seasonal|trainee|permanent|temporary)$/i;
  const DURATION_RE = /^(less than a year|\d+\s*(yrs?|years?|mos?|months?)\b)/i;
  const WORK_MODE_RE = /\b(on-site|onsite|remote|hybrid)\b/i;
  const CITY_RE = /\b(india|bengaluru|bangalore|mumbai|delhi|new delhi|gurugram|gurgaon|noida|hyderabad|pune|chennai|kolkata|ahmedabad|jaipur|kochi|chandigarh|indore|coimbatore|remote)\b/i;
  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

  const norm = s => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const isDateLine = t => RANGE_RE.test(t) || SINGLE_RE.test(t);

  function parsePoint(s) {
    const m = /(?:([a-z]{3})[a-z]*\.?\s+)?((?:19|20)\d{2})/i.exec(s || "");
    if (!m) return null;
    return { y: +m[2], m: m[1] ? MONTHS[m[1].toLowerCase()] || null : null };
  }
  const ym = p => (p ? (p.m ? `${p.y}-${String(p.m).padStart(2, "0")}` : String(p.y)) : null);
  const monthIndex = (p, end) => p.y * 12 + (p.m ? p.m - 1 : end ? 11 : 0);

  function parseDates(line) {
    const [rangePart, ...rest] = line.split(/\s+·\s+/);
    const duration = rest.find(r => DURATION_RE.test(r.trim())) || null;
    const r = RANGE_RE.exec(rangePart.trim());
    if (r) {
      const present = /^(present|current|now)$/i.test(r[2]);
      return { dates: rangePart.trim(), start: parsePoint(r[1]), end: present ? "present" : parsePoint(r[2]), duration };
    }
    const s = SINGLE_RE.exec(rangePart.trim());
    if (s) { const p = parsePoint(s[1]); return { dates: rangePart.trim(), start: p, end: p, duration }; }
    return null;
  }

  function looksLikeLocation(t) {
    if (!t || t.length > 90 || isDateLine(t) || /[.!?]$/.test(t) || t.split(/\s+/).length > 10) return false;
    return WORK_MODE_RE.test(t) || CITY_RE.test(t) || /^[A-Z][\w .'-]+,\s*[A-Z][\w .'-]+/.test(t);
  }

  // ---------- reading text lines without class names ----------

  /**
   * Visible text lines inside root, each with the element that holds it.
   * Skips buttons, hidden screen-reader duplicates, our own UI, and anything
   * inside `exclude`.
   */
  function readLines(root, exclude = []) {
    const out = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        const p = n.parentElement;
        if (!p || !n.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        if (p.closest(`script,style,svg,button,${HOST_SEL}`)) return NodeFilter.FILTER_REJECT;
        if (exclude.some(x => x.contains(p))) return NodeFilter.FILTER_REJECT;
        const b = p.getBoundingClientRect();
        if (!p.getClientRects().length || (b.width <= 1.5 && b.height <= 1.5)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    let last = null, n;
    while ((n = walker.nextNode())) {
      const el = n.parentElement;
      const t = n.nodeValue.replace(/\s+/g, " ").trim();
      if (last && last.el === el) { last.text = `${last.text} ${t}`.trim(); continue; }
      last = { text: t, el };
      out.push(last);
    }
    return out.filter((l, i) => i === 0 || l.text !== out[i - 1].text);
  }

  // ---------- finding the Experience section ----------

  const HEADING_RE = /^experience(\s+experience)?$/i;
  const HAS_DATES = /(19|20)\d{2}\s*(-|–|—|to)\s*(present|current|now|[a-z]{3}|(19|20)\d{2})/i;
  // Lines that are badges or controls, never a title, company or description.
  const SKIP_RE = /^(present|current|now|new|(…|\.\.\.)?\s*see more|show more|show all.*|show less|experience(\s+experience)?)$/i;

  // Other profile sections: a box that holds one of these is too big.
  const OTHER_RE = /^(education|licenses (&|and) certifications|volunteering|volunteer experience|projects|skills|honors (&|and) awards|courses|activity|about|featured)$/i;
  const LABEL_SEL = "h1, h2, h3, [role=heading], p, span, div";
  const ownText = e => e.textContent.replace(/\s+/g, " ").trim();
  const isLabel = (e, re) => re.test(ownText(e)) && ![...e.children].some(c => re.test(ownText(c)));

  /** The "Experience" label inside a box: a heading tag on the profile, a plain <p> on the details page. */
  function experienceLabel(root) {
    return [...root.querySelectorAll(LABEL_SEL)].find(e => isLabel(e, HEADING_RE)) || null;
  }

  function findExperienceSection() {
    const anchor = document.getElementById("experience");
    if (anchor) {
      const s = anchor.tagName === "SECTION" ? anchor : anchor.closest("section");
      if (s && HAS_DATES.test(s.textContent)) return s;
    }
    const scope = document.querySelector("main") || document.body;
    for (const s of scope.querySelectorAll("section")) {
      const label = (s.getAttribute("aria-label") || "").trim();
      const lb = s.getAttribute("aria-labelledby");
      const lbText = lb ? (document.getElementById(lb)?.textContent || "").replace(/\s+/g, " ").trim() : "";
      const heading = s.querySelector("h1, h2, h3, [role=heading]");
      const hText = heading ? heading.textContent.replace(/\s+/g, " ").trim() : "";
      if ((HEADING_RE.test(label) || HEADING_RE.test(lbText) || HEADING_RE.test(hText)) && HAS_DATES.test(s.textContent)) {
        // Prefer the innermost section that still holds the roles.
        const inner = [...s.querySelectorAll("section")].find(x => HAS_DATES.test(x.textContent) &&
          HEADING_RE.test((x.querySelector("h1, h2, h3, [role=heading]")?.textContent || "").replace(/\s+/g, " ").trim()));
        return inner || s;
      }
    }
    // "Show all experiences" page (/details/experience/) and other layouts:
    // the label is plain text. Take the smallest box around it that has dates
    // and no other profile section in it.
    for (const lab of scope.querySelectorAll(LABEL_SEL)) {
      if (!isLabel(lab, HEADING_RE) || !lab.getClientRects().length) continue;
      let box = lab.parentElement;
      while (box && box !== scope && !HAS_DATES.test(box.textContent)) box = box.parentElement;
      if (!box || box === scope) continue;
      if ([...box.querySelectorAll(LABEL_SEL)].some(x => isLabel(x, OTHER_RE))) continue;
      return box;
    }
    return null;
  }

  // ---------- parsing roles ----------
  //
  // Works from the date lines ("Jan 2021 - Present · 3 yrs"), not from list
  // markup, so it handles both LinkedIn layouts:
  //  - each date line belongs to one role; the role's box is the largest
  //    ancestor that contains no other date line;
  //  - a role whose box has no company line sits in a company group: the
  //    company is the first line of the nearest ancestor, outside the role
  //    boxes, that comes before it.

  function parseRole(lines, group) {
    lines = lines.filter(l => !SKIP_RE.test(l.text));
    const di = lines.findIndex(l => isDateLine(l.text));
    if (di < 1) return null;
    let ti = 0;
    while (ti < di && EMP_TYPE_RE.test(lines[ti].text)) ti++;
    if (ti >= di) return null;
    const titleLine = lines[ti];

    let company = group?.company || null;
    let employmentType = null;
    for (let i = ti + 1; i < di; i++) {
      for (const part of lines[i].text.split(/\s+·\s+/).map(p => p.trim())) {
        if (EMP_TYPE_RE.test(part)) employmentType = employmentType || part;
        else if (!group && !company && part && !DURATION_RE.test(part)) company = part;
      }
    }
    const d = parseDates(lines[di].text);
    if (!d || !d.start) return null;

    let location = null, next = di + 1;
    if (lines[next] && looksLikeLocation(lines[next].text)) { location = lines[next].text; next++; }
    const description = lines.slice(next).map(l => l.text).join(" ").slice(0, 260) || null;

    return {
      title: titleLine.text.slice(0, 160),
      titleEl: titleLine.el,
      company: company ? company.slice(0, 160) : null,
      employmentType: employmentType || group?.employmentType || null,
      location: location || group?.location || null,
      dates: d.dates,
      startP: d.start,
      endP: d.end,
      start: ym(d.start),
      end: d.end === "present" ? "present" : ym(d.end),
      duration: d.duration,
      description
    };
  }

  const precedes = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) && !a.contains(b);

  function groupHeader(lines) {
    const head = lines.filter(l => !SKIP_RE.test(l.text) && !isDateLine(l.text));
    if (!head.length) return null;
    const group = { company: null, employmentType: null, location: null };
    for (const l of head.slice(0, 4)) {
      const parts = l.text.split(/\s+·\s+/).map(x => x.trim());
      if (!group.company && !parts.every(x => EMP_TYPE_RE.test(x) || DURATION_RE.test(x)) && !looksLikeLocation(l.text)) {
        group.company = l.text;
        continue;
      }
      for (const part of parts) if (EMP_TYPE_RE.test(part)) group.employmentType = group.employmentType || part;
      if (!group.location && looksLikeLocation(l.text)) group.location = l.text;
    }
    return group.company ? group : null;
  }

  function parseExperience(section) {
    const heading = experienceLabel(section);
    const all = readLines(section);
    const dateEls = all.filter(l => isDateLine(l.text)).map(l => l.el);
    if (!dateEls.length) return [];
    const datesIn = el => dateEls.reduce((n, d) => n + (el.contains(d) ? 1 : 0), 0);

    // 1. One box per date line.
    const boxes = [];
    for (const d of dateEls) {
      let box = d;
      while (box.parentElement && box.parentElement !== section && section.contains(box.parentElement)) {
        const p = box.parentElement;
        if (datesIn(p) > 1 || (heading && p.contains(heading))) break;
        box = p;
      }
      if (!boxes.some(b => b.box === box)) boxes.push({ box, role: null });
    }

    // 2. Parse each box on its own.
    for (const b of boxes) { b.role = parseRole(readLines(b.box)); b.ownCompany = !!b.role?.company; }

    // 3. Roles without a company line belong to a company group.
    for (const b of boxes) {
      if (!b.role || b.role.company) continue;
      let g = b.box.parentElement;
      while (g && g !== section && section.contains(g) && !(heading && g.contains(heading))) {
        const inner = boxes.filter(x => g.contains(x.box));
        if (inner.some(x => x.ownCompany)) break; // reached other, ungrouped roles
        const head = readLines(g, inner.map(x => x.box)).filter(l => precedes(l.el, b.box));
        const group = groupHeader(head);
        if (group) {
          b.role = parseRole(readLines(b.box), group) || b.role;
          break;
        }
        g = g.parentElement;
      }
    }
    const roles = boxes.map(b => b.role).filter(Boolean);

    // Experience the person had when each role started (full-time roles only).
    const isIntern = r => /intern/i.test(`${r.title} ${r.employmentType || ""}`);
    const ft = roles.filter(r => !isIntern(r) && !/freelance|self/i.test(r.employmentType || ""));
    const seen = new Set();
    return roles.map(r => {
      const startIdx = monthIndex(r.startP, false);
      const earlier = ft.filter(x => x !== r && monthIndex(x.startP, false) < startIdx);
      const first = earlier.length ? Math.min(...earlier.map(x => monthIndex(x.startP, false))) : null;
      r.priorYears = first == null ? 0 : Math.round(((startIdx - first) / 12) * 2) / 2;
      let key = `${norm(r.title)}|${norm(r.company)}|${r.start}|${r.end}`;
      while (seen.has(key)) key += "+";
      seen.add(key);
      r.key = key;
      return r;
    });
  }

  /** The element holding the person's name at the top of the profile. */
  function findNameEl() {
    const main = document.querySelector("main") || document.body;
    const h1 = main.querySelector("h1");
    if (h1 && h1.textContent.trim()) return h1;
    // New layout: no h1. The page title starts with the name ("Name | LinkedIn").
    const name = document.title.replace(/^\(\d+\)\s*/, "").split(" | ")[0].trim();
    if (!name || name.length > 80) return null;
    const cands = [...main.querySelectorAll("h2, p, span, div")].filter(e =>
      e.textContent.trim() === name && ![...e.children].some(c => c.textContent.trim() === name));
    return cands.find(e => parseFloat(getComputedStyle(e).fontSize) >= 18 && e.getClientRects().length) || null;
  }

  function profileMeta() {
    const nameEl = findNameEl();
    if (!nameEl) return {};
    const name = nameEl.textContent.replace(/\s+/g, " ").trim();
    let top = nameEl.closest("section") || nameEl.parentElement;
    for (let i = 0; i < 4 && top && (top.innerText || "").length < 60; i++) top = top.parentElement;
    if (!top) return {};
    const lines = readLines(top).map(l => l.text).filter(t => t.length > 2 && t.length < 220 && t !== name);
    const skip = /^(he|she|they)\s*\/|^·|^\d+(st|nd|rd|th)\b|^\d+\+?\s|verified|contact info|connections|followers|^message$|^follow$|^more$|^connect$/i;
    const headline = lines.find(t => !skip.test(t) && t.length > 4 && !looksLikeLocation(t)) || null;
    const location = lines.find(t => t !== headline && !skip.test(t) && looksLikeLocation(t)) || null;
    // The person's name is deliberately not sent.
    return { headline, location };
  }

  // ---------- state ----------

  let enabled = false;      // auto pills setting
  let manual = false;       // turned on for this page from the popup
  let state = null;
  let scanTimer = 0, requestTimer = 0;
  let lastHref = location.href;

  const slugOf = () => /^\/in\/([^/?#]+)/.exec(location.pathname)?.[1]?.toLowerCase() || null;
  const isProfile = () => !!slugOf();
  const isMainProfile = () => /^\/in\/[^/]+\/?$/.test(location.pathname);
  const active = () => (enabled || manual) && isProfile();

  function freshState(slug) {
    return {
      slug, entries: [], pills: new Map(), results: new Map(), errors: new Map(),
      chip: null, requestedSig: null, loading: null, dirty: false
    };
  }

  // Right after navigating, LinkedIn can briefly show the previous person's
  // Experience list. Remember its signature and ignore it for a few seconds.
  let stale = null; // { sig, until }

  function teardown() {
    if (state?.entries.length) stale = { sig: state.entries.map(e => e.key).join("||"), until: Date.now() + 5000 };
    if (state) {
      for (const p of state.pills.values()) p.host.remove();
      state.chip?.host.remove();
    }
    document.querySelectorAll(HOST_SEL).forEach(h => { if (h.parentElement !== document.documentElement) h.remove(); });
    UI.hover.hide(0);
    state = null;
  }

  async function send(msg) {
    try {
      return await chrome.runtime.sendMessage(msg);
    } catch {
      return { ok: false, error: { code: "API", message: "SalaryLens was updated. Reload this page." } };
    }
  }

  // ---------- rendering ----------

  function place(host, el) {
    if (host.isConnected && (host.parentElement === el || host.previousElementSibling === el)) return;
    if (!el.isConnected) return;
    if (getComputedStyle(el).display.startsWith("inline")) el.insertAdjacentElement("afterend", host);
    else el.append(host);
  }

  function paintPill(pill, entry) {
    const est = state.results.get(entry.key);
    const err = state.errors.get(entry.key);
    if (est) pill.result(est, entry);
    else if (err) pill.error(err, () => request(true));
    else pill.loading();
  }

  function currentRole() {
    if (!state) return null;
    for (const e of state.entries) {
      const est = state.results.get(e.key);
      if (e.end === "present" && est && est.kind !== "freelance" && est.kind !== "volunteer") return { entry: e, est };
    }
    return null;
  }

  function paintChip() {
    if (!isMainProfile()) return;
    const h1 = findNameEl();
    if (!h1) return;
    if (!state.chip) state.chip = UI.createChip();
    const chip = state.chip;
    const cur = currentRole();
    const settled = state.entries.length && state.entries.every(e => state.results.has(e.key) || state.errors.has(e.key));
    if (cur) chip.result(cur.est, cur.entry);
    else if (settled) { chip.host.remove(); return; }
    else chip.loading();
    if (!chip.host.isConnected) {
      let anchor = h1;
      while (anchor.parentElement && anchor.parentElement !== document.body &&
        (anchor.parentElement.tagName === "A" || getComputedStyle(anchor.parentElement).display.startsWith("inline"))) {
        anchor = anchor.parentElement;
      }
      anchor.insertAdjacentElement("afterend", chip.host);
    }
  }

  function paintAll() {
    if (!state) return;
    for (const e of state.entries) {
      let pill = state.pills.get(e.key);
      if (!pill) { pill = UI.createPill(); state.pills.set(e.key, pill); }
      paintPill(pill, e);
      place(pill.host, e.titleEl);
    }
    paintChip();
  }

  // ---------- scanning and requesting ----------

  function scan() {
    if (!active()) return;
    const slug = slugOf();
    if (!state || state.slug !== slug) { teardown(); state = freshState(slug); }
    const section = findExperienceSection();
    if (!section) return;
    const entries = parseExperience(section);
    if (!entries.length) return;

    const sig = entries.map(e => e.key).join("||");
    if (stale && sig === stale.sig && Date.now() < stale.until) { setTimeout(scheduleScan, 800); return; }

    // Keep DOM refs fresh; LinkedIn re-renders often.
    state.entries = entries;
    const missing = entries.some(e => !state.results.has(e.key) && !state.errors.has(e.key));
    paintAll();
    if (missing && sig !== state.requestedSig) {
      if (state.loading) { state.dirty = true; return; }
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => request(false), 800); // let lazy content settle
    }
  }

  // Roles go to the AI in small groups sent together: each pill fills in as
  // soon as its group returns, instead of waiting for one long answer.
  const BATCH = 3;

  function request(force) {
    if (!state || !state.entries.length) return Promise.resolve();
    if (state.loading && !force) return state.loading;
    const s = state;
    const entries = s.entries;
    s.requestedSig = entries.map(e => e.key).join("||");
    for (const e of entries) {
      if (force || !s.results.has(e.key)) { s.errors.delete(e.key); if (force) s.results.delete(e.key); }
    }
    paintAll();

    const todo = entries.filter(e => !s.results.has(e.key));
    const groups = [];
    for (let i = 0; i < todo.length; i += BATCH) groups.push(todo.slice(i, i + BATCH));
    const meta = profileMeta();

    const runGroup = group => send({
      type: "SL_ESTIMATE_PROFILE", profileKey: s.slug, profile: meta,
      entries: group.map(({ titleEl, startP, endP, ...rest }) => rest), force: !!force,
      career: entries.map(e => ({ title: e.title, company: e.company, dates: e.dates }))
    }).then(res => {
      if (state !== s) return;
      if (!res?.ok) {
        const err = res?.error || { code: "API", message: "Could not get an estimate." };
        for (const e of group) if (!s.results.has(e.key)) s.errors.set(e.key, err);
      } else {
        for (const e of group) {
          const est = res.data.byKey?.[e.key];
          if (est) { s.results.set(e.key, est); s.errors.delete(e.key); }
          else if (!s.results.has(e.key)) s.errors.set(e.key, { code: "MISSING", message: "The AI did not return an estimate for this role." });
        }
      }
      paintAll();
    });

    s.loading = Promise.all(groups.map(runGroup))
      .finally(() => {
        if (state !== s) return;
        s.loading = null;
        paintAll();
        if (s.dirty) { s.dirty = false; scan(); }
      });
    return s.loading;
  }

  function scheduleScan() {
    if (scanTimer || !active()) return;
    scanTimer = setTimeout(() => { scanTimer = 0; scan(); }, 450);
  }

  function onUrlChange() {
    if (location.href === lastHref) return;
    lastHref = location.href;
    const slug = slugOf();
    if (!slug || (state && state.slug !== slug)) {
      teardown();
      manual = false;
    }
    if (slug && state && state.slug === slug) {
      // Same person, different sub-page (e.g. /details/experience/): rescan.
      state.requestedSig = null;
    }
    scheduleScan();
  }

  new MutationObserver(muts => {
    if (!active()) return;
    // Ignore mutations caused only by our own UI.
    for (const m of muts) {
      const t = m.target;
      if (t.nodeType === 1 && t.closest?.(HOST_SEL)) continue;
      if ([...m.addedNodes].every(n => n.nodeType === 1 && n.matches?.(HOST_SEL))) continue;
      scheduleScan();
      return;
    }
  }).observe(document.documentElement, { childList: true, subtree: true });

  setInterval(onUrlChange, 600);
  window.addEventListener("popstate", onUrlChange);

  // ---------- settings ----------

  async function loadFlags() {
    const res = await send({ type: "SL_GET_FLAGS" });
    const next = !!res?.ok && res.data.autoLinkedIn;
    if (next === enabled) return;
    enabled = next;
    if (active()) scheduleScan(); else if (!manual) teardown();
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && ("autoLinkedIn" in changes || "geminiKey" in changes || "claudeKey" in changes || "provider" in changes)) {
      if (state && [...state.errors.values()].some(e => e.code === "NO_KEY" || e.code === "AUTH")) {
        state.errors.clear();
        state.requestedSig = null;
      }
      loadFlags();
      scheduleScan();
    }
  });
  loadFlags();

  // ---------- popup bridge ----------

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type !== "SL_PAGE_CONTEXT" || !isProfile()) return false;
    if (msg.activate && !enabled) manual = true;
    scan();
    if (state?.entries.length && !state.loading) {
      if (msg.retry && state.errors.size) request(true);
      else if (state.entries.some(e => !state.results.has(e.key) && !state.errors.has(e.key))) request(false);
    }
    const cur = currentRole();
    const firstErr = state ? [...state.errors.values()][0] : null;
    sendResponse({
      kind: "profile",
      found: !!state?.entries.length,
      roles: state?.entries.length || 0,
      estimated: state ? state.results.size : 0,
      failed: state ? state.errors.size : 0,
      pending: !!state?.loading,
      hasCurrent: !!state?.entries.some(e => e.end === "present"),
      current: cur ? { title: cur.entry.title, company: cur.entry.company, location: cur.entry.location, est: cur.est } : null,
      error: firstErr
    });
    return false;
  });
})();
