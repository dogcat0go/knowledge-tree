// 内容与结构分离的构建脚本：
//   内容池 = content/<project>/ 下所有 .md 文件（存放位置不影响树结构）
//   结构   = content/<project>/tree.yaml（树的形状只由它决定）
// 输出 apps/web/public/data/tree.json，并复制 content/ 到 public 供图片引用。
// 兼容：项目没有 tree.yaml 时退回「目录即结构」的旧模式。
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { load as yamlLoad } from "js-yaml";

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

/** 扫描项目目录下全部 .md（不含 project.md/_index.md），构成内容池 */
function scanPool(projectDir, projectId) {
  const pool = new Map();
  const walk = (absDir, relDir) => {
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (entry.name !== "assets") walk(path.join(absDir, entry.name), `${relDir}/${entry.name}`);
        continue;
      }
      if (!entry.name.endsWith(".md")) continue;
      if (entry.name === "project.md" || entry.name === "_index.md") continue;
      const id = entry.name.replace(/\.md$/, "");
      if (pool.has(id)) {
        console.warn(`[build-content] 警告: 内容池中 id "${id}" 重复（${relDir}），后者被忽略`);
        continue;
      }
      const { meta, body } = parseMd(path.join(absDir, entry.name));
      const node = {
        id,
        kind: "file",
        title: meta.title ?? id,
        level: meta.level ?? 1,
        order: meta.order ?? 0,
        requires: meta.requires ?? [],
        dir: relDir,
        content: body,
        children: [],
      };
      if (meta.sections === true) splitSections(node);
      pool.set(id, node);
    }
  };
  walk(projectDir, projectId);
  return pool;
}

/** 从内容池取节点（支持 文件id 或 文件id#章节id） */
function poolGet(pool, id) {
  if (id.includes("#")) {
    const host = pool.get(id.split("#")[0]);
    return host?.children.find((s) => s.id === id) ?? null;
  }
  return pool.get(id) ?? null;
}

/** 按 tree.yaml 组装树 */
function buildFromYaml(entries, pool, projectId) {
  // 在 yaml 中被显式挂载的章节，不再跟随宿主文件自动展示
  const explicitSections = new Set();
  const collect = (list) => {
    for (const e of list ?? []) {
      const id = typeof e === "string" ? e : e.id;
      if (id?.includes("#")) explicitSections.add(id);
      if (typeof e === "object" && e.children) collect(e.children);
    }
  };
  collect(entries);

  const useCount = new Map();

  const materialize = (entry) => {
    const o = typeof entry === "string" ? { id: entry } : entry;
    const src = o.id ? poolGet(pool, o.id) : null;

    let node;
    if (src) {
      const n = useCount.get(o.id) ?? 0;
      useCount.set(o.id, n + 1);
      node = structuredClone(src);
      if (n > 0) {
        // 同一知识点的第 2+ 次出现 = 引用（内容复用，只维护一份）
        node.id = `${o.id}@${n + 1}`;
        node.refTo = o.id;
        node.children = [];
      } else if (node.kind === "file") {
        node.children = node.children.filter(
          (s) => !explicitSections.has(s.id) && !(o.hide ?? []).includes(s.id),
        );
      }
    } else {
      if (o.id) {
        console.warn(`[build-content] 警告: tree.yaml 引用的 "${o.id}" 在内容池中不存在`);
      }
      node = {
        id: o.id ?? o.title ?? "branch",
        kind: "branch",
        title: o.title ?? o.id ?? "未命名分支",
        level: o.level ?? 1,
        order: 0,
        requires: [],
        dir: projectId,
        content: o.id ? `> 内容节点 \`${o.id}\` 未找到。` : "",
        children: [],
      };
    }

    if (o.title) node.title = o.title;
    if (o.level) node.level = Number(o.level);
    if (o.requires) node.requires = o.requires;
    if (o.children) node.children.push(...o.children.map(materialize));
    return node;
  };

  const children = (entries ?? []).map(materialize);

  for (const id of pool.keys()) {
    if (!useCount.has(id)) {
      console.warn(`[build-content] 提示: "${id}" 未挂载到 tree.yaml，不会出现在树上`);
    }
  }
  return children;
}

/** 旧模式（无 tree.yaml）：目录即结构 */
function buildChildrenFromDirs(absDir, relDir) {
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
        children: buildChildrenFromDirs(childAbs, childRel),
      });
    } else if (
      entry.name.endsWith(".md") &&
      entry.name !== "_index.md" &&
      entry.name !== "project.md"
    ) {
      const { meta, body } = parseMd(path.join(absDir, entry.name));
      const node = {
        id: entry.name.replace(/\.md$/, ""),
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

function buildProject(projectId) {
  const projectDir = path.join(CONTENT_DIR, projectId);
  const projectFile = path.join(projectDir, "project.md");
  if (!fs.existsSync(projectFile)) return null;
  const { meta, body } = parseMd(projectFile);

  const yamlFile = path.join(projectDir, "tree.yaml");
  let children;
  if (fs.existsSync(yamlFile)) {
    const entries = yamlLoad(fs.readFileSync(yamlFile, "utf8"));
    children = buildFromYaml(entries, scanPool(projectDir, projectId), projectId);
  } else {
    children = buildChildrenFromDirs(projectDir, projectId);
  }

  return {
    id: projectId,
    name: meta.name ?? projectId,
    description: meta.description ?? "",
    tree: {
      id: projectId,
      kind: "project",
      title: meta.name ?? projectId,
      level: 0,
      order: 0,
      requires: [],
      dir: projectId,
      content: body,
      children,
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
