// Formatting helpers shared by content scripts and the popup.
// Classic script: exposes globalThis.SLFormat.
(() => {
  if (globalThis.SLFormat) return;

  /** 14 -> "14", 3.5 -> "3.5", 0.8 -> "0.8" */
  function lakhNum(n) {
    if (n >= 10) return String(Math.round(n));
    return (Math.round(n * 10) / 10).toFixed(1).replace(/\.0$/, "");
  }

  function crNum(n) {
    const c = n / 100;
    return (Math.round(c * 100) / 100).toFixed(2).replace(/\.?0+$/, "");
  }

  /** {low,high} in LPA -> "₹14–18 LPA" or "₹1.2–1.5 Cr" */
  function ctcRange(r) {
    if (!r) return "—";
    if (r.high >= 100) {
      const lo = crNum(r.low), hi = crNum(r.high);
      return lo === hi ? `₹${hi} Cr` : `₹${lo}–${hi} Cr`;
    }
    const lo = lakhNum(r.low), hi = lakhNum(r.high);
    return lo === hi ? `₹${hi} LPA` : `₹${lo}–${hi} LPA`;
  }

  /** single LPA value -> "₹16 LPA" */
  function ctc(n) {
    if (n == null || !isFinite(n)) return "—";
    return n >= 100 ? `₹${crNum(n)} Cr` : `₹${lakhNum(n)} LPA`;
  }

  /** rupees -> "25k" / "1.2L" */
  function compactRupees(n) {
    if (n >= 100000) return (Math.round(n / 10000) / 10).toFixed(1).replace(/\.0$/, "") + "L";
    if (n >= 1000) return Math.round(n / 1000) + "k";
    return String(Math.round(n));
  }

  /** {low,high} rupees/month -> "₹25–35k/mo" */
  function stipendRange(r) {
    if (!r) return "—";
    if (r.high <= 0) return "Unpaid";
    const lo = compactRupees(r.low), hi = compactRupees(r.high);
    const unit = s => s.replace(/[kL]$/, "");
    const sameUnit = lo.slice(-1) === hi.slice(-1) && /[kL]/.test(hi.slice(-1));
    if (lo === hi) return `₹${hi}/mo`;
    return sameUnit ? `₹${unit(lo)}–${hi}/mo` : `₹${lo}–${hi}/mo`;
  }

  /** rupees -> "₹1,08,400" */
  function rupees(n) {
    if (n == null || !isFinite(n)) return "—";
    return "₹" + Math.round(n).toLocaleString("en-IN");
  }

  /** Short label for a pill. */
  function pillLabel(est) {
    if (!est) return "—";
    if (est.kind === "freelance" || est.kind === "volunteer") return "Varies";
    if (est.kind === "internship") return est.stipend ? stipendRange(est.stipend) : "—";
    return est.ctc ? ctcRange(est.ctc) : "—";
  }

  function confidenceLabel(c) {
    return c === "high" ? "High" : c === "medium" ? "Medium" : "Low";
  }

  function searchLinks(role, company) {
    const q = `${company || ""} ${role || ""} salary`.replace(/\s+/g, " ").trim();
    const g = site => "https://www.google.com/search?q=" + encodeURIComponent(`site:${site} ${q}`);
    return [
      { label: "AmbitionBox", href: g("ambitionbox.com") },
      { label: "Glassdoor", href: g("glassdoor.co.in") },
      { label: "Naukri", href: g("naukri.com") }
    ];
  }

  globalThis.SLFormat = { ctcRange, ctc, stipendRange, rupees, compactRupees, pillLabel, confidenceLabel, searchLinks };
})();
