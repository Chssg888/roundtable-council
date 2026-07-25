import process from "node:process";
import { fakeRoundtableResponse } from "./fake-roundtable-response.mjs";

if (process.argv[2] === "version" || process.argv.includes("--version")) {
  process.stdout.write("Hermes Agent 1.0.0\n");
  process.exit(0);
}

const promptIndex = process.argv.indexOf("-z");
const prompt = promptIndex >= 0 ? process.argv[promptIndex + 1] : "";
process.stdout.write(`${fakeRoundtableResponse(prompt, "Hermes 测试成员")}\n`);
