#!/usr/bin/env node
/**
 * read-session.mjs — 把 DeepSeek Harness 的会话记录导出成可读的 markdown 逐字稿。
 *
 * 会话存在 $DSH_HOME/sessions/--<workspace>--/<session-id>/session.v4.jsonl.zstd，
 * 文件是若干段独立 zstd 帧顺序拼接（每次追加写一帧），所以必须逐帧解压再拼文本。
 *
 * 用法:
 *   node read-session.mjs --list [--cwd <path>] [--all] [--limit N]
 *   node read-session.mjs --session <id|latest> [--cwd <path>] [--out <file.md>]
 *                         [--include-tools] [--max-chars N] [--from-seq N] [--to-seq N]
 *   node read-session.mjs --current [--include-tools] [--out <file.md>]
 *
 * 默认只输出用户与助手的文本（丢弃 reasoning、工具 payload、系统提示），
 * 每段带 [seq N · 时间] 锚点，供后续引用。
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { zstdDecompressSync } from "node:zlib";

const DSH_HOME = process.env.DSH_HOME || join(homedir(), ".dsh");
const SESSIONS_ROOT = join(DSH_HOME, "sessions");
const MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);

function parseArgs(argv) {
  const out = { mode: "list", includeTools: false, maxChars: 4000 };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === "--list") out.mode = "list";
    else if (a === "--current") out.mode = "transcript", (out.session = process.env.DSH_SESSION_ID || "latest");
    else if (a === "--session") (out.mode = "transcript"), (out.session = next());
    else if (a === "--cwd") out.cwd = resolve(next());
    else if (a === "--out") out.out = resolve(next());
    else if (a === "--include-tools") out.includeTools = true;
    else if (a === "--keep-injections") out.keepInjections = true;
    else if (a === "--all") out.all = true;
    else if (a === "--limit") out.limit = Number(next());
    else if (a === "--max-chars") out.maxChars = Number(next());
    else if (a === "--from-seq") out.fromSeq = Number(next());
    else if (a === "--to-seq") out.toSeq = Number(next());
    else if (a === "--help" || a === "-h") out.help = true;
    else throw new Error(`unknown argument: ${a}`);
  }
  out.cwd = out.cwd || process.cwd();
  return out;
}

/** 逐帧解压，返回该会话的全部 JSONL 文本。 */
function decodeSession(file) {
  const buf = readFileSync(file);
  const offsets = [];
  let from = 0;
  for (;;) {
    const at = buf.indexOf(MAGIC, from);
    if (at < 0) break;
    offsets.push(at);
    from = at + 4;
  }
  const parts = [];
  for (const at of offsets) {
    try {
      parts.push(decodeFrame(buf.subarray(at)));
    } catch {
      // 压缩流内部偶然出现的魔数——不是帧边界，跳过。
    }
  }
  return parts.join("");
}

function decodeFrame(slice) {
  // zstdDecompressSync 只解第一帧，正好满足"每段一帧"的布局。
  return zstdDecompressSync(slice).toString("utf8");
}

function readRecords(file) {
  const text = decodeSession(file);
  const records = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      records.push(JSON.parse(line));
    } catch {
      // 半截行（写入中断）——跳过。
    }
  }
  return records;
}

function sessionIndex({ includeSubagents = false } = {}) {
  const entries = [];
  for (const dirName of safeReaddir(SESSIONS_ROOT)) {
    const dir = join(SESSIONS_ROOT, dirName);
    if (!isDir(dir)) continue;
    for (const inner of safeReaddir(dir)) {
      const candidateDir = join(dir, inner);
      const file = join(candidateDir, "session.v4.jsonl.zstd");
      if (!isFile(file)) continue;
      const stat = statSync(file);
      let header = null;
      let title = "";
      try {
        const records = readRecords(file);
        header = records.find((r) => r.type === "session") || null;
        for (const r of records) if (r.type === "session/title" && r.data?.title) title = r.data.title;
      } catch {
        continue;
      }
      if (!header) continue;
      if (header.origin === "subagent" && !includeSubagents) continue;
      entries.push({
        id: header.id || inner,
        dir: candidateDir,
        file,
        cwd: header.cwd || "",
        title,
        createdAt: header.createdAt || stat.birthtimeMs,
        size: stat.size,
        origin: header.origin || "user",
        parentSession: header.parentSession || null,
      });
    }
  }
  entries.sort((a, b) => b.createdAt - a.createdAt);
  return entries;
}

const isDir = (p) => {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
};
const isFile = (p) => {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
};
const safeReaddir = (p) => {
  try {
    return readdirSync(p);
  } catch {
    return [];
  }
};

