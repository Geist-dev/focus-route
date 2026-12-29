import {chromium} from "playwright";
import {mkdir,writeFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {capture,compare,formatHTML,formatText} from "../src/index.mjs";
const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:["--no-sandbox"]}:{});
const output=fileURLToPath(new URL("./output/",import.meta.url));
await mkdir(output,{recursive:true});
try {
  const page=await browser.newPage({viewport:{width:960,height:680}});
  const keys=["Enter","Tab","Tab","Tab","Shift+Tab","Escape"];
  async function run(mode) {
    await page.goto(new URL("./index.html?mode="+mode,import.meta.url).href);
    await page.locator("#open").focus();
    return capture(page,keys);
  }
  const baseline=await run("baseline"),candidate=await run("broken");
  const report=compare(baseline,candidate);
  await writeFile(output+"baseline.json",JSON.stringify(baseline,null,2));
  await writeFile(output+"candidate.json",JSON.stringify(candidate,null,2));
  await writeFile(output+"report.html",formatHTML(report));
  console.log(formatText(report));
  if(report.equal) throw Error("Planted regression did not reproduce.");
  await page.goto(new URL("./output/report.html",import.meta.url).href);
  await page.screenshot({path:output+"report.png",fullPage:true});
} finally { await browser.close(); }
