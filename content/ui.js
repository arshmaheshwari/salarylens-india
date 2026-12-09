// SalaryLens India: injected UI. Everything renders inside Shadow DOM so the
// host page's CSS cannot reach it and ours cannot leak out.
// Classic script: exposes globalThis.SLUI.
(() => {
  if (globalThis.SLUI) return;
  const F = globalThis.SLFormat;

  const HOST_ATTR = "data-salarylens-host";
  const hosts = new Set();

  // ---------- theme ----------

  function parseRgb(c) {
    const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/.exec(c || "");
    if (!m) return null;
    const a = m[4] == null ? 1 : +m[4];
    return a < 0.5 ? null : [+m[1], +m[2], +m[3]];
  }

  function detectDark() {
    const html = document.documentElement;
    const cls = `${html.className} ${document.body?.className || ""}`;
    if (/\btheme--dark\b|\bdark-theme\b|\bdark\b/.test(cls) || html.dataset.theme === "dark" ||
        html.getAttribute("data-color-mode") === "dark") return true;
    if (/\btheme--light\b|\blight-theme\b/.test(cls)) return false;
    for (const el of [document.body, html, document.querySelector("main")]) {
      if (!el) continue;
      const rgb = parseRgb(getComputedStyle(el).backgroundColor);
      if (rgb) {
        const [r, g, b] = rgb.map(v => v / 255);
        return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.4;
      }
    }
    // No background set anywhere: the page is white unless it opts into dark.
    const scheme = getComputedStyle(html).colorScheme || "";
    return /dark/.test(scheme) && !/light/.test(scheme) ||
      (/dark/.test(scheme) && matchMedia("(prefers-color-scheme: dark)").matches);
  }

  let dark = false;
  function applyTheme() {
    dark = detectDark();
    for (const h of hosts) h.dataset.theme = dark ? "dark" : "light";
  }
  let themeTimer = 0;
  const scheduleTheme = () => { clearTimeout(themeTimer); themeTimer = setTimeout(applyTheme, 120); };
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", scheduleTheme);
  const themeObserver = new MutationObserver(scheduleTheme);
  const watchTheme = () => {
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style", "data-theme", "data-color-mode"] });
    if (document.body) themeObserver.observe(document.body, { attributes: true, attributeFilter: ["class", "style"] });
  };
  watchTheme();
  dark = detectDark();

  // ---------- styles ----------

  const SPRING = "cubic-bezier(0.2, 0.9, 0.25, 1.15)";
  const BASE_CSS = `
:host {
  all: initial;
  --sl-accent: #0F7B5F;
  --sl-accent-2: #17A37E;
  --sl-accent-soft: rgba(15,123,95,0.08);
  --sl-accent-soft-hover: rgba(15,123,95,0.14);
  --sl-accent-line: rgba(15,123,95,0.16);
  --sl-text: #1d1d1f;
  --sl-text-2: #6e6e73;
  --sl-text-3: #98989d;
  --sl-glass: rgba(255,255,255,0.86);
  --sl-group: rgba(118,118,128,0.08);
  --sl-line: rgba(60,60,67,0.12);
  --sl-track: rgba(118,118,128,0.14);
  --sl-skel-a: rgba(118,118,128,0.08);
  --sl-skel-b: rgba(118,118,128,0.18);
  --sl-shadow: 0 0 0 0.5px rgba(0,0,0,0.08), 0 2px 6px rgba(0,0,0,0.05), 0 18px 48px rgba(0,0,0,0.16);
  --sl-bad: #D0342C;
  --sl-bad-soft: rgba(208,52,44,0.08);
  --sl-bad-soft-hover: rgba(208,52,44,0.14);
  --sl-bad-line: rgba(208,52,44,0.18);
  --sl-font: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  --sl-display: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
}
:host([data-theme="dark"]) {
  --sl-accent: #34D3A0;
  --sl-accent-2: #5EE3B8;
  --sl-accent-soft: rgba(52,211,160,0.12);
  --sl-accent-soft-hover: rgba(52,211,160,0.2);
  --sl-accent-line: rgba(52,211,160,0.22);
  --sl-text: #f5f5f7;
  --sl-text-2: #aeaeb2;
  --sl-text-3: #7c7c80;
  --sl-glass: rgba(36,36,38,0.84);
  --sl-group: rgba(118,118,128,0.2);
  --sl-line: rgba(84,84,88,0.5);
  --sl-track: rgba(118,118,128,0.28);
  --sl-skel-a: rgba(118,118,128,0.16);
  --sl-skel-b: rgba(118,118,128,0.3);
  --sl-shadow: 0 0 0 0.5px rgba(255,255,255,0.1), 0 2px 6px rgba(0,0,0,0.3), 0 18px 48px rgba(0,0,0,0.55);
  --sl-bad: #FF6B5E;
  --sl-bad-soft: rgba(255,107,94,0.13);
  --sl-bad-soft-hover: rgba(255,107,94,0.2);
  --sl-bad-line: rgba(255,107,94,0.25);
}
*, *::before, *::after { box-sizing: border-box; }
`;

  const PILL_CSS = BASE_CSS + `
:host { display: inline-flex; vertical-align: middle; margin-left: 8px; line-height: 1; }
.pill {
  display: inline-flex; align-items: center; gap: 5px;
  height: 22px; padding: 0 9px 0 8px; border-radius: 999px;
  font: 590 11.5px/1 var(--sl-font); letter-spacing: -0.01em;
  font-variant-numeric: tabular-nums; white-space: nowrap;
  color: var(--sl-accent); background: var(--sl-accent-soft);
  box-shadow: inset 0 0 0 0.5px var(--sl-accent-line);
  cursor: default; user-select: none; -webkit-font-smoothing: antialiased;
  transition: background-color 180ms ease, transform 180ms ${SPRING}, box-shadow 180ms ease;
}
.pill::before {
  content: ""; width: 6px; height: 6px; border-radius: 50%; flex: none;
  background: currentColor; opacity: 0.85;
}
.pill:hover { background: var(--sl-accent-soft-hover); transform: translateY(-1px); }
.pill:focus-visible { outline: 2px solid var(--sl-accent); outline-offset: 2px; }
.pill.in { animation: sl-pop 420ms ${SPRING} both; }
@keyframes sl-pop { 0% { opacity: 0; transform: scale(0.86); filter: blur(2px); } 60% { filter: blur(0); } 100% { opacity: 1; transform: none; } }
.pill.muted { color: var(--sl-text-2); background: var(--sl-track); box-shadow: none; }
.pill.bad { color: var(--sl-bad); background: var(--sl-bad-soft); box-shadow: inset 0 0 0 0.5px var(--sl-bad-line); }
.pill.bad:hover { background: var(--sl-bad-soft-hover); }
.pill.bad::before, .pill.muted::before { display: none; }
.pill.action { cursor: pointer; }
.pill .lead { color: var(--sl-text-2); font-weight: 500; }
.skeleton {
  width: 78px; color: transparent; box-shadow: none;
  background: linear-gradient(90deg, var(--sl-skel-a) 0%, var(--sl-skel-b) 50%, var(--sl-skel-a) 100%);
  background-size: 200% 100%; animation: sl-shimmer 1.4s ease-in-out infinite;
}
.skeleton::before { display: none; }
@keyframes sl-shimmer { from { background-position: 100% 0; } to { background-position: -100% 0; } }
@media (prefers-reduced-motion: reduce) { .skeleton, .pill.in { animation: none; } .pill:hover { transform: none; } }
`;

  const CARD_CSS = BASE_CSS + `
.card {
  width: 300px; max-width: calc(100vw - 24px);
  padding: 16px; border-radius: 18px;
  background: var(--sl-glass); color: var(--sl-text);
  -webkit-backdrop-filter: saturate(180%) blur(24px); backdrop-filter: saturate(180%) blur(24px);
  box-shadow: var(--sl-shadow);
  font: 400 12.5px/1.45 var(--sl-font); -webkit-font-smoothing: antialiased;
  font-variant-numeric: tabular-nums;
}
.head { display: flex; align-items: flex-start; gap: 8px; }
.head-text { min-width: 0; flex: 1; }
.title { font-weight: 600; font-size: 13px; letter-spacing: -0.015em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sub { color: var(--sl-text-2); font-size: 11.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 2px; }
.eyebrow { font-size: 11px; font-weight: 500; color: var(--sl-text-2); letter-spacing: -0.005em; }
.hero { margin: 14px 0 0; }
.big { display: block; font: 700 30px/1.05 var(--sl-display); letter-spacing: -0.035em; }
.range { display: block; color: var(--sl-text-2); font-size: 12px; margin-top: 4px; }
.bar { position: relative; height: 5px; border-radius: 99px; background: var(--sl-track); margin: 12px 0 0; }
.bar-fill { position: absolute; top: 0; bottom: 0; border-radius: 99px; background: linear-gradient(90deg, var(--sl-accent), var(--sl-accent-2));
  transform-origin: left center; animation: sl-grow 520ms ${SPRING} both; }
@keyframes sl-grow { from { transform: scaleX(0.2); opacity: 0.4; } to { transform: none; opacity: 1; } }
.bar-mid { position: absolute; top: -4px; width: 13px; height: 13px; margin-left: -6.5px; border-radius: 50%; background: #fff;
  box-shadow: 0 0 0 0.5px rgba(0,0,0,0.15), 0 1px 4px rgba(0,0,0,0.22); }
.rows { margin-top: 14px; padding: 0 12px; border-radius: 12px; background: var(--sl-group); }
.row { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 8px 0; }
.row + .row { box-shadow: inset 0 0.5px 0 var(--sl-line); }
.row .k { color: var(--sl-text-2); }
.row .v { font-weight: 590; text-align: right; }
.dots { display: inline-flex; gap: 3px; margin-right: 6px; vertical-align: 1px; }
.dots i { width: 5px; height: 5px; border-radius: 50%; background: var(--sl-track); }
.dots i.on { background: var(--sl-accent); }
.stated { margin-top: 12px; padding: 8px 10px; border-radius: 10px; background: var(--sl-accent-soft); font-size: 11.5px; }
.stated b { font-weight: 600; }
.reason { margin-top: 12px; color: var(--sl-text); font-size: 12px; }
.note { margin-top: 10px; color: var(--sl-text-2); }
.links { display: flex; gap: 6px; margin-top: 12px; }
.links a {
  flex: 1; text-align: center; padding: 6px 0; border-radius: 99px; background: var(--sl-group);
  color: var(--sl-text); text-decoration: none; font-size: 11px; font-weight: 500;
  transition: background-color 150ms ease, color 150ms ease;
}
.links a:hover { background: var(--sl-accent-soft-hover); color: var(--sl-accent); }
.foot { margin-top: 10px; color: var(--sl-text-3); font-size: 10.5px; line-height: 1.35; text-align: center; }
.btn {
  appearance: none; border: 0; cursor: pointer; font: 590 12px/1 var(--sl-font);
  padding: 8px 14px; border-radius: 99px; color: #fff; background: var(--sl-accent);
  transition: filter 150ms ease, transform 150ms ease;
}
:host([data-theme="dark"]) .btn { color: #062a1e; }
.btn:hover { filter: brightness(1.08); }
.btn:active { transform: scale(0.97); }
.err { margin-top: 8px; color: var(--sl-text-2); }
.icon-btn {
  appearance: none; border: 0; background: var(--sl-group); color: var(--sl-text-2); cursor: pointer;
  width: 22px; height: 22px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; flex: none;
  transition: background-color 150ms ease, color 150ms ease;
}
.icon-btn:hover { background: var(--sl-track); color: var(--sl-text); }
.logo {
  width: 20px; height: 20px; border-radius: 6px; background: #0F7B5F; color: #fff; flex: none;
  display: inline-flex; align-items: center; justify-content: center; font-size: 11.5px; font-weight: 600;
}
.skel { border-radius: 6px; background: linear-gradient(90deg, var(--sl-skel-a) 0%, var(--sl-skel-b) 50%, var(--sl-skel-a) 100%); background-size: 200% 100%; animation: sl-shimmer 1.4s ease-in-out infinite; }
@keyframes sl-shimmer { from { background-position: 100% 0; } to { background-position: -100% 0; } }
@media (prefers-reduced-motion: reduce) { .skel, .bar-fill { animation: none; } }
`;

  // Big numbers count up to their value when a card opens.
  const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  function countUp(root) {
    if (reduceMotion()) return;
    for (const el of root.querySelectorAll("[data-count]")) {
      const end = +el.dataset.count, fmt = el.dataset.fmt;
      if (!(end > 0)) continue;
      const from = end * 0.72, t0 = performance.now(), dur = 520;
      const paint = v => { el.textContent = fmt === "stipend" ? `${F.rupees(Math.round(v / 100) * 100)}/mo` : F.ctc(Math.round(v * 10) / 10); };
      const step = now => {
        const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
        paint(from + (end - from) * e);
        if (k < 1) requestAnimationFrame(step); else paint(end);
      };
      requestAnimationFrame(step);
    }
  }

  // ---------- tiny DOM helper ----------

  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v == null || v === false) continue;
        if (k === "class") el.className = v;
        else if (k === "style") el.style.cssText = v;
        else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? "" : v);
      }
    }
    for (const c of children.flat()) {
      if (c == null || c === false) continue;
      el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return el;
  }

  function makeHost(tag, css) {
    const host = document.createElement(tag);
    host.setAttribute(HOST_ATTR, "");
    host.dataset.theme = dark ? "dark" : "light";
    const root = host.attachShadow({ mode: "open" });
    root.append(h("style", null, css));
    hosts.add(host);
    return { host, root };
  }

  function closeIcon() {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("width", "12"); svg.setAttribute("height", "12"); svg.setAttribute("viewBox", "0 0 12 12");
    const p = document.createElementNS(ns, "path");
    p.setAttribute("d", "M3 3l6 6M9 3l-6 6");
    p.setAttribute("stroke", "currentColor"); p.setAttribute("stroke-width", "1.5"); p.setAttribute("stroke-linecap", "round");
    svg.append(p);
    return svg;
  }

  // ---------- card content ----------

  function confidence(c) {
    const n = c === "high" ? 3 : c === "medium" ? 2 : 1;
    return h("span", null,
      h("span", { class: "dots", "aria-hidden": "true" }, [1, 2, 3].map(i => h("i", { class: i <= n ? "on" : "" }))),
      F.confidenceLabel(c));
  }

  function rangeBar(r) {
    if (!r || !(r.high > 0)) return null;
    const max = r.high * 1.3;
    const left = (r.low / max) * 100, width = Math.max(((r.high - r.low) / max) * 100, 2), mid = (r.mid / max) * 100;
    return h("div", { class: "bar", "aria-hidden": "true" },
      h("div", { class: "bar-fill", style: `left:${left}%;width:${width}%` }),
      h("div", { class: "bar-mid", style: `left:${mid}%` }));
  }

  function links(role, company) {
    return h("div", { class: "links" },
      F.searchLinks(role, company).map(l => h("a", { href: l.href, target: "_blank", rel: "noopener noreferrer" }, l.label)));
  }

  const KIND_LABEL = { internship: "Internship", part_time: "Part-time", contract: "Contract", freelance: "Freelance", volunteer: "Volunteer" };

  /** Body of a hover card for one LinkedIn role. */
  function roleCardBody(est, entry) {
    const title = entry?.title || est.title || "Role";
    const company = entry?.company || est.company;
    const sub = [company, est.yearBasis ? `${est.yearBasis} market` : null, KIND_LABEL[est.kind]].filter(Boolean).join(" · ");
    const head = h("div", { class: "head" }, h("div", { class: "head-text" },
      h("div", { class: "title", title }, title), sub ? h("div", { class: "sub", title: sub }, sub) : null));

    if (est.kind === "freelance" || est.kind === "volunteer") {
      return [head,
        h("div", { class: "hero" }, h("span", { class: "big" }, "Varies")),
        h("div", { class: "note" }, est.note || "Freelance and self-employed income depends on clients and volume, so a salary estimate is not meaningful."),
        h("div", { class: "foot" }, "AI estimate, not actual pay.")];
    }

    const isIntern = est.kind === "internship";
    const r = isIntern ? est.stipend : est.ctc;
    const today = isIntern ? est.todayStipend : est.todayCtc;
    const big = isIntern ? `${F.rupees(r?.mid)}/mo` : F.ctc(r?.mid);
    const rangeText = isIntern ? `Range ${F.stipendRange(r)}` : `Range ${F.ctcRange(r)}`;
    const sameAsNow = today && r && Math.abs(today.mid - r.mid) / Math.max(r.mid, 1) < 0.03;

    return [
      head,
      h("div", { class: "hero" },
        h("span", { class: "eyebrow" }, isIntern ? "Estimated stipend" : "Estimated CTC"),
        h("span", { class: "big", "data-count": r?.mid, "data-fmt": isIntern ? "stipend" : "ctc" }, big),
        h("span", { class: "range" }, rangeText)),
      rangeBar(r),
      h("div", { class: "rows" },
        est.inHand != null ? h("div", { class: "row" },
          h("span", { class: "k" }, isIntern ? "Monthly stipend" : "In-hand / month"),
          h("span", { class: "v" }, F.rupees(est.inHand))) : null,
        today ? h("div", { class: "row" },
          h("span", { class: "k" }, "Same role today"),
          h("span", { class: "v" }, sameAsNow ? "About the same" : isIntern ? F.stipendRange(today) : F.ctcRange(today))) : null,
        h("div", { class: "row" }, h("span", { class: "k" }, "Confidence"), h("span", { class: "v" }, confidence(est.confidence)))),
      est.reasoning ? h("div", { class: "reason" }, est.reasoning) : null,
      links(title, company),
      h("div", { class: "foot" }, isIntern
        ? "AI estimate, not actual pay."
        : "AI estimate, not actual pay. In-hand assumes PF and new-regime tax.",
        est.model ? ` Answered by ${est.model} (backup model).` : "")
    ];
  }

  function errorCardBody(title, err, onRetry, onSettings) {
    const needsKey = err?.code === "NO_KEY" || err?.code === "AUTH" || err?.code === "MODEL";
    return [
      h("div", { class: "head" }, h("div", { class: "head-text" }, h("div", { class: "title" }, title || "Estimate unavailable"))),
      h("div", { class: "err" }, err?.message || "Could not get an estimate."),
      h("div", { style: "margin-top:10px;display:flex;gap:6px" },
        needsKey ? h("button", { class: "btn", onclick: onSettings }, "Open settings")
          : onRetry ? h("button", { class: "btn", onclick: onRetry }, "Try again") : null)
    ];
  }

  // ---------- hover card (one shared overlay) ----------

  const hover = (() => {
    let layer = null, card = null, hideTimer = 0, current = null;

    function ensure() {
      if (layer?.host.isConnected) return;
      layer = makeHost("div", CARD_CSS + `
:host { position: fixed; inset: 0 auto auto 0; z-index: 2147483646; pointer-events: none; }
.wrap { position: fixed; pointer-events: auto; opacity: 0; transform: scale(0.94) translateY(-4px); transform-origin: top left;
  transition: opacity 180ms ease-out, transform 320ms ${SPRING}; }
.wrap.up { transform-origin: bottom left; transform: scale(0.94) translateY(4px); }
.wrap.open { opacity: 1; transform: none; }
@media (prefers-reduced-motion: reduce) { .wrap { transition: opacity 100ms linear; transform: none !important; } }
`);
      card = h("div", { class: "wrap", role: "tooltip" });
      card.addEventListener("mouseenter", () => clearTimeout(hideTimer));
      card.addEventListener("mouseleave", () => hide());
      layer.root.append(card);
      document.documentElement.append(layer.host);
    }

    function place(anchor) {
      const r = anchor.getBoundingClientRect();
      const cw = card.offsetWidth, ch = card.offsetHeight;
      const vw = window.innerWidth, vh = window.innerHeight;
      let left = Math.min(Math.max(8, r.left), vw - cw - 8);
      let top = r.bottom + 8;
      const up = top + ch > vh - 8 && r.top - ch - 8 > 8;
      if (up) top = r.top - ch - 8;
      card.classList.toggle("up", up);
      card.style.left = `${left}px`;
      card.style.top = `${top}px`;
    }

    function show(anchor, buildBody) {
      ensure();
      clearTimeout(hideTimer);
      layer.host.dataset.theme = dark ? "dark" : "light";
      card.replaceChildren(h("div", { class: "card" }, buildBody()));
      current = anchor;
      card.classList.remove("open");
      card.style.visibility = "hidden";
      requestAnimationFrame(() => {
        if (current !== anchor) return;
        place(anchor);
        card.style.visibility = "";
        requestAnimationFrame(() => { card.classList.add("open"); countUp(card); });
      });
    }

    function hide(delay = 160) {
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => {
        if (!card) return;
        card.classList.remove("open");
        current = null;
        setTimeout(() => { if (!current && card) card.replaceChildren(); }, 160);
      }, delay);
    }

    function refresh(anchor, buildBody) {
      if (current === anchor) show(anchor, buildBody);
    }

    window.addEventListener("scroll", () => { if (current) hide(0); }, { passive: true, capture: true });
    return { show, hide, refresh, isFor: a => current === a };
  })();

  // ---------- pill ----------

  /**
   * An inline pill that sits next to a job title.
   * @returns {{host: HTMLElement, loading(): void, result(est, entry): void, error(err, onRetry): void}}
   */
  function createPill() {
    const { host, root } = makeHost("span", PILL_CSS);
    const pill = h("span", { class: "pill skeleton", "aria-label": "Loading salary estimate" }, "₹00–00 LPA");
    root.append(pill);
    let body = null;
    let onClick = null;

    const open = () => { if (body) hover.show(pill, body); };
    pill.addEventListener("mouseenter", open);
    pill.addEventListener("focus", open);
    pill.addEventListener("mouseleave", () => hover.hide());
    pill.addEventListener("blur", () => hover.hide());
    // Pills can sit inside LinkedIn links: never let a click navigate.
    host.addEventListener("click", e => {
      e.preventDefault();
      e.stopPropagation();
      if (onClick) onClick();
    });

    let shown = null; // what is currently painted, to skip no-op repaints
    return {
      host,
      loading() {
        if (shown === "loading") return;
        shown = "loading";
        pill.className = "pill skeleton";
        pill.textContent = "₹00–00 LPA";
        pill.setAttribute("aria-label", "Loading salary estimate");
        pill.removeAttribute("tabindex");
        body = null; onClick = null;
      },
      result(est, entry) {
        if (shown === est) return;
        shown = est;
        const label = F.pillLabel(est);
        const fresh = pill.classList.contains("skeleton") || pill.classList.contains("bad");
        pill.className = fresh ? "pill in" : "pill";
        pill.textContent = label;
        pill.setAttribute("tabindex", "0");
        pill.setAttribute("aria-label", `Estimated pay ${label}`);
        body = () => roleCardBody(est, entry);
        onClick = null;
        hover.refresh(pill, body);
      },
      error(err, onRetry) {
        if (shown === err) return;
        shown = err;
        const needsKey = err?.code === "NO_KEY";
        pill.className = needsKey ? "pill muted action" : "pill bad action";
        pill.textContent = needsKey ? "₹ Add key" : "Not available";
        pill.setAttribute("tabindex", "0");
        pill.setAttribute("aria-label", err?.message || "Estimate unavailable");
        const openSettings = () => chrome.runtime.sendMessage({ type: "SL_OPEN_OPTIONS" });
        body = () => errorCardBody(needsKey ? "Add an API key" : "Salary not available", err, onRetry && (() => { hover.hide(0); onRetry(); }), openSettings);
        onClick = needsKey ? openSettings : onRetry || null;
        hover.refresh(pill, body);
      }
    };
  }

  /** Summary chip for the top of a profile, e.g. "Current CTC  ₹28–34 LPA". */
  function createChip() {
    const { host, root } = makeHost("span", PILL_CSS + `
:host { display: inline-flex; margin: 6px 0 0 0; }
.pill { height: 26px; padding: 0 12px 0 10px; font-size: 12.5px; gap: 6px; }
`);
    host.style.display = "inline-flex";
    const pill = h("span", { class: "pill skeleton" }, "Current CTC ₹00–00 LPA");
    root.append(pill);
    let body = null;
    pill.addEventListener("mouseenter", () => body && hover.show(pill, body));
    pill.addEventListener("mouseleave", () => hover.hide());
    host.addEventListener("click", e => { e.preventDefault(); e.stopPropagation(); });
    let shown = null;
    return {
      host,
      loading() {
        if (shown === "loading") return;
        shown = "loading";
        pill.className = "pill skeleton"; pill.textContent = "Current CTC ₹00–00 LPA"; body = null;
      },
      result(est, entry) {
        if (shown === est) return;
        shown = est;
        pill.className = "pill";
        pill.replaceChildren(
          h("span", { class: "lead" }, est.kind === "internship" ? "Current stipend" : "Current CTC"),
          F.pillLabel(est));
        body = () => roleCardBody(est, entry);
        hover.refresh(pill, body);
      },
    };
  }

  // ---------- floating job card ----------

  function createFloatingCard() {
    const { host, root } = makeHost("div", CARD_CSS + PILL_CSS.replace(BASE_CSS, "") + `
:host { position: fixed; right: 20px; bottom: 20px; z-index: 2147483645; display: block; margin: 0; }
.panel { animation: sl-in 380ms ${SPRING} both; transform-origin: bottom right; }
@keyframes sl-in { from { opacity: 0; transform: scale(0.92) translateY(8px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .panel { animation: none; } }
.mini { box-shadow: var(--sl-shadow); height: 32px; padding: 0 14px 0 8px; font-size: 12.5px; cursor: pointer; border: 0;
  background: var(--sl-glass); -webkit-backdrop-filter: saturate(180%) blur(24px); backdrop-filter: saturate(180%) blur(24px); }
.mini::before { display: none; }
.mini:hover { background: var(--sl-glass); color: var(--sl-text); }
.mini .logo { width: 16px; height: 16px; font-size: 10px; border-radius: 4px; margin-right: 2px; }
.top { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
.top .eyebrow { flex: 1; }
`);
    let minimized = false;
    let state = { kind: "loading" };
    let onRetry = null;

    function header() {
      return h("div", { class: "top" },
        h("span", { class: "logo", "aria-hidden": "true" }, "₹"),
        h("span", { class: "eyebrow" }, "Estimated CTC"),
        h("button", { class: "icon-btn", title: "Minimise", "aria-label": "Minimise", onclick: () => { minimized = true; render(); } }, closeIcon()));
    }

    function body() {
      if (state.kind === "loading") {
        return [header(),
          h("div", { class: "skel", style: "height:12px;width:70%" }),
          h("div", { class: "skel", style: "height:26px;width:45%;margin-top:14px" }),
          h("div", { class: "skel", style: "height:4px;width:100%;margin-top:12px" }),
          h("div", { class: "skel", style: "height:10px;width:85%;margin-top:14px" })];
      }
      if (state.kind === "error") {
        return [header(), ...errorCardBody(state.title, state.error, onRetry, () => chrome.runtime.sendMessage({ type: "SL_OPEN_OPTIONS" })).slice(1)];
      }
      const j = state.result;
      const isIntern = j.kind === "internship";
      const r = isIntern ? j.stipend : j.ctc;
      const sub = [j.company, j.location, j.experience ? `${j.experience} yrs` : null].filter(Boolean).join(" · ");
      return [
        header(),
        h("div", { class: "title", title: j.role }, j.role),
        sub ? h("div", { class: "sub", title: sub }, sub) : null,
        j.kind === "freelance"
          ? h("div", { class: "hero" }, h("span", { class: "big" }, "Varies"))
          : h("div", { class: "hero" },
            h("span", { class: "big", "data-count": r?.mid, "data-fmt": isIntern ? "stipend" : "ctc" }, isIntern ? `${F.rupees(r?.mid)}/mo` : F.ctc(r?.mid)),
            h("span", { class: "range" }, isIntern ? F.stipendRange(r) : F.ctcRange(r))),
        rangeBar(r),
        j.statedSalary ? h("div", { class: "stated" }, h("b", null, "Stated on post: "), j.statedSalary) : null,
        h("div", { class: "rows" },
          j.inHand != null ? h("div", { class: "row" }, h("span", { class: "k" }, isIntern ? "Monthly stipend" : "In-hand / month"), h("span", { class: "v" }, F.rupees(j.inHand))) : null,
          h("div", { class: "row" }, h("span", { class: "k" }, "Confidence"), h("span", { class: "v" }, confidence(j.confidence)))),
        j.reasoning ? h("div", { class: "reason" }, j.reasoning) : null,
        links(j.role, j.company),
        h("div", { class: "foot" }, "AI estimate, not actual pay. Page text is sent to your chosen AI provider.",
          j.model ? ` Answered by ${j.model} (backup model).` : "")
      ];
    }

    function render() {
      host.dataset.theme = dark ? "dark" : "light";
      const style = root.querySelector("style");
      root.replaceChildren(style);
      if (minimized) {
        const label = state.kind === "result" ? F.pillLabel(state.result)
          : state.kind === "loading" ? "Estimating…" : "Estimate";
        root.append(h("button", { class: "pill mini", "aria-label": "Show salary estimate", onclick: () => { minimized = false; render(); } },
          h("span", { class: "logo", "aria-hidden": "true" }, "₹"), label));
      } else {
        root.append(h("div", { class: "card panel", role: "dialog", "aria-label": "SalaryLens estimate" }, body()));
        if (state.kind === "result") countUp(root);
      }
    }

    render();
    return {
      host,
      loading() { state = { kind: "loading" }; render(); },
      result(result) { state = { kind: "result", result }; render(); },
      error(error, retry, title) { state = { kind: "error", error, title }; onRetry = retry; render(); },
      remove() { host.remove(); hosts.delete(host); }
    };
  }

  globalThis.SLUI = { HOST_ATTR, createPill, createChip, createFloatingCard, applyTheme: scheduleTheme, hover };
})();
