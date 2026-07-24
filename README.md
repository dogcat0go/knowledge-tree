# knowledge-tree 知识树学习网站

以「项目」为根节点的开源知识树学习网站。内容以 **Markdown + Git** 维护，前端以**技能树**（类游戏技能加点）形式展示，点击节点展开大面板阅读知识点详情，支持 LaTeX 公式与示意图。

## 核心设计：内容与结构分离

- **内容池**：项目目录下的所有 `.md` 文件，每个文件（或文件内章节）是一个知识点。**文件放在哪里不影响树的形状**，目录只是内容的整理方式。
- **结构清单**：`content/<项目>/tree.yaml` 唯一决定树的形状。调整树（移动、排序、复用、移除）只改这一份 yaml，md 内容文件永远不动。

## 目录结构

```
knowledge-tree/
├── apps/
│   └── web/                  # 前端（Vue 3 + Vite + Vue Flow + KaTeX）
├── content/                  # 知识树内容源（Markdown + tree.yaml，唯一数据源）
│   └── <project-id>/         # 一个项目 = 一个目录（根节点）
│       ├── project.md        # 项目元信息 + 简介
│       ├── tree.yaml         # 结构清单：树的形状只由它决定
│       ├── 01-xxx/           # 子目录仅用于整理内容，不影响结构
│       │   ├── some-topic.md # 知识点
│       │   └── assets/       # 图片（SVG 优先，源文件一并提交）
│       └── ...
└── scripts/
    └── build-content.mjs     # 内容池 + tree.yaml -> apps/web/public/data/tree.json
```

## 快速开始

```bash
npm install
npm run dev        # 构建内容 + 启动前端开发服务器
npm run build      # 构建内容 + 打包前端（纯静态，可部署到任意静态托管）
```

## 内容编写规范

每个知识点是一个 `.md` 文件，frontmatter 字段：

| 字段 | 说明 |
|---|---|
| `title` | 节点标题 |
| `level` | 梯度阶数（1/2/3 阶，颜色区分难度） |
| `requires` | 前置知识点 id 列表（文件名去掉 `.md`）；关系保存在数据中，当前版本不渲染连线 |

知识点 id = 文件名去掉 `.md`，**全项目内唯一**（与所在目录无关）。

### 结构清单 tree.yaml

树的形状由 `tree.yaml` 决定，同级顺序即数组顺序：

```yaml
- id: kinematics            # 指向内容节点 kinematics.md，children 挂子节点
  children:
    - displacement-velocity # 字符串条目 = 引用一个知识点（文件 id 或 文件id#章节id）
    - uniform-acceleration
    - projectile-motion
- id: dynamics
  children:
    - newton-laws
    - friction
    - id: projectile-motion # 同一 id 第二次出现 = 引用（知识点复用，内容只维护一份）
      title: 应用：抛体运动  # 可覆盖 title / level / requires 的显示值
```

- 对象条目的 `id` 在内容池中不存在时，作为**纯结构分支节点**（需给 `title`）
- 对象条目可加 `hide: [文件id#章节id, ...]` 隐藏随文件自动展示的章节
- 未挂载到 tree.yaml 的 md 文件不会出现在树上（构建时会打印提示）
- 项目没有 tree.yaml 时退回旧模式：目录层级即树结构

### 章节级知识点（sections）

知识点不一定是整个文件——frontmatter 声明 `sections: true` 后，正文中的每个二级标题（`## `）章节会被拆成该文件节点的**子节点**。标题行尾可用 `{…}` 指定章节属性（空格分隔）：

```markdown
---
title: 摩擦力
sections: true
---

## 滑动摩擦力 {#sliding}
## 静摩擦力 {#static}
## 斜面临界角 {#critical-angle level=3 requires=friction#sliding}
```

- `#xxx`：章节 id，缺省用序号；最终节点 id 为 `<文件id>#<章节id>`（如 `friction#sliding`）
- `level=N`：阶数，缺省继承所在文件的 level
- `requires=a,b`：前置依赖，逗号分隔，引用其他文件用文件 id，引用章节用完整 id

章节默认作为宿主文件节点的子节点展示；在 tree.yaml 里显式引用某个章节 id，可把它挂到树上任何位置（内容仍留在宿主文件里）。

正文为标准 Markdown，另外支持：

- **公式**：行内 `$F = ma$`，块级 `$$...$$`（KaTeX 渲染）
- **图片**：相对路径引用同级 `assets/` 下的图，SVG 优先，可编辑源文件（`.excalidraw` 等）与导出图一并提交
- **交互演示插槽**：`::: demo <组件名>` 容器，对应前端演示组件实现后自动挂载，未实现时显示容器内的静态降级内容

新增知识点 = 新增一个 `.md` 文件（或在现有文件里加一个 `## ` 章节），再到 `tree.yaml` 里挂到想要的位置，提交 PR。

**内容自编译**：`npm run dev` 启动后，`content/` 目录的任何改动都会自动重新编译并刷新浏览器，无需手动执行 `build:content`（由 `apps/web/vite.config.ts` 中的 content-watcher 插件实现）。

## 管理模式（本地可视化维护）

`npm run dev` 状态下，树页面右上角有「管理模式」入口（或直接访问 `/admin/<项目id>`）。管理模式只存在于本地 dev server，**所有操作只改 `tree.yaml`，永远不修改 md 内容文件**（改动会出现在 git diff 里，确认后自行提交）：

| 操作 | 效果（均为 tree.yaml 结构变更） |
|---|---|
| 拖动节点 → 项目根/有子节点的节点上 | 挂为目标的子节点 |
| 拖动节点 → 叶子节点上 | 插到目标后面（同级排序）。目标是随文件自动展示的章节时，宿主的章节列表会先被显式展开进 yaml，此后顺序完全由 yaml 控制 |
| Alt + 拖动 → 任意节点上 | 创建引用（知识点复用，原位置不动） |
| 点击节点 → 面板中「从树中移除」 | 从 tree.yaml 移除该条目，md 文件保留（章节则记入宿主的 `hide`） |

节点 id 与文件位置解耦，因此结构调整不会破坏 `requires` 引用，也无需同步改 id。手工编辑 tree.yaml 效果相同（注意：管理模式保存时 yaml 中的注释不会保留）。

结构操作 API 由 `scripts/admin-api.mjs`（Vite dev 中间件）提供，线上构建不包含。
