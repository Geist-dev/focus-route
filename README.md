<p align="center"><img src="docs/logo.svg" alt="Focus Route — Keyboard regression evidence" width="640"></p>

# Focus Route

**A modal still looks right. The keyboard route is wrong. Find the exact key that changed.**

Capture a real Playwright keyboard scenario on two versions of a page and compare stable focus identities and hit-test evidence. Generate a self-contained HTML report for review or fail CI on a recorded difference.

[Try the modal fixture](https://geist-dev.github.io/focus-route/demo/) · [Open the actual example report](https://geist-dev.github.io/focus-route/demo/example-report.html) · [Technical article](docs/article.md)

![Actual comparison: the fourth key moves focus outside the document in the modal baseline and to a background button in the non-modal candidate; later steps match](docs/report.jpg)

## Why?

Static accessibility scans and a keyboard interaction test are complementary. A DOM snapshot is not the path a user takes through a dialog. Instead of taking screenshots for every step or writing a separate expectation for every focus transition, record the same explicit scenario on a known-good fixture and the candidate. The report names the first difference, preserves later matching steps, and does not guess whether controls with identical labels are equivalent.

In the included synthetic test, the fourth key reaches `background` in a deliberately broken modal implementation; the baseline does not reach that button. Both implementations recover to the same `open` button by Escape. An end-state assertion alone misses that temporary difference. A separate real axe-core 4.14.1 run on each open dialog reported zero violations in both; the candidate had one incomplete color-contrast rule. This is a two-fixture experiment, not a benchmark or claim that axe-core is ineffective.

## Quick start

Node 20+; a Playwright Page supplied by your test. No runtime dependencies or account/API keys. Not published to npm.

```sh
npm install github:Geist-dev/focus-route#v1.0.0
```

On your own test or staging page, mark focusable controls with **unique, non-sensitive, stable test IDs**:

```html
<button data-focus-key="edit">Edit profile</button>
<input data-focus-key="name" aria-label="Display name">
<button data-focus-key="save">Save</button>
```

Use the same keys on both versions. Add IDs to focusable controls encountered in the scenario, including links, input and open-shadow-root controls. Focus Route fails on a missing or duplicate key rather than silently matching labels. It does not collect labels, values, URL, text, screenshots or generated selectors.

```js
import { capture, compare, formatHTML } from "@geist-dev/focus-route";
import { writeFile } from "node:fs/promises";
// page is your existing Playwright Page; prepare the initial state yourself.
const keys = ["Enter", "Tab", "Tab", "Escape"];
await page.goto("http://localhost:3000/baseline");
await page.locator('[data-focus-key="edit"]').focus();
const baseline = await capture(page, keys);
await page.goto("http://localhost:3000/candidate");
await page.locator('[data-focus-key="edit"]').focus();
const candidate = await capture(page, keys);
const result = compare(baseline, candidate);
await writeFile("focus-report.html", formatHTML(result));
if (!result.equal) throw new Error("Keyboard route changed; inspect report.");
```

Use controlled test/staging fixtures, not a real account or production transaction: Enter and Space may trigger application actions. Prepare known state and use an explicit `afterKey(page, {key,index})` callback to wait for asynchronous UI transitions, or a bounded `settleMs` option (0–2000 ms; default 0). Do not press extra keys in the callback.

## Reproduce the demo from source

```sh
git clone https://github.com/Geist-dev/focus-route.git
cd focus-route
npm ci
npx playwright install chromium
npm test
npm run demo
node demo/axe-comparison.mjs
```

Open `demo/output/report.html`. The demo records two traces and outputs the actual report and screenshot. `CHROMIUM_PATH` optionally selects an externally installed compatible Chromium for the local test runner; CI uses Playwright's browser.

Save traces as plain JSON via `JSON.stringify(route)`. Compare in a separate CI job without a browser:

```sh
npx focus-route diff demo/example-baseline.json demo/example-candidate.json --html comparison.html
```

Exit 0 = recorded states match; 1 = at least one difference; 2 = invalid/incompatible input or I/O error. The CLI will not overwrite an existing report. Each trace file is limited to 1 MiB.

## What is compared?

- Initial focus, then the actual result of each native Playwright key press, using caller-provided stable `data-focus-key` values. Open shadow roots are followed. Top-level document focus and focus outside the document are separate states.
- The same key sequence on both runs. Supported keys: Tab, Shift+Tab, Enter, Space, Escape, arrows, Home and End (max 300).
- Focus identity, viewport size and hit-test classification (`some`, `none`, `outside`, `no-box`). Five inset points per viewport-clipped client rectangle, at most 40 rectangles, are sampled; both raw clear/total counts appear in the report. Different counts within the same class are evidence, not a regression by themselves.
- A step-by-step diff, not fuzzy re-alignment: after divergence, later convergence is still displayed. There is deliberately no auto-accept/update baseline.

### Scope and limits

This is **regression evidence, not a WCAG certification, screen-reader emulator, or comprehensive accessibility audit**. Focus Route does not infer a correct order, explore all branches, or identify traps based on absence of a particular tab stop. You must author the intended scenario and inspect differences. A changed viewport is flagged separately; compare matching environments for repeatability.

Hit-testing is only a proxy for visual visibility. Pointer-events-none covers, transparent hit targets, outlines, clipping, tiny uncovered regions, slotted/complex rendering and animation can mislead it. The fixture tests a pointer-events-none cover explicitly. A `some` state does not establish that the indicator is visible; a `none` state is not a WCAG failure. No automatic focus repair. Frame interiors and closed shadow roots are not supported. Use only a trusted page that you are authorized to test.

### Related tools

- [axe-core](https://github.com/dequelabs/axe-core) finds many rule-based accessibility problems; it is complementary, not a replacement for keyboard interaction tests.
- [WCAG Playwright reference suite](https://github.com/msdordel/wcag-playwright-suite) documents a broader set of checks, including keyboard snapshots.
- [Tactual](https://github.com/tactual-dev/tactual) describes modeling screen-reader navigation cost and richer exploration. Focus Route is narrower: an explicit reproducible scenario, stable identities, comparison of two runs, and portable evidence suitable for existing tests. The last two were reviewed in documentation, not installed or benchmarked.

### Verified tests

21 tests passed locally (Node 24.24.0, Playwright 1.62.1, Chromium 158.0.8127.0): actual browser key order, positive tabindex, modal divergence and recovery, open shadow roots, fully/partly covered samples, offscreen control, pointer-events-none limitation, missing/duplicate keys, iframe rejection, asynchronous wait, 375px report with no errors/network, compare validation, landing links, and CLI exit codes. A packed tarball was installed into a clean consumer directory and the CLI reproduced the report byte-for-byte. CI is configured for Node 20/22/24. See [Actions](https://github.com/Geist-dev/focus-route/actions). Reproducible sample reports are in `demo/`.

## Roadmap

- Test other browser engines and explicitly scope browser-specific differences.
- Explicit expected-focus assertions for scenario authors; per-step readiness signals.
- Optional screenshot companions requested by the caller, with privacy-aware masking.

MIT · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md)

Developed with AI assistance; implementation, fixtures, and results are provided for independent review.
