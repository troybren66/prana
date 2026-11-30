# Notes for Claude working on Prana

Prana is a static PWA with no build step. See README.md for the file map. The owner asks Claude for content changes rather than editing files directly, so most changes go in `content/*.js`.

## Content principles

- **Gold means tappable.** Gold names and "ⓘ How & why" buttons open the how-to and why; the Today lead, a one-time tip and the welcome all say so. Keep new tappable items gold.
- **Welcoming to everyone.** Many users are new to yoga and not spiritual. Lead with plain English and put Sanskrit second, never assume belief, and never make someone feel behind. The first-run welcome (`WSTEPS` in `app.js`) explains purpose, why, how and low days in that order. Keep the welcome free of Sanskrit, Ayurveda and talk of spiritual beliefs (owner's request); it says Prana is for anyone, as a guide to living as the best version of yourself.
- **Low days are first class.** Choosing Low energy on Today swaps the whole Today tab for a separate, warm-toned gentle day page (`renderGentle` and `buildLowDay` in `app.js`): about 9 tiny steps, shown one "next small step" at a time, each with a smallest version, plus Not today and Bring it back. Practices marked `gentle:true` show under "For low days". Keep the warm, no-guilt tone; never shame or imply a low mood is a failure of practice. The owner asked for no help-line text on the gentle day page itself; the support note lives in the Learn read "On low days".
- **Gentle, not dogmatic.** Food framing follows Balanced / Activating / Heavy (sattvic / rajasic / tamasic) with "notice how you feel" questions. Onion, garlic and mushrooms are a *traditional* omission, not a health claim. Frozen food and safely stored leftovers are fine. Never imply that food decides someone's worth.
- **Every recipe must be sattvic.** No onion, garlic, leeks, shallots, scallions, chives, mushrooms, meat, fish, eggs, alcohol, vinegar, hot chili or tomato. Use hing, ginger, cumin, curry leaves, fennel and fresh herbs for savory depth. Never mix fruit with milk or yogurt. Unleavened breads only. Never heat honey. Cook fresh; leftovers within a day or two. Run `node tools/sattvic-audit.js` after any recipe change; it must pass.
- **Two cooking styles.** Quick recipes (`content/meals.js`, `style:'quick'`, 10 minutes or less, for one) and Home cooking (`content/meals-home.js`, `style:'home'`, 20–45 minutes, with `serves`). Both use `diet` tags: `gf` gluten-free, `vg` vegan or easy vegan swap. Home-only shop items carry `home:true`. Every recipe must also be listed in `PRANA.needs` (bottom of `content/shop.js`) with the shop item ids it uses; that powers "Build my list from this week's menu". The audit checks this.
- **Safety first.** Every practice with physical risk carries a `caution` list. Neti always says distilled, sterile or boiled-then-cooled water (FDA guidance). Advanced cleansings (vastra dhauti, basti, vamana, sutra neti, shankhaprakshalana, full nauli) stay in the `teacher` category: described, never instructed. No medical claims. Phrase benefits as tradition or experience.
- **National, not local.** Stores are national chains plus generic types (Indian grocery, farmers market, any supermarket). Nothing specific to the owner's town.
- **No personal details** about the owner or their teacher's students anywhere in the app.
- **Encouraging quotes.** Ticking off a step shows a short quote card (`content/quotes.js`), matched by tag: food, purify, practice, gentle, general. Quotes from classical texts are in our own plain-English wording, attributed to the verse; never paste a published translation. Lines attributed to "Prana" are ours. No repeats until a tag's pool runs out.
- **Pictures and follow-along.** Pose and practice drawings live in `content/figures.js` as inline SVG keyed by practice id (currentColor for the body, `var(--tur)` for accents, viewBox 200x140, floor at y≈130). Each needs an `aria-label`, which also becomes its caption. Breathing timers whose phases include "Breathe in" get a "▶ Follow along" button and a breathe-with-the-circle hint; other timers get "▶ Start timer". Every timer starts with a 3-second "Get comfortable" countdown.
- **Our own words.** Teachings from Zach Sanders (Conscious Warrior Yoga) are paraphrased, never copied from his course materials or slides. The credit line lives in `PRANA.credit` in `content/learn.js`.
- Plain, short sentences. One instruction per step.

## Technical notes

- Content files set `window.PRANA.*` and load as classic scripts before `app.js`.
- Storage keys are prefixed `prana-` in localStorage. Shop ticks are keyed by `category|item name`, so renaming an item resets its tick.
- `sw.js` is network first with a 3.5s timeout, then cache. A new file must be added to `SHELL` in `sw.js` to work offline.
- The store finder calls public Overpass API servers (OpenStreetMap) only after the user taps the button: overpass-api.de first, then private.coffee, then the maps.mail.ru mirror, moving on after a failure or 5 seconds without an answer. Indian groceries are often missing from OSM, so the app adds a map-app search card when none are found. Keep the OSM attribution line.
- Test on a phone-sized viewport (Playwright `devices['iPhone 13']`) in light and dark mode, and check that no page scrolls sideways.
