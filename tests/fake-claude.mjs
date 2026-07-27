import process from "node:process";
import { fakeRoundtableResponse } from "./fake-roundtable-response.mjs";

if (process.argv.includes("--version")) {
  process.stdout.write("Claude Code 1.0.0\n");
  process.exit(0);
}

let prompt = "";
for await (const chunk of process.stdin) prompt += chunk;
const liveCheckMarker = prompt.match(/ROUNDTABLE_OK_[a-fA-F0-9]+/)?.[0];
process.stdout.write(JSON.stringify({
  result: liveCheckMarker || fakeRoundtableResponse(prompt, "Claude Code 测试成员"),
  session_id: "fake-claude-session",
  usage: { input_tokens: 1, output_tokens: 1 },
  total_cost_usd: 0
}));
