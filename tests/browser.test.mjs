import {test,before,after} from "node:test";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {capture,compare,formatHTML} from "../src/index.mjs";
let browser;
before(async()=>{browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:["--no-sandbox"]}:{})});
after(async()=>{await browser?.close()});
async function pageTest(fn,viewport={width:800,height:600}) {
  const page=await browser.newPage({viewport});
  try {await fn(page)} finally {await page.close()}
}
const keys=r=>r.steps.map(s=>s.focus.id??s.focus.state);
test("real Tab and Shift+Tab respect DOM and positive tabindex order",()=>pageTest(async page=>{
  await page.setContent('<button data-focus-key="start" tabindex="1">Start</button><button data-focus-key="second" tabindex="2">Second</button><button data-focus-key="third">Third</button>');
  await page.locator("[data-focus-key=start]").focus();
  assert.deepEqual(keys(await capture(page,["Tab","Tab","Shift+Tab","Shift+Tab"])),["start","second","third","second","start"]);
}));
test("planted modal regression in the actual demo, including Escape recovery",()=>pageTest(async page=>{
  const seq=["Enter","Tab","Tab","Tab","Shift+Tab","Escape"];
  async function run(mode) {
    await page.goto(new URL("../demo/index.html?mode="+mode,import.meta.url).href);
    await page.locator("#open").focus();
    return capture(page,seq);
  }
  const a=await run("baseline"),b=await run("broken"),r=compare(a,b);
  assert.deepEqual(keys(a).slice(0,4),["open","name","save","close"]);
  assert.deepEqual(keys(b).slice(0,5),["open","name","save","close","background"]);
  assert.notEqual(keys(a)[4],"background");
  assert.equal(keys(a).at(-1),"open");assert.equal(keys(b).at(-1),"open");
  assert.equal(r.firstDifference,4);assert.ok(r.focusChanges>0);
  assert.equal(r.rows.at(-1).focusChanged,false);
}));
test("open shadow roots: actual keyboard, unique test key and hit testing",()=>pageTest(async page=>{
  await page.setContent('<button data-focus-key="start">Start</button><div id="host"></div><button data-focus-key="end">End</button><script>host.attachShadow({mode:"open"}).innerHTML=\'<button data-focus-key="shadow">Shadow</button>\'</script>');
  await page.locator("[data-focus-key=start]").focus();
  const r=await capture(page,["Tab","Tab"]);assert.deepEqual(keys(r),["start","shadow","end"]);
  assert.equal(r.steps[1].focus.hit,"some");
}));
test("a covering fixed layer changes hit samples without changing focus order",()=>pageTest(async page=>{
  await page.setContent('<button data-focus-key="target" style="position:fixed;top:20px;left:20px;width:160px;height:40px">Target</button>');
  await page.locator("button").focus();
  const a=await capture(page,[]);
  await page.evaluate(()=>{const e=document.createElement("div");e.style="position:fixed;inset:0;background:black;z-index:10";document.body.append(e)});
  const b=await capture(page,[]);
  assert.equal(a.steps[0].focus.hit,"some");assert.equal(b.steps[0].focus.hit,"none");
  const r=compare(a,b);assert.equal(r.focusChanges,0);assert.equal(r.hitChanges,1);
}));
test("pointer-events none overlay limitation is recorded honestly as hit evidence",()=>pageTest(async page=>{
  await page.setContent('<button data-focus-key="target">Target</button><div style="position:fixed;inset:0;background:black;pointer-events:none"></div>');
  await page.locator("button").focus();assert.equal((await capture(page,[])).steps[0].focus.hit,"some");
}));
test("partly covered element still has some hit samples",()=>pageTest(async page=>{
  await page.setContent('<button data-focus-key="target" style="position:fixed;top:20px;left:20px;width:160px;height:40px">Target</button><div style="position:fixed;top:0;left:0;width:90px;height:100px;background:black;z-index:10"></div>');
  await page.locator("button").focus();const f=(await capture(page,[])).steps[0].focus;
  assert.equal(f.hit,"some");assert.ok(f.clear>0 && f.clear<f.sampled);
}));
test("offscreen focus without browser auto-scroll reports outside",()=>pageTest(async page=>{
  await page.setContent('<button data-focus-key="hidden" style="position:fixed;left:-500px">Outside</button>');
  await page.locator("button").focus();assert.equal((await capture(page,[])).steps[0].focus.hit,"outside");
}));
test("unkeyed and duplicate focused elements fail instead of guessing",()=>pageTest(async page=>{
  await page.setContent('<button data-focus-key="a">A</button><button>B</button>');
  await page.locator("button").first().focus();await assert.rejects(capture(page,["Tab"]),/Step 1.*data-focus-key/);
  await page.setContent('<button data-focus-key="same">A</button><div id="host"></div><script>host.attachShadow({mode:"open"}).innerHTML=\'<button data-focus-key="same">B</button>\'</script>');
  await page.locator("button").first().focus();await assert.rejects(capture(page,[]),/not unique/);
}));
test("focus in an iframe fails with explanatory error",()=>pageTest(async page=>{
  await page.setContent('<iframe srcdoc="<button>Inner</button>"></iframe>');
  await page.frameLocator("iframe").locator("button").focus();await assert.rejects(capture(page,[]),/entered a frame/);
}));
test("afterKey hook can await an asynchronous transition",()=>pageTest(async page=>{
  await page.setContent('<button data-focus-key="open">Open</button><button data-focus-key="after">After</button><script>document.querySelector("button").onclick=()=>setTimeout(()=>document.querySelectorAll("button")[1].focus(),30)</script>');
  await page.locator("button").first().focus();
  const r=await capture(page,["Enter"],{afterKey: p=>p.locator("[data-focus-key=after]:focus").waitFor({timeout:1500})});
  assert.deepEqual(keys(r),["open","after"]);
}));
test("mobile report contains actual evidence and no page errors or network requests",()=>pageTest(async page=>{
  const errors=[],requests=[];page.on("pageerror",e=>errors.push(e.message));page.on("request",r=>requests.push(r.url()));
  await page.setContent('<button data-focus-key="a">A</button><button data-focus-key="b">B</button>');
  await page.locator("button").first().focus();
  const a=await capture(page,["Tab"]);await page.locator("button").last().focus();const b=await capture(page,["Tab"]);
  await page.setContent(formatHTML(compare(a,b)));
  assert.match(await page.locator("h1").textContent(),/Focus Route/);
  assert.equal(await page.locator("tbody tr").count(),2);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
},{width:375,height:720}));
test("public landing links to the real report and working fixture",()=>pageTest(async page=>{
  await page.goto(new URL("../index.html",import.meta.url).href);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.getByRole("link",{name:"View recorded comparison"}).click();
  assert.match(await page.locator("h1").textContent(),/Focus Route/);
  assert.match(await page.locator("tbody tr.changed").textContent(),/background/);
  await page.goBack();
  await page.getByRole("link",{name:"Try the modal fixture"}).click();
  await page.getByRole("button",{name:"Edit display name"}).click();
  assert.equal(await page.locator("dialog").evaluate(el=>el.matches(":modal")),true);
},{width:375,height:720}));
