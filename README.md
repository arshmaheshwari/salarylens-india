# SalaryLens India

**See what any job in India pays, right on LinkedIn.**

A free Chrome extension that shows salary estimates in rupees next to every job on a LinkedIn profile and on job posts.

![Salary estimates next to every role on a LinkedIn profile](store/screenshots/1.png)

## What it does

- **Salary next to every role:** a small tag like `₹32–42 LPA` appears next to each job in a profile's Experience section, priced for the years the person held it.
- **More detail on hover:** monthly in-hand pay after PF and tax, what the same role pays today, and how confident the estimate is.
- **Internships too:** internships show a monthly stipend, and freelance roles show "Varies".
- **Job posts:** open a job post and a card shows the likely pay, plus the stated salary if the post has one.
- **Private:** no account, no sign-up, no tracking.

![Estimated pay on a job post](store/screenshots/3.png)

<table>
<tr>
<td><img src="store/screenshots/2.png" alt="Internship stipends and freelance roles"></td>
<td><img src="store/screenshots/4.png" alt="Settings page"></td>
</tr>
</table>

## Install

**Chrome Web Store:** coming soon (under review).

**Install from this page (takes 2 minutes):**

1. Click the green **Code** button above, then **Download ZIP**, and unzip it.
2. In Chrome, open `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and choose the unzipped folder.
5. Pin the green **₹** icon from the puzzle-piece menu.

## Set it up (one time)

SalaryLens uses a free Google Gemini key to make its estimates.

1. Go to [aistudio.google.com/apikey](https://aistudio.google.com/apikey) and sign in with Google.
2. Click **Create API key** and copy it.
3. Paste it into the SalaryLens Settings page (it opens on its own after install) and click **Save**.

That's it. Open any LinkedIn profile and the salary tags appear.

You can also use an Anthropic Claude key (paid) instead: pick it in Settings.

## Good to know

- These are **estimates, not actual pay**. Use the quick links in each card to compare with salary sites.
- Your key stays in your browser and is only sent to the AI provider you picked. A person's name is never sent.
- Works with LinkedIn in English.

## More

- [How it works](docs/HOW-IT-WORKS.md): technical details
- [Privacy policy](https://arshmaheshwari.github.io/salarylens-india/store/privacy-policy.html)

SalaryLens India is an independent tool and is not affiliated with LinkedIn.
