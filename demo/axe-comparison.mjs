import {chromium} from "playwright";
import {createRequire} from "node:module";
const require=createRequire(import.meta.url);
const script=require.resolve("axe-core/axe.min.js");
const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:["--no-sandbox"]}:{});
try {
  const page=await browser.newPage({viewport:{width:960,height:680}});
  console.log("Chromium",browser.version(),"axe-core",require("axe-core/package.json").version);
  for(const mode of ["baseline","broken"]){
    await page.goto(new URL("./index.html?mode="+mode,import.meta.url).href);
    await page.locator("#open").focus();
    await page.keyboard.press("Enter");
    await page.addScriptTag({path:script});
    const result=await page.evaluate(async()=> {
      const r=await axe.run(document,{runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]}});
      return {violations:r.violations.map(v=>v.id),incomplete:r.incomplete.map(v=>v.id),passes:r.passes.length,inapplicable:r.inapplicable.length};
    });
    console.log(mode,JSON.stringify(result));
  }
} finally {await browser.close()}
