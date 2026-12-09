# SalaryLens India

A Chrome extension (Manifest V3) that estimates Indian salaries with AI.

- **LinkedIn profiles:** a small pill such as `₹14–18 LPA` next to every role in Experience, priced for the years the person held it. Hover a pill for the mid estimate, monthly in-hand pay, what the role pays today, confidence, one line of reasoning, and search links for AmbitionBox, Glassdoor and Naukri. Internships show a monthly stipend. Freelance roles show `Varies`. A chip under the name shows the estimated current CTC.
- **Job posts:** one floating card with the estimated CTC on LinkedIn Jobs, Naukri, Indeed, Instahyre, Wellfound, and careers pages on Greenhouse, Lever, Workday, Ashby and SmartRecruiters. If the post states a salary, the card shows it too.
- **Any page:** click the toolbar icon, then **Estimate this page**. On a LinkedIn profile the popup shows the current role right away, no click needed.

## Install

1. Keep this folder somewhere permanent (Chrome loads it from here).
2. Open `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and choose this folder (the one that contains `manifest.json`).
5. Pin the green ₹ icon from the puzzle-piece menu.
6. The Settings page opens on first install. Paste an API key and click **Save**, then **Test key**.

After editing any file, click the reload arrow on the extension's card in `chrome://extensions` and refresh the LinkedIn tab.

## Get an API key

**Google Gemini (default, free tier)**

1. Open <https://aistudio.google.com/apikey> and sign in with a Google account.
2. Click **Create API key** and copy it.
3. Paste it into SalaryLens Settings.

The default model is `gemini-3.5-flash-lite`, Google's fastest model. If it is over its free-tier quota, the extension retries once with `gemini-3.8-flash`. You can make `gemini-3.8-flash` the main model in Settings for more careful estimates, but it is slower on the free tier; **Test key** reports how long a call takes. If Google retires a model and you see a "model not available" error, change the model in Settings. `gemini-flash-latest` always points to the newest Flash model. The current list is at <https://ai.google.dev/gemini-api/docs/models>.

**Anthropic Claude (paid)**

Create a key at <https://console.anthropic.com/settings/keys>, choose **Anthropic Claude** in Settings and paste it. The default model is `claude-haiku-5-5`. You can change it.

## How it works

| Part | File |
| --- | --- |
| Background service worker: all AI calls, 7-day cache, message routing | `src/background.js` |
| Provider calls, JSON parsing, validation, one retry on a malformed reply | `src/ai.js` |
| Analyst prompts | `src/prompts.js` |
| Monthly in-hand from CTC (PF, new tax regime) | `src/tax.js` |
| Settings and defaults | `src/settings.js` |
| LinkedIn profile pills and chip | `content/linkedin.js` |
| Floating card on job posts | `content/jobs.js` |
| Extracts only the job heading and description | `content/extract.js` |
| Shadow-DOM UI: pills, hover card, floating card, theme detection | `content/ui.js` |
| Number formatting shared by pages and popup | `common/format.js` |
| Toolbar popup | `popup/` |
| Settings page | `options/` |

**LinkedIn without class names.** LinkedIn's class names are obfuscated and change often, so the extension never uses them. It finds the Experience section by the `#experience` anchor, an "Experience" heading, or an aria label. It reads roles from the `section`/`li` structure and text patterns: date ranges like `Jan 2021 - Present · 3 yrs`, employment types, and locations. Grouped roles (several titles at one company) are detected by nested list items that have their own dates. A `MutationObserver` and a URL watcher handle lazy loading and moving between profiles without a page reload.

**Small parallel batches.** Roles are sent three at a time, and the batches run together, so the first pills appear within seconds and a long profile doesn't wait on one big answer. The background worker keeps itself alive while it waits, so the popup can be closed. Each role carries an index, title, company, dates, and the years of experience the person had when it started. The model returns one estimate per index. Results are matched back by index and checked against title and company, then cached per profile in `chrome.storage.local` for 7 days. "Show all experiences" (the `/details/experience/` page) gets pills too: roles already priced show at once and only new ones are sent.

**Accuracy.** The prompt carries typical 2026 Indian pay bands by role family and company type (IT services, product, Big Tech, startups, agencies) plus internship stipend bands, so estimates start from real-world anchors. Each batch also gets the person's full career for context. Internship, freelance, part-time and contract come from LinkedIn's own employment type, and the extension overrides the model if it disagrees. Ranges wider than about 2x are pulled in around the mid.

**In-hand pay** is calculated locally, not by the AI: basic pay = 50% of CTC, PF of 12% on basic capped at the ₹15,000 wage ceiling, gratuity 4.81% of basic, standard deduction ₹75,000, FY 2025-26 new-regime slabs with the 87A rebate up to ₹12 lakh, surcharge, 4% cess, and ₹2,400 professional tax. Treat it as a rough guide.

## Privacy

- Your API key is stored in `chrome.storage.local` in this browser only. Only the background worker reads it. Content scripts never see it.
- Only the needed text is sent to the provider you chose: the Experience entries plus the headline and location for profiles (not the person's name), or the job heading and description for job posts (up to about 6,000 characters).
- Turn off the automatic LinkedIn pills or job cards in Settings. The toolbar button still works on demand.
- **Clear cached estimates** in Settings deletes all cached results.

AI estimate, not actual pay. Page text is sent to your chosen AI provider.

## Limits

- There is one source: the AI model's estimate, based on what it learned about the Indian market. The AmbitionBox, Glassdoor and Naukri links are Google searches for you to check against. The extension does not read those sites.
- If a role can't be estimated, its pill shows **Not available** in red. Click it to try again.
- Date parsing expects LinkedIn in English.
- If LinkedIn changes its page structure substantially, the pills may stop appearing until the parser is updated. The popup still works.

## Publishing to the Chrome Web Store

1. Raise `"version"` in `manifest.json`.
2. Run `./build.sh`. It checks every script and writes `dist/salarylens-<version>.zip`.
3. Upload the ZIP in the Developer Dashboard.

`store/LISTING.md` has the listing text, permission justifications, data-use answers and reviewer test steps. `store/screenshots/` and `store/promo-tile-440x280.png` are the store images. `store/privacy-policy.html` is the privacy policy to host at a public URL.
