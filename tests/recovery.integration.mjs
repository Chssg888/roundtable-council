import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import path from "node:path";
import { createStateStore } from "../state-store.mjs";
import { meetingMinutes } from "../public/minutes.js";

const base = path.resolve(import.meta.dirname, "tmp", randomUUID());
await mkdir(base, { recursive: true });
const statePath = path.join(base, "state.json");
const store = createStateStore(statePath);
const empty = { version: 3, projects: [], agents: [], activeProjectId: null };
for (const damaged of ["{unfinished", "{}", '{"agents":[],"projects":[],"version":100}']) {
  await writeFile(statePath, damaged);
  await assert.rejects(store.initialize(empty));
  assert.equal(await readFile(statePath, "utf8"), damaged);
}
const interrupted = ["meetingSession", "proposalVote", "executionPlan", "implementation"];
const projects = interrupted.map((key, i) => ({
  id: "job-" + i, title: "任务" + i, brief: "恢复测试", participants: [],
  phase: ["deliberation", "deliberation", "voting", "execution"][i],
  messages: [], history: [], [key]: { status: "running", activeAgentIds: ["a"] }
}));
await writeFile(statePath, JSON.stringify({ ...empty, projects }));
const server = spawn(process.execPath, [path.resolve(import.meta.dirname, "../server.mjs")], {
  env: { ...process.env, STATE_PATH: statePath, PORT: "4216" }, stdio: ["ignore", "pipe", "inherit"], windowsHide: true
});
const request = (url, data, headers = {}) => fetch("http://127.0.0.1:4216/api/" + url, {
  method: data ? "POST" : "GET", headers: { "content-type": "application/json", ...headers },
  body: data ? JSON.stringify(data) : undefined
});
try {
  await once(server.stdout, "data", { signal: AbortSignal.timeout(10000) });
  const restored = await (await request("state")).json();
  for (const [i, key] of interrupted.entries()) {
    assert.equal(restored.projects[i][key].status, "error");
    assert.deepEqual(restored.projects[i][key].activeAgentIds, []);
    assert.equal(restored.projects[i].history.at(-1).label, "服务重启");
  }
  assert.equal((await request("projects", { title: "不可写", brief: "禁止跨站" }, { origin: "https://example.org" })).status, 403);
  const concurrent = await Promise.all(Array.from({ length: 10 }, (_, i) => Promise.all([
    request("projects", { title: "并行" + i, brief: "备份与读写一致性" }),
    request("projects/job-0/message", { content: "会长发言" + i }),
    request("state").then(r => r.json())
  ])));
  for (const [created, comment, snapshot] of concurrent) {
    assert.equal(created.status, 201);
    assert.equal(comment.status, 200);
    assert.ok(snapshot.projects.length >= 4);
  }
  const result = await store.read();
  assert.equal(result.projects.length, 14);
  const messages = result.projects.find(p => p.id === "job-0").messages.filter(m => m.sender === "human");
  assert.equal(new Set(messages.map(m => m.content)).size, 10);
  assert.ok(JSON.parse(await readFile(statePath + ".bak", "utf8")).projects.length >= 13);
  const sample = { ...projects[0], collaborationMode: "fast", messages, proposalVote: { status: "passed" }, private: "not-for-export" };
  const minutes = meetingMinutes(sample, []);
  assert.match(minutes, /会长发言9/);
  assert.doesNotMatch(minutes, /表决记录|not-for-export/);
  const formal = meetingMinutes({ ...sample, collaborationMode: "formal",
    proposalVote: { status: "rejected", passed: false, yesVotes: 4, totalVotes: 5,
      votes: [{ agentId: "a", choice: "reject", reason: "验证不充分" }] } }, [{ id: "a", name: "审核员" }]);
  assert.match(formal, /4 \/ 5 票.*未通过/);
  assert.match(formal, /审核员 · 反对/);
  console.log("PASS recovery, concurrent edits, origin protection and minutes");
} finally {
  server.kill();
}
