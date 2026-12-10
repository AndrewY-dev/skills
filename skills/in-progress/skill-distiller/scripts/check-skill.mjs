#!/usr/bin/env node
/**
 * check-skill.mjs — 安装前机械校验产出的 skill 目录。
 *
 * 用法:
 *   node check-skill.mjs <skill-dir> [more-dirs...]
 *
 * 查的是"能不能被正确加载与引用"，不是内容好坏:
 *   1. SKILL.md 存在，frontmatter 能被解析，name == 目录名
 *   2. description 非空且 ≤300 字（DSH 只靠它决定是否激活）
 *   3. 六段标记 (R)(I)(A1)(A2)(E)(B) 齐全；路由型入口要求 capabilities/*.md 各自齐全
 *   4. 相对链接指向的文件真实存在
 *   5. 没有残留模板占位符 {{ }} / TODO / XXX
 *
 * 退出码: 0 全部通过；1 有失败项。
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

const MARKERS = ["R", "I", "A1", "A2", "E", "B"];
const PLACEHOLDER = [/\{\{[^}]*\}\}/, /\bTODO\b/, /\bXXX\b/, /<待填/, /待补充/];
// 模板里的尖括号占位符（<slug> <输入> 之类）。HTML 标签不算。
const ANGLE = /<([A-Za-z0-9_\-\u4e00-\u9fa5][A-Za-z0-9_\-\u4e00-\u9fa5 ]{0,30})>/g;
const HTML_TAGS = new Set([
  "a", "b", "i", "u", "p", "br", "hr", "em", "strong", "code", "pre", "kbd", "sub", "sup",
  "ul", "ol", "li", "dl", "dt", "dd", "table", "thead", "tbody", "tr", "td", "th", "div", "span",
  "details", "summary", "blockquote", "img", "h1", "h2", "h3", "h4", "h5", "h6",
]);

function parseFrontmatter(raw) {
  const text = raw.replace(/^\uFEFF/, "");
  if (!text.startsWith("---")) return { ok: false, reason: "文件开头不是 ---" };
  const end = text.indexOf("\n---", 3);
  if (end < 0) return { ok: false, reason: "frontmatter 没有闭合的 ---" };
  const body = text.slice(3, end).trim();
  const fields = {};
  for (const line of body.split(/\r?\n/)) {
    const m = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (!m) continue;
    fields[m[1]] = m[2].replace(/^["']|["']$/g, "").trim();
  }
  // 块标量：description: | 后面缩进的内容
  const block = /^description:\s*[|>]-?\s*$/m.exec(body);
  if (block) {
    const rest = body.slice(block.index + block[0].length).split(/\r?\n/);
    const collected = [];
    for (const line of rest) {
      if (/^\S/.test(line) && line.trim()) break;
      collected.push(line.trim());
    }
    fields.description = collected.join(" ").trim();
  }
  return { ok: true, fields, rest: text.slice(end + 4) };
}

function shapeOf(dir, text) {
  const hasCapabilities = safeDirs(join(dir, "capabilities")).length > 0;
  const router = hasCapabilities || /^##+\s*路由/m.test(text);
  return router ? "router" : "direct";
}

const safeDirs = (p) => {
  try {
    return readdirSync(p).filter((n) => statSync(join(p, n)).isFile());
  } catch {
    return [];
  }
};

function markersIn(text) {
  const found = new Set();
  for (const line of text.split(/\r?\n/)) {
    if (!/^#{1,4}\s/.test(line)) continue;
    for (const m of MARKERS) {
      if (new RegExp(`\\(${m}\\)`).test(line)) found.add(m);
    }
  }
  return found;
}

function checkOne(dir) {
  const problems = [];
  const warnings = [];
  const skillFile = join(dir, "SKILL.md");
  let text;
  try {
    text = readFileSync(skillFile, "utf8");
  } catch {
    return { dir, problems: [`缺少 SKILL.md`], warnings };
  }

  const fm = parseFrontmatter(text);
  if (!fm.ok) {
    problems.push(`frontmatter 无效: ${fm.reason}`);
  } else {
    const { name, description } = fm.fields;
    if (!name) problems.push("frontmatter 缺 name");
    if (name && name !== basename(dir)) problems.push(`name (${name}) 与目录名 (${basename(dir)}) 不一致`);
    if (name && !/^[a-z0-9][a-z0-9-]*$/.test(name)) problems.push(`name 必须是 kebab-case: ${name}`);
    if (!description) problems.push("frontmatter 缺 description");
    else {
      if ([...description].length > 300) problems.push(`description ${[...description].length} 字，超过 300`);
      if (!/[用当在]/.test(description) && !/\bUse\b/i.test(description)) {
        warnings.push("description 没写清触发场景（建议含「用于…」「当…时」）");
      }
    }
  }

  const shape = shapeOf(dir, text);
  const own = markersIn(text);
  if (shape === "direct") {
    const missing = MARKERS.filter((m) => !own.has(m));
    if (own.size === 0) {
      // 一个标记都没有：多半不是本 skill 产出的能力型 skill（比如手写的流程型 skill），不当失败。
      warnings.push("没有六段标记 (R)(I)(A1)(A2)(E)(B)：若这是本 skill 产出的能力卡，说明卡片没写成六段");
    } else if (missing.length) {
      problems.push(`SKILL.md 六段不全，缺: ${missing.map((m) => `(${m})`).join(" ")}`);
    }
  } else {
    const cards = safeDirs(join(dir, "capabilities")).filter((n) => n.endsWith(".md"));
    if (!cards.length) problems.push("路由型入口的 capabilities/ 下没有能力卡");
    for (const card of cards) {
      const cardText = readFileSync(join(dir, "capabilities", card), "utf8");
      const missing = MARKERS.filter((m) => !markersIn(cardText).has(m));
      if (missing.length) problems.push(`capabilities/${card} 缺六段标记: ${missing.join(",")}`);
    }
    if (!/^##+\s*路由/m.test(text)) warnings.push("路由型入口建议有「## 路由」一节（意图 → 能力卡）");
  }

  for (const line of text.split(/\r?\n/)) {
    let flagged = false;
    for (const re of PLACEHOLDER) {
      if (re.test(line)) {
        problems.push(`残留占位符: ${line.trim().slice(0, 60)}`);
        flagged = true;
        break;
      }
    }
    if (flagged) continue;
    // 尖括号占位符只在"本 skill 产出的东西"上查：能力卡（有六段标记）与路由入口。
    // 流程型 skill 用 <章节> <URL> 描述格式是正常的，不查。
    if (shape === "direct" && own.size === 0) continue;
    for (const m of line.matchAll(ANGLE)) {
      const token = m[1].trim();
      if (HTML_TAGS.has(token.toLowerCase())) continue;
      problems.push(`残留尖括号占位符 <${token}>（换成实际值再重跑）: ${line.trim().slice(0, 60)}`);
      break;
    }
  }

  // 相对链接可达性：[](path) 与 [text](path)
  const seen = new Set();
  for (const m of text.matchAll(/\]\(([^)\s]+)\)/g)) {
    const target = m[1];
    if (/^(https?:|mailto:|#)/.test(target) || seen.has(target)) continue;
    seen.add(target);
    const clean = decodeURIComponent(target.split("#")[0]);
    if (!clean) continue;
    const abs = resolve(dirname(skillFile), clean);
    let ok = false;
    try {
      ok = statSync(abs).isFile() || statSync(abs).isDirectory();
    } catch {
      ok = false;
    }
    if (!ok) problems.push(`链接指向不存在的文件: ${target}`);
  }

  if ((text.match(/^#\s+/gm) || []).length > 1) warnings.push("SKILL.md 有多个一级标题");

  const caseFiles = safeDirs(join(dir, "evals"));
  const hasPromptJson = caseFiles.includes("test-prompts.json");
  if (!caseFiles.length) {
    warnings.push("没有 evals/：盲测做了就把用例留下，确实没做要在汇报里写明");
  } else if (!hasPromptJson) {
    warnings.push("evals/ 里没有 test-prompts.json：盲测用例建议按 templates/test-prompts.json 的格式留一份");
  }

  return { dir, shape, problems, warnings };
}

function main() {
  const dirs = process.argv.slice(2).filter((a) => !a.startsWith("-"));
  if (!dirs.length) {
    console.error("用法: node check-skill.mjs <skill-dir> [...]");
    process.exit(2);
  }
  let failed = 0;
  for (const raw of dirs) {
    const dir = resolve(raw);
    const { problems, warnings, shape } = checkOne(dir);
    const label = basename(dir) + (shape ? ` [${shape}]` : "");
    if (!problems.length) {
      console.log(`PASS  ${label}`);
      for (const w of warnings) console.log(`      warn: ${w}`);
    } else {
      failed += 1;
      console.log(`FAIL  ${label}`);
      for (const p of problems) console.log(`      - ${p}`);
      for (const w of warnings) console.log(`      warn: ${w}`);
    }
  }
  process.exit(failed ? 1 : 0);
}

main();
