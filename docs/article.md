# The keyboard regression hidden by a correct end state

A dialog can return focus to its opener when closed and still let keyboard focus reach content behind it in the middle of the interaction. The difference is not necessarily a change in text or a broken accessibility tree. It is a change in the path through the interface.

[W3C's focus-not-obscured guidance](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum) is one example of why runtime keyboard behavior matters. A sticky banner can obscure a control after scrolling even if the underlying elements look fine in isolation. [Playwright issue #29099](https://github.com/microsoft/playwright/issues/29099) is a historical report of keyboard focus reaching background controls in a dialog-like interface. It was addressed upstream; it is not evidence that the current trace viewer has that defect. [Issue #3650 in onetimesecret](https://github.com/onetimesecret/onetimesecret/issues/3650) also describes the gap between static accessibility scans and behavioral coverage.

## An experiment you can reproduce

The synthetic page in Focus Route has an opener, a name field, Save and Close buttons, and a background action. Two modes use identical controls. The baseline uses the native `showModal()` method; the deliberately broken candidate calls `show()` but is intended to behave like a modal. Both modes explicitly return focus when Escape closes the dialog. A non-modal dialog is not inherently an accessibility defect: here its behavior contradicts the fixture's intended interaction contract.

Start at the opener. Issue Enter, Tab, Tab, Tab, Shift+Tab, Escape via the browser's keyboard input. This is the actual recorded result on Chromium 158.0.8127.0 / Playwright 1.62.1:

| Step | Key | Baseline | Candidate |
|---|---|---|---|
| 0 | Start | open | open |
| 1 | Enter | name | name |
| 2 | Tab | save | save |
| 3 | Tab | close | close |
| 4 | Tab | outside-document | background |
| 5 | Shift+Tab | close | close |
| 6 | Escape | open | open |

The fourth key is the first divergence; by the last key both states match. The baseline's `outside-document` observed state reflects `document.hasFocus()` returning false, not a claim about a particular browser chrome control or a proof that a modal traps every Tab. The candidate reaches a specific background button. The initial and final focus states alone are insufficient to find that event.

We also ran axe-core 4.14.1 on both open-dialog DOMs with the WCAG A/AA tags configured in `demo/axe-comparison.mjs`. Its baseline result was zero violations, zero incomplete rules, 15 passes and 49 inapplicable rules. The candidate result was zero violations, one incomplete rule (color-contrast), 23 passes and 41 inapplicable rules. That illustrates a scope difference on these fixtures only. Axe-core remains valuable; zero violations is not a statement of conformance, and incomplete rules need manual review. This is not a performance benchmark or a comparison across real websites.

## A small, explicit contract

A route is a bounded array of key events and observations, including the initial state. The recorder calls Playwright's actual `keyboard.press`, rather than emulating keyboard interaction by dispatching JavaScript events. Each focused control has an explicit non-sensitive `data-focus-key`, unique across the document and open shadow roots. This avoids collecting accessible names or form data, and avoids matching controls by common labels. If a visited control lacks a stable key, or the key is duplicated, the recorder fails with a step number instead of guessing.

The trace is not a selector tree. It preserves focus identity, viewport dimensions, and coarse hit-test evidence. A comparison requires identical key sequences. It then compares each step by index. This deliberately does not realign a divergent route: a later matching state should be observable, not erase the earlier event. Viewport changes are shown separately so the reader knows when the environments differ. Reports are JSON artifacts and an offline HTML table. The CLI does not need to launch a browser to compare saved traces.

The sample classification is also intentionally limited. It clips up to 40 client rectangles to the viewport and asks what browser hit-testing returns at five inset points each. A hit on the focused element or its composed descendant contributes one clear sample. A large fixed layer in our local test changed a focused button from five out of five clear samples to none. A partial cover reduced the count without losing all samples. A pointer-events-none opaque cover was still reported as having clear hits, demonstrating why this is *not* pixel visibility or a WCAG pass/fail test. Transparent hit targets, clip geometry, shadows, tiny edges and focus outlines can also mislead this proxy. The report includes raw sample counts and states, not guessed compliance.

## What this sits beside

A [broader Playwright WCAG reference suite](https://github.com/msdordel/wcag-playwright-suite) documents keyboard snapshots and many other checks. [Tactual](https://github.com/tactual-dev/tactual) describes navigation-graph and screen-reader cost analysis. Those are useful related approaches; their documentation was reviewed, not run as an experiment here. Focus Route chooses a small explicit contract rather than broad exploration or simulated assistive technology: replay precisely the same scenario in two builds, require stable test keys, and retain every differing step in a shareable artifact. A handwritten Playwright test with `toBeFocused()` remains an excellent choice for a few expected transitions. The portable diff is useful when QA needs to diagnose changes throughout a longer route.

## QA and integration

Local testing used Node 24.24.0, Playwright 1.62.1 and Chromium 158.0.8127.0. The suite contains 21 tests: real key ordering and reversal, modal divergence, open shadow roots, hit-test cover cases, offscreen focus, missing and duplicate identities, iframe rejection, explicit asynchronous waits, mobile HTML layout and landing links, invalid data, incompatible routes and executable CLI behavior. The generated report was checked at 375px and opened without external network requests or page errors. CI runs the same suite on Node 20/22/24.

Run the included demo and the separate axe-core experiment with the commands in the [README](../README.md). Then bring the recorder into a test you already control. Keep the fixture's state, viewport and browser consistent; wait deliberately for asynchronous transitions rather than assuming instant UI updates. Use the same key list and stable non-sensitive IDs both times. Inspect differences before updating any expected baseline. Never run a scenario that submits real account changes.

Limitations are a design choice here: no automatic conformance verdict, no closed shadow roots or frame interiors, no assertion that a matching route is correct or complete, no capture of input values or URLs, no repair. Future work could validate other engines, add explicit expected-focus expectations, or attach deliberately selected screenshots. The present release is a working capture/comparison tool, not a promise of future accessibility certification.

Repository: [Geist-dev/focus-route](https://github.com/Geist-dev/focus-route). [Actual example report](../demo/example-report.html). MIT. Developed and written with AI assistance; all cited experimental results come from the included local synthetic tests.
