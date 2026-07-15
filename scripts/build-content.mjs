// 扫描 content/ 目录，把 Markdown 知识树编译成 apps/web/public/data/tree.json，
// 并将整个 content 目录复制到 apps/web/public/content 供前端引用图片等资源。
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";

const ROOT = path.resolve(import.meta.dirname, "..");
const CONTENT_DIR = path.join(ROOT, "content");
const PUBLIC_DIR = path.join(ROOT, "apps", "web", "public");

function parseMd(file) {
  const { data, content } = matter(fs.readFileSync(file, "utf8"));
  return { meta: data, body: content.trim() };
}

/**
 * 把一个文件节点的正文按二级标题（## ）拆成章节子节点。
 * 仅当 frontmatter 里声明 sections: true 时启用。
 *
 * 标题行尾可以用 {…} 指定章节属性，空格分隔：
 *   ## 静摩擦力 {#static level=2 requires=friction#sliding}
 * 其中 #xxx 是章节 id（缺省用序号），最终节点 id 为 <文件id>#<章节id>。
 */
function splitSections(node) {
  const parts = node.content.split(/^(?=## )/m);
  // 正文直接以 ## 开头时，split 不会产生空的首片段，手动补上空介绍段
  if (parts[0].startsWith("## ")) parts.unshift("");
  if (parts.length <= 1) return;
  node.content = parts[0].trim();
  node.children = parts.slice(1).map((chunk, i) => {
    const nl = chunk.indexOf("\n");
    let heading = (nl === -1 ? chunk : chunk.slice(0, nl))
      .replace(/^##\s+/, "")
      .trim();
    const body = nl === -1 ? "" : chunk.slice(nl + 1).trim();

    const attrs = {};
    const m = heading.match(/\{(.+)\}\s*$/);
    if (m) {
      heading = heading.slice(0, m.index).trim();
      for (const kv of m[1].trim().split(/\s+/)) {
        if (kv.startsWith("#")) attrs.id = kv.slice(1);
        else {
          const [k, v] = kv.split("=");
          attrs[k] = v;
        }
      }
    }
    return {
      id: `${node.id}#${attrs.id ?? i + 1}`,
      kind: "section",
      title: heading,
      level: attrs.level ? Number(attrs.level) : node.level,
      order: i + 1,
      requires: attrs.requires ? attrs.requires.split(",") : [],
      dir: node.dir,
      content: body,
      children: [],
    };
  });
}

/**
 * 递归构建某个目录下的子节点列表。
 * 目录 = 分支节点（元信息取自 _index.md），普通 .md 文件 = 叶子节点。
 */
function buildChildren(absDir, relDir) {
  const nodes = [];
  for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (entry.name === "assets") continue;
      const childAbs = path.join(absDir, entry.name);
      const childRel = `${relDir}/${entry.name}`;
      const indexFile = path.join(childAbs, "_index.md");
      const { meta, body } = fs.existsSync(indexFile)
        ? parseMd(indexFile)
        : { meta: {}, body: "" };
      nodes.push({
        id: entry.name,
        kind: "branch",
        title: meta.title ?? entry.name,
        level: meta.level ?? 1,
        order: meta.order ?? 0,
        requires: meta.requires ?? [],
        dir: childRel,
        content: body,
        children: buildChildren(childAbs, childRel),
      });
    } else if (
      entry.name.endsWith(".md") &&
      entry.name !== "_index.md" &&
      entry.name !== "project.md"
    ) {
      const { meta, body } = parseMd(path.join(absDir, entry.name));
      const id = entry.name.replace(/\.md$/, "");
      if (meta.ref) {
        // 引用占位节点：内容复用自 ref 指向的节点（文件 id 或 文件id#章节id），
        // 未显式给出的字段（title/level/requires）在 resolveRefs 时继承目标节点
        nodes.push({
          id,
          kind: "file",
          refTo: String(meta.ref),
          title: meta.title ?? null,
          level: meta.level ?? null,
          order: meta.order ?? 0,
          requires: meta.requires ?? null,
          dir: relDir,
          content: "",
          children: [],
        });
        continue;
      }
      const node = {
        id,
        kind: "file",
        title: meta.title ?? entry.name,
        level: meta.level ?? 1,
        order: meta.order ?? 0,
        requires: meta.requires ?? [],
        dir: relDir,
        content: body,
        children: [],
      };
      if (meta.sections === true) splitSections(node);
      nodes.push(node);
    }
  }
  nodes.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  return nodes;
}

/** 解析项目内的 ref 引用节点：内容始终取自目标节点，元信息未指定时继承。 */
function resolveRefs(root) {
  const map = new Map();
  (function walk(n) {
    map.set(n.id, n);
    n.children.forEach(walk);
  })(root);

  for (const n of map.values()) {
    if (!n.refTo) continue;
    const target = map.get(n.refTo);
    if (!target || target.refTo) {
      console.warn(
        `[build-content] 警告: 节点 ${n.id} 引用的 "${n.refTo}" 不存在或本身也是引用，已跳过`,
      );
      n.title ??= n.id;
      n.level ??= 1;
      n.requires ??= [];
      n.content = `> 引用的节点 \`${n.refTo}\` 未找到。`;
      continue;
    }
    n.title ??= target.title;
    n.level ??= target.level;
    n.requires ??= target.requires;
    n.content = target.content;
    n.dir = target.dir; // 图片相对路径按目标节点所在目录解析
  }
}

function buildProject(projectId) {
  const projectDir = path.join(CONTENT_DIR, projectId);
  const projectFile = path.join(projectDir, "project.md");
  if (!fs.existsSync(projectFile)) return null;
  const { meta, body } = parseMd(projectFile);
  const tree = {
    id: projectId,
    kind: "project",
    title: meta.name ?? projectId,
    level: 0,
    order: 0,
    requires: [],
    dir: projectId,
    content: body,
    children: buildChildren(projectDir, projectId),
  };
  resolveRefs(tree);
  return {
    id: projectId,
    name: meta.name ?? projectId,
    description: meta.description ?? "",
    tree,
  };
}

const projects = fs
  .readdirSync(CONTENT_DIR, { withFileTypes: true })
  .filter((e) => e.isDirectory())
  .map((e) => buildProject(e.name))
  .filter(Boolean);

const outFile = path.join(PUBLIC_DIR, "data", "tree.json");
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(
  outFile,
  JSON.stringify({ generatedAt: new Date().toISOString(), projects }, null, 2),
);

// 复制内容目录（主要为了图片等静态资源）
const contentOut = path.join(PUBLIC_DIR, "content");
fs.rmSync(contentOut, { recursive: true, force: true });
fs.cpSync(CONTENT_DIR, contentOut, { recursive: true });

const count = (n) => 1 + n.children.reduce((s, c) => s + count(c), 0);
for (const p of projects) {
  console.log(`[build-content] ${p.name} (${p.id}): ${count(p.tree)} 个节点`);
}
console.log(`[build-content] 已生成 ${path.relative(ROOT, outFile)}`);
