// 本地管理 API（仅 dev server 存在，不会出现在线上构建里）。
// 拖拽/删除等结构操作只读写 content/<project>/tree.yaml，永远不修改 md 内容文件。
import fs from "node:fs";
import path from "node:path";
import { load as yamlLoad, dump as yamlDump } from "js-yaml";
import matter from "gray-matter";

const CONTENT_DIR = path.resolve(import.meta.dirname, "..", "content");

function yamlPath(project) {
  if (!/^[\w-]+$/.test(project)) throw new Error(`非法项目 id: ${project}`);
  const p = path.join(CONTENT_DIR, project, "tree.yaml");
  if (!fs.existsSync(p))
    throw new Error(`项目 ${project} 没有 tree.yaml（目录结构模式不支持在线编辑）`);
  return p;
}

function loadTree(project) {
  return yamlLoad(fs.readFileSync(yamlPath(project), "utf8")) ?? [];
}

function saveTree(project, entries) {
  fs.writeFileSync(
    yamlPath(project),
    yamlDump(entries, { lineWidth: 120, quotingType: '"' }),
  );
}

const entryId = (e) => (typeof e === "string" ? e : e.id);

/** 深度优先查找第一个匹配 id 的条目，返回 { parent, index }；找不到返回 null */
function findEntry(entries, id) {
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (entryId(e) === id) return { parent: entries, index: i };
    if (typeof e === "object" && Array.isArray(e.children)) {
      const hit = findEntry(e.children, id);
      if (hit) return hit;
    }
  }
  return null;
}

/** 把字符串条目升级为对象条目（需要挂 children / hide 时） */
function toObjectEntry(parent, index) {
  const e = parent[index];
  if (typeof e === "string") parent[index] = { id: e };
  return parent[index];
}

/** 只读扫描：在项目目录里找到 <fileId>.md 并列出其章节 id（按正文顺序） */
function listSections(project, fileId) {
  const findFile = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (entry.name === "assets") continue;
        const hit = findFile(path.join(dir, entry.name));
        if (hit) return hit;
      } else if (entry.name === `${fileId}.md`) {
        return path.join(dir, entry.name);
      }
    }
    return null;
  };
  const file = findFile(path.join(CONTENT_DIR, project));
  if (!file) return [];
  const { data, content } = matter(fs.readFileSync(file, "utf8"));
  if (data.sections !== true) return [];
  return content
    .split(/^(?=## )/m)
    .filter((chunk) => chunk.startsWith("## "))
    .map((chunk, i) => {
      const heading = chunk.split("\n")[0];
      const m = heading.match(/\{(.+)\}\s*$/);
      const idAttr = m?.[1].trim().split(/\s+/).find((kv) => kv.startsWith("#"));
      return `${fileId}#${idAttr ? idAttr.slice(1) : i + 1}`;
    });
}

/**
 * 目标是「随宿主自动展示」的章节（yaml 里没有条目）时，把宿主文件的章节列表
 * 显式展开进 yaml（此后顺序完全由 yaml 控制），返回目标章节的新位置。
 * excludeId：正在被移动的节点，不参与展开（避免展开后又插入造成重复）。
 */
function expandHostSections(entries, project, sectionId, excludeId) {
  const hostId = sectionId.split("#")[0];
  const host = findEntry(entries, hostId);
  if (!host) return null;

  // 已在 yaml 其他位置显式挂载的章节保持原位，不重复展开
  const explicit = new Set();
  const collect = (list) => {
    for (const e of list) {
      const id = entryId(e);
      if (id?.includes("#")) explicit.add(id);
      if (typeof e === "object" && Array.isArray(e.children)) collect(e.children);
    }
  };
  collect(entries);

  const e = toObjectEntry(host.parent, host.index);
  const hidden = e.hide ?? [];
  const sections = listSections(project, hostId).filter(
    (s) => s !== excludeId && !hidden.includes(s) && !explicit.has(s),
  );
  e.children = [...sections, ...(e.children ?? [])];
  delete e.hide; // 全部显式化后，隐藏 = 不出现在列表里
  return findEntry(entries, sectionId);
}

/**
 * 移动/复制节点：
 *   position=child 挂为目标的子节点；position=after 插入为目标的后一个兄弟（可用于排序）
 *   copy=true 时不移除原条目（= 创建引用，知识点复用）
 */
function placeNode({ project, id, targetId, position = "child", copy = false }) {
  id = String(id).split("@")[0];
  targetId = String(targetId).split("@")[0];
  if (id === targetId) throw new Error("源和目标相同");
  if (id === project) throw new Error("项目根节点不支持移动");

  const entries = loadTree(project);

  // 取出（或构造）要放置的条目；先移除源，若目标在源的子树里会随之找不到，天然防环
  let moving = id;
  if (!copy) {
    const src = findEntry(entries, id);
    if (src) moving = src.parent.splice(src.index, 1)[0];
  }

  if (targetId === project) {
    entries.push(moving);
  } else {
    let hit = findEntry(entries, targetId);
    if (!hit && targetId.includes("#")) {
      hit = expandHostSections(entries, project, targetId, copy ? null : id);
    }
    if (!hit) throw new Error("目标不存在，或位于被移动节点的子树内");

    if (position === "after") {
      hit.parent.splice(hit.index + 1, 0, moving);
    } else {
      const target = toObjectEntry(hit.parent, hit.index);
      (target.children ??= []).push(moving);
    }
  }
  saveTree(project, entries);
}

/** 从树结构中移除节点（md 内容文件保留不动） */
function removeNode({ project, id }) {
  id = String(id).split("@")[0];
  const entries = loadTree(project);
  const hit = findEntry(entries, id);

  if (hit) {
    hit.parent.splice(hit.index, 1);
  } else if (id.includes("#")) {
    // 随宿主自动展示的章节：在宿主条目上记 hide，列表中隐藏
    const host = findEntry(entries, id.split("#")[0]);
    if (!host) throw new Error(`未找到章节 ${id} 的宿主条目`);
    const e = toObjectEntry(host.parent, host.index);
    (e.hide ??= []).push(id);
  } else {
    throw new Error(`树中未找到节点 ${id}`);
  }
  saveTree(project, entries);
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
  "/place-node": placeNode,
  "/remove-node": removeNode,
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
