# Chrome Web Store submission: SalaryLens India

Everything to paste into the Developer Dashboard, in the order the dashboard asks for it.
Upload file: `dist/salarylens-<version>.zip`, built with `./build.sh`.

---

## 1. Store listing tab

**Name** (comes from the manifest): SalaryLens India

**Summary** (comes from the manifest description, 132 characters max):
AI salary estimates in INR next to every job on LinkedIn profiles, on job posts, and on any page.

**Category:** Productivity (alternative: Tools)

**Language:** English

**Description:**

```
See what a job pays in India, right where you are looking.

SalaryLens India adds a small salary estimate in Indian rupees next to every role in the Experience section of a LinkedIn profile, priced for the years the person held it. Hover over it to see:
• the mid estimate and range (₹ LPA)
• monthly in-hand pay after PF and new-regime tax
• what the same role pays today
• a confidence level and one line of reasoning
• quick links to check AmbitionBox, Glassdoor and Naukri

Internships show a monthly stipend. Freelance and self-employed roles show "Varies". A chip under the name shows the person's estimated current CTC.

On job posts (LinkedIn Jobs, Naukri, Indeed, Instahyre, Wellfound, and careers pages on Greenhouse, Lever, Workday, Ashby and SmartRecruiters) a small card estimates the pay for the role, and shows the stated salary if the post has one. On any other page, click the toolbar icon and then "Estimate this page".

HOW IT WORKS
SalaryLens uses your own AI key: Google Gemini (free tier) or Anthropic Claude. Paste the key into Settings once. Estimates come from the AI model's knowledge of the Indian job market, guided by typical pay bands by role and company type. They are estimates, not actual pay.

PRIVACY
• No account, no sign-up, no analytics, no tracking.
• Your key stays in this browser and is only sent to the AI provider you choose.
• Only the text needed for an estimate is sent to that provider: job titles, companies, dates and descriptions. A person's name is never sent.
• Estimates are cached in your browser for 7 days. One click in Settings clears them.
• Automatic pills and job cards can each be turned off in Settings.

SalaryLens India is an independent tool. It is not affiliated with, endorsed by or sponsored by LinkedIn, Naukri, Indeed, AmbitionBox, Glassdoor, Google or Anthropic.
```

**Graphics:**

| Field | File |
| --- | --- |
| Store icon (128×128) | `icons/icon128.png` |
| Screenshots (1280×800), upload in this order | `store/screenshots/1.png`, `2.png`, `3.png`, `4.png` |
| Small promo tile (440×280) | `store/promo-tile-440x280.png` |

The screenshots use a made-up profile ("Priya Sharma") and example numbers on a mock page. They show no real person and no LinkedIn logo. Employer logos (Flipkart, Infosys, Zoho, Razorpay) appear only as the company icons a profile or job post would show. If a reviewer objects to them, swap in plain initials and re-upload.

**Website / support URL:** your GitHub repo or the page that hosts the privacy policy.

---

## 2. Privacy tab

**Single purpose:**

```
SalaryLens India shows AI-generated salary estimates in Indian rupees for the jobs on LinkedIn profiles and job posts, and for any page the user asks it to estimate.
```

**Permission justifications:**

| Permission | Justification to paste |
| --- | --- |
| `storage` | Saves the user's settings, the AI API key they enter, and a 7-day cache of salary estimates in chrome.storage.local, so the same profile is not sent to the AI again. Nothing is synced or sent to the developer. |
| `activeTab` | When the user clicks "Estimate this page" in the toolbar popup on a site the extension does not run on automatically, it reads that one tab to find the job title and description. It is used only after that click. |
| `scripting` | Used together with activeTab, only after the user clicks "Estimate this page": it injects the extension's own extract script (content/extract.js, packaged with the extension) into the active tab to read the job heading and description. No remote code is injected. |
| Host permission `https://generativelanguage.googleapis.com/*` | The background service worker sends the estimate request to the Google Gemini API with the user's own key, when the user has chosen Gemini. |
| Host permission `https://api.anthropic.com/*` | The background service worker sends the estimate request to the Anthropic Claude API with the user's own key, when the user has chosen Claude. |
| Content scripts on linkedin.com and the listed job sites | They place the salary pill next to each role on LinkedIn profiles and the estimate card on job posts. They read only the Experience section or the job post. Each can be turned off in Settings. |

**Are you using remote code?** No. All JavaScript ships inside the package. The extension only calls the two AI APIs above for JSON data and never loads or runs code from them.

**Data usage**, tick these boxes:

| Data type | Tick? | Why |
| --- | --- | --- |
| Personally identifiable information | No | Names, emails and IDs are never collected or sent. |
| Health information | No | |
| Financial and payment information | No | |
| Authentication information | **Yes** | The user's own AI API key is stored locally and sent only to the AI provider they chose, to authenticate the request. |
| Personal communications | No | |
| Location | No | No device location. A profile's or job's city is part of website content (below). |
| Web history | No | |
| User activity | No | |
| Website content | **Yes** | Job titles, company names, dates, short role descriptions, profile headline and location, or the job post text and URL are sent to the chosen AI provider to produce the estimate. |

**Certifications**, tick all three:
- I do not sell or transfer user data to third parties, outside of the approved use cases.
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

**Privacy policy URL:** the public address of `store/privacy-policy.html` once hosted. See "Hosting the privacy policy" below.

---

## 3. Distribution tab

- **Visibility:** start with **Unlisted**, install from the store link, test, then switch to **Public**.
- **Regions:** all regions, or India only if you prefer.
- **Price:** free.

---

## 4. Test instructions for the reviewer

Paste into "Test instructions" (in the Privacy or Additional info section):

```
SalaryLens needs an AI API key, which each user brings. To test:

1. Install, and the Settings page opens. Choose "Google Gemini".
2. Paste this test key: <PASTE A SEPARATE, QUOTA-CAPPED TEST KEY HERE>
   (or create a free key in a minute at https://aistudio.google.com/apikey).
3. Click Save, then "Test key". It reports "Working".
4. Open any public LinkedIn profile while signed in to LinkedIn and scroll to Experience.
   A green salary pill appears next to each role within a few seconds. Hover a pill for details.
5. Open a job post on LinkedIn Jobs or Naukri: a card with the estimate appears at the bottom right.
6. On any other job page, click the toolbar icon, then "Estimate this page".

No account or sign-in to SalaryLens is needed. Nothing is sent to the developer.
```

Use a key made only for review, in its own Google Cloud project with a low quota. Delete it once the review passes. Never paste your personal key.

---

## 5. Hosting the privacy policy

The dashboard needs a public URL. Free options:

- **GitHub Pages:** put `privacy-policy.html` in a public repo, enable Pages in the repo settings, and use `https://<user>.github.io/<repo>/privacy-policy.html`.
- **Google Sites** or **Notion:** paste the text and publish the page.

Before publishing, fill in the two placeholders in the file: the contact email and the "last updated" date if it changes.

---

## 6. Each later update

1. Raise `"version"` in `manifest.json` (for example 3.1.0 to 3.2.0).
2. Run `./build.sh`.
3. In the dashboard: Package → Upload new package → Submit for review.

The version tag in the popup and Settings reads from the manifest, so it updates on its own.
