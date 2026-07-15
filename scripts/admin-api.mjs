// 本地管理 API（仅 dev server 存在，不会出现在线上构建里）。
// 所有操作的落点都是 content/ 下的源文件，改动会被 content-watcher 自动重新编译。
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";

const CONTENT_DIR = path.resolve(import.meta.dirname, "..", "content");

function safe(rel) {
  const abs = path.resolve(CONTENT_DIR, rel);
  if (!abs.startsWith(CONTENT_DIR + path.sep)) throw new Error(`路径越界: ${rel}`);
  return abs;
}

/** 与 build-content.mjs 一致的章节 id 规则：{#xxx} 显式 id，否则用序号 */
function sectionKey(headingLine, index) {
  const m = headingLine.match(/\{(.+)\}\s*$/);
  if (m) {
    for (const kv of m[1].trim().split(/\s+/)) {
      if (kv.startsWith("#")) return kv.slice(1);
    }
  }
  return String(index + 1);
}

/** 移动 .md 文件到另一目录；正文里相对引用的图片复制过去（不动原文件，避免影响同目录其他文件） */
function moveFile({ file, toDir }) {
  const srcAbs = safe(file);
  const dstDir = safe(toDir);
  const dstAbs = path.join(dstDir, path.basename(srcAbs));
  if (srcAbs === dstAbs) throw new Error("目标位置与当前相同");
  if (fs.existsSync(dstAbs)) throw new Error("目标目录已存在同名文件");

  const raw = fs.readFileSync(srcAbs, "utf8");
  const srcDir = path.dirname(srcAbs);
  for (const m of raw.matchAll(/!\[[^\]]*\]\((\.\/[^)]+)\)/g)) {
    const a = path.resolve(srcDir, m[1]);
    const b = path.resolve(dstDir, m[1]);
    if (fs.existsSync(a) && !fs.existsSync(b)) {
      fs.mkdirSync(path.dirname(b), { recursive: true });
      fs.copyFileSync(a, b);
    }
  }
  fs.renameSync(srcAbs, dstAbs);
}

