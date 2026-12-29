import {test} from "node:test";
import assert from "node:assert/strict";
import {compare,validate,formatHTML,formatText,capture,RouteError} from "../src/index.mjs";
import {spawnSync} from "node:child_process";
import {mkdtemp,writeFile,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
const vp={width:800,height:600};
const focus=(id,hit="some")=>({state:"keyed",id,hit,sampled:hit==="outside"||hit==="no-box"?0:5,clear:hit==="some"?5:0});
const route=(...ids)=>({schema:1,steps:ids.map((id,i)=>({key:i?"Tab":null,viewport:{...vp},focus:typeof id==="string"?focus(id):id}))});
test("equal routes with repeated IDs are not false positives",()=>assert.equal(compare(route("a","b","a"),route("a","b","a")).equal,true));
test("reports first divergence and later resynchronization",()=>{
  const result=compare(route("a","b","c","d"),route("a","c","c","d"));
  assert.equal(result.firstDifference,1);assert.equal(result.focusChanges,1);
  assert.equal(result.rows[2].focusChanged,false);
});
test("hit classification and viewport changes are independent of identity",()=>{
  const a=route("a","b","c"),b=route("a",focus("b","none"),focus("d","none"));
  b.steps[0].viewport.width=900;
  const r=compare(a,b);assert.equal(r.hitChanges,1);assert.equal(r.focusChanges,1);assert.equal(r.viewportChanges,1);
  assert.match(formatText(r),/800x600 -> 900x600/);assert.match(formatHTML(r),/Hit-test/);
});
test("sample count changes within the same class are evidence, not a difference",()=>{
  const a=route("a"),b=route("a");b.steps[0].focus.clear=1;
  const r=compare(a,b);assert.equal(r.equal,true);assert.equal(r.rows[0].afterSamples,"1/5");
});
test("document and outside document states differ",()=>{
  const r=compare(route({state:"document"}),route({state:"outside-document"}));
  assert.equal(r.focusChanges,1);
});
test("rejects incompatible key sequences",()=>{
  const b=route("a","b");b.steps[1].key="Escape";
  assert.throws(()=>compare(route("a","b"),b),/Incompatible/);
  assert.throws(()=>compare(route("a"),b),/Incompatible/);
});
test("malformed, extra fields, invalid key/sample data rejected",()=>{
  for(const bad of [null,{}, {schema:1,steps:[]}, {...route("a"),extra:true},
    route("<script>"),route({...focus("a"),clear:6}),route({...focus("a"),hit:"none"}),
    route({...focus("a"),extra:1}),route({state:"document",id:"a"})]) {
    assert.throws(()=>validate(bad),RouteError);
  }
  const bad=route("a","b");bad.steps[1].key="A";assert.throws(()=>validate(bad),RouteError);
});
test("capture rejects unsupported key, count and options before pressing anything",async()=>{
  for(const keys of [["A"],new Array(301).fill("Tab")]) await assert.rejects(capture({},keys),RouteError);
  const page={evaluate(){throw Error("unexpected");},keyboard:{press(){throw Error("unexpected");}}};
  await assert.rejects(capture(page,[],{settleMs:-1}),RouteError);
});
test("installed-style CLI exit codes, report and no overwrite",async()=>{
  const dir=await mkdtemp(join(tmpdir(),"route-cli-"));
  try {
    const a=join(dir,"a.json"),b=join(dir,"b.json"),html=join(dir,"report.html");
    await writeFile(a,JSON.stringify(route("a","b")));
    await writeFile(b,JSON.stringify(route("a","c")));
    const run=(...args)=>spawnSync(process.execPath,[new URL("../src/cli.mjs",import.meta.url).pathname,...args],{encoding:"utf8"});
    assert.equal(run("diff",a,a).status,0);
    const diff=run("diff",a,b,"--html",html);
    assert.equal(diff.status,1);assert.match(diff.stdout,/First difference at step 1/);
    const content=await readFile(html,"utf8");assert.match(content,/Baseline → Candidate/);
    assert.equal(run("diff",a,b,"--html",html).status,2);
    assert.equal(await readFile(html,"utf8"),content);
    await writeFile(b,"bad");assert.equal(run("diff",a,b).status,2);
    await writeFile(b," ".repeat(1024*1024+1));assert.equal(run("diff",a,b).status,2);
    assert.equal(run("--help").status,0);
  } finally {await rm(dir,{recursive:true,force:true});}
});
