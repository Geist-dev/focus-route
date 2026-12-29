#!/usr/bin/env node
import {readFile, writeFile, stat} from "node:fs/promises";
import {compare, formatText, formatHTML} from "./index.mjs";
const args=process.argv.slice(2);
const help="Usage: focus-route diff baseline.json candidate.json [--html report.html]\nExit 0: equal; 1: differences; 2: invalid input or error.\n";
async function read(path) {
  if ((await stat(path)).size > 1024*1024) throw Error("Route exceeds the 1 MiB input limit.");
  return JSON.parse(await readFile(path,"utf8"));
}
try {
  if (args.length===1 && ["--help","-h"].includes(args[0])) process.stdout.write(help);
  else {
    if (!(args[0]==="diff" && (args.length===3 || (args.length===5&&args[3]==="--html")))) throw Error(help.trim());
    const report=compare(await read(args[1]),await read(args[2]));
    if(args.length===5) await writeFile(args[4],formatHTML(report),{flag:"wx"});
    process.stdout.write(formatText(report)); process.exitCode=report.equal?0:1;
  }
} catch(err) {
  process.stderr.write("focus-route: "+err.message+"\n");
  process.exitCode=2;
}
