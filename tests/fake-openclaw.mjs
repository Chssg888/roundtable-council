import process from "node:process";
import { readFile } from "node:fs/promises";
import { fakeRoundtableResponse } from "./fake-roundtable-response.mjs";

if (process.argv.includes("--version")) {
  process.stdout.write("OpenClaw 2026.7.1\n");
  process.exit(0);
}

const messageFileIndex = process.argv.indexOf("--message-file");
const messageIndex = process.argv.indexOf("--message");
const prompt = messageFileIndex >= 0
  ? await readFile(process.argv[messageFileIndex + 1], "utf8")
  : messageIndex >= 0
    ? process.argv[messageIndex + 1]
    : "";
const text = fakeRoundtableResponse(prompt, "OpenClaw 测试成员");
process.stdout.write(JSON.stringify({
  status: "ok",
  result: {
    payloads: [{ text }],
    meta: { durationMs: 5, usage: { input_tokens: 1, output_tokens: 1 } }
  }
}));