/** 从解析后的正文中提取指定章节，返回 { found, rest } */
function extractSection(content, sectionId) {
  const parts = content.split(/^(?=## )/m);
  if (parts[0].startsWith("## ")) parts.unshift("");
  let found = null;
  const kept = [parts[0]];
  parts.slice(1).forEach((chunk, i) => {
    const nl = chunk.indexOf("\n");
    const heading = (nl === -1 ? chunk : chunk.slice(0, nl)).replace(/^##\s*/, "");
    if (!found && sectionKey(heading, i) === String(sectionId)) found = chunk;
    else kept.push(chunk);
  });
  return { found, rest: kept.join("") };
}

/**
 * 全项目同步节点 id 变更：把所有 md 中 requires / ref 里的 oldId 替换为 newId
 * （newId 传 null 表示节点已删除，直接移除该引用）。
 */
function rewriteReferences(projectRoot, oldId, newId) {
  const mapId = (r) => (r === oldId ? (newId ? [newId] : []) : [r]);
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        walk(p);
        continue;
      }
      if (!e.name.endsWith(".md")) continue;
      const f = matter(fs.readFileSync(p, "utf8"));
      let changed = false;

      if (Array.isArray(f.data.requires) && f.data.requires.includes(oldId)) {
        f.data.requires = f.data.requires.flatMap(mapId);
        if (f.data.requires.length === 0) delete f.data.requires;
        changed = true;
      }
      if (f.data.ref === oldId && newId) {
        f.data.ref = newId;
        changed = true;
      }

      // 章节标题行内的 requires=a,b
      const content = f.content.replace(
        /^(##[^\n{]*\{[^}\n]*requires=)([^\s}]+)/gm,
        (line, pre, list) => {
          if (!list.split(",").includes(oldId)) return line;
          changed = true;
          const items = list.split(",").flatMap(mapId);
          return items.length ? `${pre}${items.join(",")}` : pre.replace(/requires=$/, "").trimEnd();
        },
      );
      if (content !== f.content) f.content = content;

      if (changed) fs.writeFileSync(p, matter.stringify(f.content, f.data));
    }
  };
  walk(projectRoot);
}

function projectRootOf(rel) {
  return path.join(CONTENT_DIR, rel.split("/")[0]);
}

/** 把源文件中的一个 ## 章节剪切到目标文件末尾，并同步更新全项目对它的引用 */
function moveSection({ file, sectionId, toFile }) {
  const srcAbs = safe(file);
  const dstAbs = safe(toFile);
  if (srcAbs === dstAbs) throw new Error("章节已在该文件中");

  const src = matter(fs.readFileSync(srcAbs, "utf8"));
  const { found, rest } = extractSection(src.content, sectionId);
  if (!found) throw new Error(`源文件中未找到章节 ${sectionId}`);

  const dst = matter(fs.readFileSync(dstAbs, "utf8"));
  const hasExplicitId = !/^\d+$/.test(String(sectionId));
  // 隐式序号 id：移入后的新序号 = 目标文件已有章节数 + 1
  const newKey = hasExplicitId
    ? sectionId
    : String((dst.content.match(/^## /gm)?.length ?? 0) + 1);

  dst.data.sections = true;
  fs.writeFileSync(
    dstAbs,
    matter.stringify(`${dst.content.trimEnd()}\n\n${found.trim()}\n`, dst.data),
  );
  fs.writeFileSync(srcAbs, matter.stringify(`${rest.trimEnd()}\n`, src.data));

  const oldId = `${path.basename(srcAbs, ".md")}#${sectionId}`;
  const newId = `${path.basename(dstAbs, ".md")}#${newKey}`;
  rewriteReferences(projectRootOf(file), oldId, newId);
}

/** 删除文件节点或章节节点，并清理全项目指向它的 requires */
function deleteNode({ file, sectionId }) {
  const abs = safe(file);
  const base = path.basename(abs, ".md");

  if (sectionId != null) {
    const src = matter(fs.readFileSync(abs, "utf8"));
    const { found, rest } = extractSection(src.content, sectionId);
    if (!found) throw new Error(`未找到章节 ${sectionId}`);
    fs.writeFileSync(abs, matter.stringify(`${rest.trimEnd()}\n`, src.data));
    rewriteReferences(projectRootOf(file), `${base}#${sectionId}`, null);
  } else {
    // 连同文件内全部章节的引用一起清理
    const src = matter(fs.readFileSync(abs, "utf8"));
    fs.rmSync(abs);
    const root = projectRootOf(file);
    rewriteReferences(root, base, null);
    const headings = src.content.match(/^##[^\n]*/gm) ?? [];
    headings.forEach((h, i) => {
      rewriteReferences(root, `${base}#${sectionKey(h.replace(/^##\s*/, ""), i)}`, null);
    });
  }
}

/** 在目标目录创建一个 ref 引用占位文件（复用知识点，原文不动） */
function createRef({ targetId, toDir }) {
  const dstDir = safe(toDir);
  const base =
    targetId.split("#").pop().replace(/[^\w\u4e00-\u9fa5-]/g, "") || "node";
  let name = `${base}-ref.md`;
  for (let i = 2; fs.existsSync(path.join(dstDir, name)); i++) {
    name = `${base}-ref-${i}.md`;
  }
  fs.writeFileSync(path.join(dstDir, name), matter.stringify("", { ref: targetId }));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => (data += c));
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

const HANDLERS = {
  "/move-file": moveFile,
  "/move-section": moveSection,
  "/create-ref": createRef,
  "/delete-node": deleteNode,
};

export function adminApi() {
  return {
    name: "knowledge-tree:admin-api",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__admin", async (req, res) => {
        res.setHeader("content-type", "application/json");
        const handler = HANDLERS[req.url];
        if (req.method !== "POST" || !handler) {
          res.statusCode = 404;
          res.end(JSON.stringify({ ok: false, error: "未知操作" }));
          return;
        }
        try {
          handler(JSON.parse(await readBody(req)));
          res.end(JSON.stringify({ ok: true }));
        } catch (e) {
          res.statusCode = 400;
          res.end(JSON.stringify({ ok: false, error: String(e.message ?? e) }));
        }
      });
    },
  };
}
