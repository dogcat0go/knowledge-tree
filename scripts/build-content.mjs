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
      nodes.push({
        id: entry.name.replace(/\.md$/, ""),
        title: meta.title ?? entry.name,
        level: meta.level ?? 1,
        order: meta.order ?? 0,
        requires: meta.requires ?? [],
        dir: relDir,
        content: body,
        children: [],
      });
    }
  }
  nodes.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  return nodes;
}

function buildProject(projectId) {
  const projectDir = path.join(CONTENT_DIR, projectId);
  const projectFile = path.join(projectDir, "project.md");
  if (!fs.existsSync(projectFile)) return null;
  const { meta, body } = parseMd(projectFile);
  return {
    id: projectId,
    name: meta.name ?? projectId,
    description: meta.description ?? "",
    tree: {
      id: projectId,
      title: meta.name ?? projectId,
      level: 0,
      order: 0,
      requires: [],
      dir: projectId,
      content: body,
      children: buildChildren(projectDir, projectId),
    },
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
