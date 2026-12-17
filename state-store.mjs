import { readFile, writeFile, rename, unlink, mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual as equal } from "node:util";
import path from "node:path";

// Keep the temporary file on the same volume. Readers see either complete version.
export async function writeAtomic(file, text) {
  const temp = path.join(path.dirname(file), "." + path.basename(file) + "." + randomUUID() + ".tmp");
  try {
    await writeFile(temp, text, { flag: "wx", flush: true });
    await rename(temp, file);
  } catch (error) {
    await unlink(temp).catch(() => {});
    throw error;
  }
}

function conflict() {
  throw Object.assign(new Error("任务已在另一个操作中更新，请刷新后重试。"), { statusCode: 409 });
}

// Parallel workers may append messages while a user sends a comment. Other changes
// to the same project require a fresh snapshot, including attempts to revive a deletion.
function mergeProject(base, ours, theirs) {
  if (!theirs) conflict();
  const result = { ...theirs };
  for (const field of new Set([...Object.keys(base), ...Object.keys(ours)])) {
    if (equal(base[field], ours[field])) continue;
    if (equal(base[field], theirs[field])) {
      result[field] = ours[field];
    } else if (["messages", "history"].includes(field) && Array.isArray(base[field])
      && [ours, theirs].every(record => Array.isArray(record[field])
        && equal(record[field].slice(0, base[field].length), base[field]))) {
      result[field] = [...theirs[field], ...ours[field].slice(base[field].length)];
    } else {
      conflict();
    }
  }
  return result;
}

function mergeRecords(base, ours, theirs, projects) {
  const records = new Map(theirs.map(item => [item.id, item]));
  const changes = new Map(ours.map(item => [item.id, item]));
  for (const original of base) {
    const { id } = original;
    const changed = changes.get(id);
    changes.delete(id);
    if (equal(original, changed)) continue;
    const current = records.get(id);
    if (!changed) records.delete(id);
    else if (equal(original, current)) records.set(id, changed);
    else if (projects) records.set(id, mergeProject(original, changed, current));
    else if (!equal(current, changed)) conflict();
  }
  for (const item of changes.values()) {
    if (records.has(item.id) || (!projects && item.configRef?.checksum &&
      theirs.some(existing => existing.configRef?.checksum === item.configRef.checksum))) conflict();
  }
  return projects ? [...changes.values(), ...records.values()] : [...records.values(), ...changes.values()];
}

export function createStateStore(file) {
  const original = new WeakMap();
  let pending = Promise.resolve();

  async function read() {
    const text = await readFile(file, "utf8");
    const state = JSON.parse(text.replace(/^\uFEFF/, ""));
    if (!Array.isArray(state?.projects) || !Array.isArray(state?.agents) || state.version > 3) {
      throw new Error("无法识别会议数据格式，已保留原文件。");
    }
    original.set(state, text);
    return state;
  }

  async function commit(state) {
    const snapshot = original.get(state);
    if (!snapshot) throw new Error("缺少原始会议记录，已取消保存。");
    const current = await read();
    const latest = original.get(current);
    let next = state;
    if (snapshot !== latest) {
      const base = JSON.parse(snapshot.replace(/^\uFEFF/, ""));
      next = {
        ...current,
        agents: mergeRecords(base.agents, state.agents, current.agents, false),
        projects: mergeRecords(base.projects, state.projects, current.projects, true),
        activeProjectId: base.activeProjectId === state.activeProjectId ? current.activeProjectId : state.activeProjectId
      };
      if (!next.projects.some(p => p.id === next.activeProjectId)) next.activeProjectId = next.projects[0]?.id || null;
    }
    const text = JSON.stringify(next, null, 2) + "\n";
    if (text !== latest) {
      await writeAtomic(file + ".bak", latest);
      await writeAtomic(file, text);
    }
    Object.assign(state, next);
    original.set(state, text);
  }

  return {
    async initialize(empty) {
      await mkdir(path.dirname(file), { recursive: true });
      try {
        return await read();
      } catch (error) {
        if (error.code !== "ENOENT") throw new Error("读取会议数据失败，原文件已保留。请检查 " + file + " 和 .bak 备份。", { cause: error });
        const backup = await readFile(file + ".bak", "utf8").catch(err => {
          if (err.code !== "ENOENT") throw err;
          return null;
        });
        if (backup !== null) throw new Error("会议数据文件缺失，请先检查 " + file + ".bak 备份。");
        await writeFile(file, JSON.stringify(empty, null, 2) + "\n", { flag: "wx", flush: true });
        return read();
      }
    },
    read,
    write(state) {
      const result = pending.then(() => commit(state));
      pending = result.catch(() => {});
      return result;
    }
  };
}
