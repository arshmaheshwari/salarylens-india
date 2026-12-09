import { DEFAULTS, getSettings } from "../src/settings.js";

const $ = id => document.getElementById(id);
const TEXT = ["geminiKey", "geminiModel", "claudeKey", "claudeModel"];
const BOOL = ["autoLinkedIn", "autoJobs"];

function provider() {
  return document.querySelector("input[name=provider]:checked")?.value || "gemini";
}

function syncProvider() {
  const p = provider();
  $("geminiFields").hidden = p !== "gemini";
  $("claudeFields").hidden = p !== "claude";
}

let statusTimer = 0;
function status(text, kind = "") {
  clearTimeout(statusTimer);
  $("status").textContent = text;
  $("status").className = `status ${kind}`;
  if (kind === "ok") statusTimer = setTimeout(() => { $("status").textContent = ""; }, 2500);
}

async function load() {
  const s = await getSettings();
  for (const k of TEXT) $(k).value = s[k] || "";
  for (const k of BOOL) $(k).checked = s[k] !== false;
  const radio = document.querySelector(`input[name=provider][value=${s.provider}]`);
  if (radio) radio.checked = true;
  syncProvider();
}

async function save() {
  const data = { provider: provider() };
  for (const k of TEXT) data[k] = $(k).value.trim();
  for (const k of BOOL) data[k] = $(k).checked;
  if (!data.geminiModel) data.geminiModel = DEFAULTS.geminiModel;
  if (!data.claudeModel) data.claudeModel = DEFAULTS.claudeModel;
  await chrome.storage.local.set(data);
  $("geminiModel").value = data.geminiModel;
  $("claudeModel").value = data.claudeModel;
  status("Saved", "ok");
}

async function test() {
  await save();
  const btn = $("test");
  btn.disabled = true;
  status("Testing…");
  try {
    const res = await chrome.runtime.sendMessage({ type: "SL_TEST" });
    if (res?.ok) {
      const j = res.data.sample;
      const r = j.ctc ? globalThis.SLFormat?.ctcRange?.(j.ctc) || `${j.ctc.low}–${j.ctc.high} LPA` : "an estimate";
      status(`Working (${res.data.seconds}s). Sample: ${r} for a 2-year engineer at Infosys.`, "ok");
      clearTimeout(statusTimer);
    } else {
      status(res?.error?.message || "Test failed.", "bad");
    }
  } catch (e) {
    status(e.message || "Test failed.", "bad");
  } finally {
    btn.disabled = false;
  }
}

async function clearCache() {
  const res = await chrome.runtime.sendMessage({ type: "SL_CLEAR_CACHE" });
  status(res?.ok ? `Cleared ${res.data.removed} cached ${res.data.removed === 1 ? "estimate" : "estimates"}` : "Could not clear the cache", res?.ok ? "ok" : "bad");
}

document.querySelectorAll("input[name=provider]").forEach(r => r.addEventListener("change", syncProvider));
document.querySelectorAll(".reveal").forEach(b => b.addEventListener("click", () => {
  const input = $(b.dataset.for);
  const hidden = input.type === "password";
  input.type = hidden ? "text" : "password";
  b.textContent = hidden ? "Hide" : "Show";
}));
for (const k of BOOL) $(k).addEventListener("change", save);
$("save").addEventListener("click", save);
$("test").addEventListener("click", test);
$("clear").addEventListener("click", clearCache);
document.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.matches("input[type=text], input[type=password]")) save(); });

load();

// Version tag, read from the manifest so it always matches the installed build.
try { document.getElementById("ver").textContent = "v" + chrome.runtime.getManifest().version; } catch {}