const stamp = (ms) => {
  if (!ms) return "?";
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

const clip = (text, max) => {
  if (!text) return "";
  const t = text.replace(/\r\n/g, "\n").trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max)}\n\n…（截断 ${t.length - max} 字，需要全文就用 --max-chars 放大，或按 seq 段重读）`;
};

// 会话里混着机器注入的"伪用户消息"（运行时上下文、技能目录变更、审批策略变更、
// 后台任务通知、压缩摘要）。它们不是用户说的话，默认不算取料内容。
const INJECTION = [
  /^Current runtime context\./,
  /^The approval policy changed from/,
  /^The available skill catalog changed\./,
  /^\[model changed:/,
  /^This is an automatically generated checkpoint condensing/,
  /^background job [a-z]+-\d+ /,
  /^<system-reminder>/,
  /^<available_skills>/,
];

const isInjection = (text) => INJECTION.some((re) => re.test(text.trimStart()));

const textOf = (content) =>
  (Array.isArray(content) ? content : [])
    .filter((part) => part && part.type === "text" && typeof part.text === "string")
    .map((part) => part.text)
    .join("\n\n");

function renderTranscript(records, opts) {
  const lines = [];
  const inRange = (seq) =>
    (opts.fromSeq === undefined || seq >= opts.fromSeq) && (opts.toSeq === undefined || seq <= opts.toSeq);

  for (const rec of records) {
    const seq = typeof rec.seq === "number" ? rec.seq : "?";
    if (rec.type === "session") {
      lines.push(`<!-- 会话 ${rec.id} · cwd ${rec.cwd} · 起始 ${stamp(rec.createdAt)} -->`);
      continue;
    }
    if (rec.type === "session/title" && rec.data?.title) {
      lines.push(`<!-- 会话标题: ${rec.data.title} -->`);
      continue;
    }
    if (!inRange(seq)) continue;

    if (rec.type === "user/message") {
      const text = textOf(rec.data?.content);
      if (!text) continue;
      if (isInjection(text)) {
        if (opts.keepInjections) {
          lines.push(`> 环境注入（非用户发言）[seq ${seq}]: ${clip(text, 500)}`, "");
        }
        continue;
      }
      lines.push(`## 用户 [seq ${seq} · ${stamp(rec.time)}]`, "", clip(text, opts.maxChars), "");
      continue;
    }
    if (rec.type === "assistant/message") {
      const text = textOf(rec.data?.message?.content);
      if (!text) continue;
      lines.push(`## 助手 [seq ${seq} · ${stamp(rec.time)}]`, "", clip(text, opts.maxChars), "");
      continue;
    }
    if (rec.type === "compaction/summary") {
      const text = textOf(rec.data?.content) || rec.data?.summary || "";
      if (!text) continue;
      lines.push(`> 上下文压缩摘要 [seq ${seq}]: ${clip(text, opts.maxChars)}`, "");
      continue;
    }
    if (opts.includeTools && rec.type === "tool/call") {
      const name = rec.data?.message?.name || rec.data?.name || rec.data?.toolName || "tool";
      const args = rec.data?.message?.arguments ?? rec.data?.arguments ?? rec.data?.input;
      lines.push(`### 工具调用 ${name} [seq ${seq}]`, "", "```json", clip(JSON.stringify(args, null, 2) || "", 1200), "```", "");
      continue;
    }
    if (opts.includeTools && rec.type === "tool/result") {
      const text = textOf(rec.data?.message?.content);
      if (!text) continue;
      lines.push(`### 工具结果 [seq ${seq}]${rec.data?.isError ? "（错误）" : ""}`, "", "```", clip(text, 1200), "```", "");
    }
  }
  return lines.join("\n");
}

function printHelp() {
  console.log(`read-session.mjs — 导出 DSH 会话逐字稿

  --list                 列出会话（默认只看当前工作目录、不含子代理）
  --all                  列全部工作目录
  --cwd <path>           指定工作目录（默认当前目录）
  --session <id|latest>  导出指定会话
  --current              导出本会话（读 $DSH_SESSION_ID）
  --out <file>           写入文件（默认打印到 stdout）
  --include-tools        带上工具调用与结果
  --keep-injections      保留机器注入的伪用户消息（运行时上下文、任务通知等）
  --max-chars <n>        单条消息上限（默认 4000）
  --from-seq/--to-seq    只取 seq 区间`);
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) return printHelp();

  if (opts.mode === "list") {
    const entries = sessionIndex().filter((e) => opts.all || e.cwd === opts.cwd);
    const rows = entries.slice(0, opts.limit || 40).map((e) => ({
      id: e.id,
      title: (e.title || "(无标题)").slice(0, 48),
      time: stamp(e.createdAt),
      kb: Math.round(e.size / 1024),
      cwd: e.cwd,
    }));
    if (!rows.length) {
      console.log(`没有找到会话。查找过的根目录: ${SESSIONS_ROOT}`);
      console.log(`当前工作目录: ${opts.cwd}（用 --all 看全部）`);
      return;
    }
    const head = ["id", "时间", "KB", "标题", "工作目录"];
    console.log(head.join("\t"));
    for (const r of rows) console.log([r.id, r.time, r.kb, r.title, r.cwd].join("\t"));
    console.log(`\n共 ${entries.length} 个会话（可用 --session <id> 导出逐字稿）`);
    return;
  }

  const entries = sessionIndex({ includeSubagents: true });
  let target;
  if (!opts.session || opts.session === "latest") {
    target = entries.filter((e) => e.cwd === opts.cwd && e.origin !== "subagent")[0];
  } else {
    target =
      entries.find((e) => e.id === opts.session) ||
      entries.find((e) => e.id.includes(opts.session)) ||
      entries.find((e) => (e.title || "").includes(opts.session));
  }
  if (!target) {
    console.error(`找不到会话: ${opts.session || "(latest)"}`);
    console.error(`已找到 ${entries.length} 个会话；用 --list --all 查看。`);
    process.exit(2);
  }

  const records = readRecords(target.file);
  const body = renderTranscript(records, opts);
  const header = [
    `# ${target.title || "会话逐字稿"}`,
    "",
    `- 会话 id: \`${target.id}\``,
    `- 工作目录: \`${target.cwd}\``,
    `- 起始时间: ${stamp(target.createdAt)}`,
    `- 记录条数: ${records.length}`,
    `- 导出时间: ${stamp(Date.now())}`,
    "",
    "> 引用格式建议：`会话 " + target.id + " · seq N`。工具调用与 reasoning 默认不导出。",
    "",
  ].join("\n");

  const text = `${header}\n${body}\n`;
  if (opts.out) {
    writeFileSync(opts.out, text, "utf8");
    console.log(`已写入 ${opts.out}（${text.length} 字）`);
  } else {
    process.stdout.write(text);
  }
}

main();
