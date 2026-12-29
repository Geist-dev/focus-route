const KEY_LIST = ["Tab", "Shift+Tab", "Enter", "Space", "Escape", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End"];
const KEYS = new Set(KEY_LIST);
const ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/;
const HITS = new Set(["some", "none", "outside", "no-box"]);
const MAX_KEYS = 300;

export class RouteError extends Error {
  constructor(message) {
    super(message);
    this.name = "RouteError";
  }
}

function ensure(condition, message) {
  if (!condition) throw new RouteError(message);
}
function integer(value, low, high) {
  return Number.isInteger(value) && value >= low && value <= high;
}
function validateKeys(keys) {
  ensure(Array.isArray(keys) && keys.length <= MAX_KEYS, "Expected an array of at most 300 supported keys.");
  for (const key of keys) ensure(KEYS.has(key), "Unsupported key; use Tab, Shift+Tab, Enter, Space, Escape, arrows, Home or End.");
}

// Executed in the supplied test page, not Node. Never collect text, form
// values, URLs, screenshots or automatically generated DOM selectors.
function sampleFocus() {
  const viewport = {width: innerWidth, height: innerHeight};
  if (!document.hasFocus()) return {viewport, focus: {state: "outside-document"}};
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  if (!active) return {viewport, focus: {state: "document"}};
  if (active.tagName === "IFRAME" || active.tagName === "FRAME")
    return {viewport, error: "Focus entered a frame; capture a top-level test fixture instead."};
  const key = active.getAttribute("data-focus-key");
  if (key === null && (active === document.body || active === document.documentElement))
    return {viewport, focus: {state: "document"}};
  if (key === null || !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(key))
    return {viewport, error: "Focused element needs a valid data-focus-key (stable non-sensitive test ID)."};
  let count = 0;
  function collect(root) {
    for (const e of root.querySelectorAll("*")) {
      if (e.getAttribute("data-focus-key") === key) count++;
      if (e.shadowRoot) collect(e.shadowRoot);
    }
  }
  collect(document);
  if (count !== 1) return {viewport, error: "Focused test key is not unique in the document and open shadow roots."};

  // Sample five inset points per visible client rectangle. This is hit-test
  // evidence, not visibility or a WCAG pass/fail decision.
  const rects = Array.from(active.getClientRects()).filter(r => r.width > 0 && r.height > 0);
  const clipped = rects.map(r => ({
    l: Math.max(0, r.left), t: Math.max(0, r.top),
    r: Math.min(innerWidth, r.right), b: Math.min(innerHeight, r.bottom)
  })).filter(r => r.r > r.l && r.b > r.t);
  let sampled = 0, clear = 0;
  const points = new Set();
  function deepHit(x, y) {
    let hit = document.elementFromPoint(x, y);
    while (hit?.shadowRoot) {
      const next = hit.shadowRoot.elementFromPoint(x, y);
      if (!next || next === hit) break;
      hit = next;
    }
    return hit;
  }
  function inside(e, target) {
    while (e) {
      if (e === target) return true;
      e = e.assignedSlot || e.parentElement || e.getRootNode()?.host || null;
    }
    return false;
  }
  // Bounded work even for a fragmented inline element.
  for (const r of clipped.slice(0, 40)) {
    for (const [fx, fy] of [[.5,.5],[.15,.15],[.85,.15],[.15,.85],[.85,.85]]) {
      const x = r.l + (r.r-r.l)*fx, y = r.t + (r.b-r.t)*fy;
      const p = x + "," + y;
      if (points.has(p)) continue;
      points.add(p);
      sampled++;
      if (inside(deepHit(x, y), active)) clear++;
    }
  }
  return {viewport, focus: {state: "keyed", id: key,
    hit: rects.length === 0 ? "no-box" : clipped.length === 0 ? "outside" : clear ? "some" : "none",
    sampled, clear}};
}

/**
 * Capture the starting focus and focus after each real Playwright key press.
 * Caller owns navigation, initial focus, fixture state and asynchronous waits.
 * afterKey may wait on an application condition; it must not press extra keys.
 */
export async function capture(page, keys, {settleMs = 0, afterKey} = {}) {
  validateKeys(keys);
  ensure(page && typeof page.evaluate === "function" && typeof page.keyboard?.press === "function", "A Playwright Page is required.");
  ensure(integer(settleMs, 0, 2000), "settleMs must be an integer from 0 to 2000.");
  ensure(afterKey === undefined || typeof afterKey === "function", "afterKey must be a function.");
  keys = [...keys];
  const steps = [];
  async function take(key, index) {
    const s = await page.evaluate(sampleFocus);
    if (s.error) throw new RouteError(`Step ${index} (${key ?? "start"}): ${s.error}`);
    steps.push({key, viewport:s.viewport, focus:s.focus});
  }
  await take(null, 0);
  for (const [i,key] of keys.entries()) {
    await page.keyboard.press(key);
    if (afterKey) await afterKey(page, {key, index: i+1});
    if (settleMs) await new Promise(resolve => setTimeout(resolve, settleMs));
    await take(key, i+1);
  }
  const route = {schema: 1, steps};
  validate(route);
  return route;
}

function validateFocus(f) {
  ensure(f && typeof f === "object", "Invalid focus record.");
  if (f.state === "document" || f.state === "outside-document") {
    ensure(Object.keys(f).length === 1, "Unexpected data in document focus record.");
    return;
  }
  ensure(f.state === "keyed" && typeof f.id === "string" && ID.test(f.id)
    && HITS.has(f.hit) && integer(f.sampled,0,200) && integer(f.clear,0,f.sampled)
    && Object.keys(f).length === 5, "Invalid keyed focus record.");
  ensure(f.hit === "some" ? f.clear > 0 :
    f.hit === "none" ? f.sampled > 0 && f.clear === 0 : f.sampled === 0 && f.clear === 0,
    "Inconsistent hit-test record.");
}
export function validate(route) {
  ensure(route && route.schema === 1 && Array.isArray(route.steps)
    && route.steps.length >= 1 && route.steps.length <= MAX_KEYS+1
    && Object.keys(route).length === 2, "Invalid route schema or size.");
  ensure(route.steps[0]?.key === null, "Route must begin with a start record.");
  validateKeys(route.steps.slice(1).map(s=>s?.key));
  for (const s of route.steps) {
    ensure(s && Object.keys(s).length === 3 && s.viewport &&
      Object.keys(s.viewport).length === 2 &&
      integer(s.viewport.width,1,100000) && integer(s.viewport.height,1,100000),
      "Invalid viewport.");
    validateFocus(s.focus);
  }
  return route;
}
function label(f) { return f.state === "keyed" ? f.id : "["+f.state+"]"; }
function changedFocus(a,b) { return a.state !== b.state || a.id !== b.id; }

/**
 * Compare by exact key step, never guess identity or realign an already
 * divergent route. A later matching state is explicitly visible.
 */
export function compare(before, after) {
  validate(before); validate(after);
  ensure(before.steps.length === after.steps.length &&
    before.steps.every((s,i)=>s.key === after.steps[i].key),
    "Incompatible routes: key sequences differ; rerun the same scenario.");
  const rows = before.steps.map((a,i)=>{
    const b = after.steps[i];
    const focusChanged = changedFocus(a.focus,b.focus);
    const hitChanged = !focusChanged && a.focus.state === "keyed" && a.focus.hit !== b.focus.hit;
    const viewportChanged = a.viewport.width !== b.viewport.width || a.viewport.height !== b.viewport.height;
    return {index:i,key:a.key ?? "Start",before:label(a.focus),after:label(b.focus),
      beforeHit:a.focus.hit ?? null, afterHit:b.focus.hit ?? null,
      beforeSamples:a.focus.state==="keyed" ? a.focus.clear+"/"+a.focus.sampled : null,
      afterSamples:b.focus.state==="keyed" ? b.focus.clear+"/"+b.focus.sampled : null,
      beforeViewport:a.viewport,afterViewport:b.viewport,
      focusChanged,hitChanged,viewportChanged};
  });
  const changed = rows.filter(r=>r.focusChanged || r.hitChanged || r.viewportChanged);
  return {equal:changed.length===0, firstDifference:changed[0]?.index ?? null,
    focusChanges:rows.filter(r=>r.focusChanged).length,
    hitChanges:rows.filter(r=>r.hitChanged).length,
    viewportChanges:rows.filter(r=>r.viewportChanged).length,rows};
}
export function formatText(result) {
  const lines = [
    result.equal ? "No recorded route differences." : `First difference at step ${result.firstDifference}.`,
    `${result.focusChanges} focus, ${result.hitChanges} hit-test, ${result.viewportChanges} viewport changes.`,
    "Step | key | baseline focus (hits) -> candidate focus (hits)"
  ];
  for (const r of result.rows) {
    const marker = r.focusChanged || r.hitChanged || r.viewportChanged ? "!" : " ";
    const side = (name,hit,samples) => name + (hit ? ` (${hit}; ${samples})` : "");
    lines.push(`${marker} ${r.index} | ${r.key} | ${side(r.before,r.beforeHit,r.beforeSamples)} -> ${side(r.after,r.afterHit,r.afterSamples)}` +
      (r.viewportChanged ? ` [viewport ${r.beforeViewport.width}x${r.beforeViewport.height} -> ${r.afterViewport.width}x${r.afterViewport.height}]` : ""));
  }
  return lines.join("\n") + "\n";
}
const escape = s => String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export function formatHTML(result) {
  const rows = result.rows.map(r => {
    const changed = r.focusChanged || r.hitChanged || r.viewportChanged;
    const side = (name,hit,samples,v) => `<strong>${escape(name)}</strong><small>${escape(hit ?? "no element")} · ${escape(samples ?? "—")} · ${escape(v.width)} × ${escape(v.height)}</small>`;
    return `<tr class="${changed?"changed":""}"><td>${r.index}</td><td><kbd>${escape(r.key)}</kbd></td><td>${side(r.before,r.beforeHit,r.beforeSamples,r.beforeViewport)}</td><td>${side(r.after,r.afterHit,r.afterSamples,r.afterViewport)}</td><td>${[r.focusChanged&&"Focus",r.hitChanged&&"Hit-test",r.viewportChanged&&"Viewport"].filter(Boolean).join(", ")||"Same"}</td></tr>`;
  }).join("");
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Focus Route report</title><style>
  *{box-sizing:border-box}body{margin:0;background:#f3f5f9;color:#152238;font:16px/1.5 system-ui,sans-serif}main{max-width:1080px;margin:auto;padding:28px 18px}h1{font-size:clamp(2rem,4vw,3rem);margin:.1em 0;color:#101e3c}.eyebrow{letter-spacing:.14em;text-transform:uppercase;color:#2753a2;font-size:12px;font-weight:800}.summary{display:flex;flex-wrap:wrap;gap:12px;margin:18px 0}.card{background:#fff;border:1px solid #d5dce8;border-radius:12px;padding:14px 20px;min-width:145px}.card strong{display:block;font-size:25px}p{max-width:75ch}table{border-collapse:collapse;width:100%;text-align:left;background:#fff}th,td{padding:10px 12px;border-bottom:1px solid #dee4ee;vertical-align:top}th{background:#e5eaf2}small{display:block;color:#46556b;font-size:12px;overflow-wrap:anywhere}kbd{font:13px monospace;background:#edf0f7;border:1px solid #c8d1e0;border-radius:5px;padding:4px 6px;white-space:nowrap}strong{overflow-wrap:anywhere}.changed td{background:#fff1dc}.changed td:last-child{font-weight:700;color:#7a3310}.tablewrap{overflow-x:auto;border:1px solid #cbd4e3;border-radius:12px}caption{text-align:left;padding:10px 12px;font-weight:bold}.foot{color:#46556b;font-size:14px}</style>
  <main><div class="eyebrow">Keyboard regression evidence</div><h1>Focus Route</h1><p>${result.equal?"No recorded differences.":`First difference at step ${result.firstDifference}.`} Real key events, explicit test identities.</p>
  <div class="summary"><div class="card"><strong>${result.focusChanges}</strong>Focus changes</div><div class="card"><strong>${result.hitChanges}</strong>Hit-test changes</div><div class="card"><strong>${result.viewportChanges}</strong>Viewport changes</div></div>
  <div class="tablewrap" tabindex="0" role="region" aria-label="Comparison table"><table><caption>Baseline → Candidate</caption><thead><tr><th scope="col">Step</th><th scope="col">Key</th><th scope="col">Baseline</th><th scope="col">Candidate</th><th scope="col">Change</th></tr></thead><tbody>${rows}</tbody></table></div>
  <p class="foot">Hit-test samples are indirect evidence, not pixel visibility or accessibility conformance. A matching route is not proof every keyboard path works. Inspect the first difference and verify manually.</p></main></html>`;
}
