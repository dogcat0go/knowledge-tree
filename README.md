# knowledge-tree 知识树学习网站

以「项目」为根节点的开源知识树学习网站。内容以 **Markdown + Git** 维护，前端以**技能树**（类游戏技能加点）形式展示，点击节点展开大面板阅读知识点详情，支持 LaTeX 公式与示意图。

## 目录结构

```
knowledge-tree/
├── apps/
│   └── web/                  # 前端（Vue 3 + Vite + Vue Flow + KaTeX）
├── content/                  # 知识树内容源（Markdown，唯一数据源）
│   └── <project-id>/         # 一个项目 = 一个目录（根节点）
│       ├── project.md        # 项目元信息 + 简介
│       ├── 01-xxx/           # 子目录 = 分支节点
│       │   ├── _index.md     # 分支节点自身的元信息与介绍
│       │   ├── some-topic.md # 叶子知识点
│       │   └── assets/       # 该分支下的图片（SVG 优先，源文件一并提交）
│       └── ...
└── scripts/
    └── build-content.mjs     # content/ -> apps/web/public/data/tree.json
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
| `order` | 同级排序 |
| `requires` | 前置知识点 id 列表（文件名去掉 `.md`），在树上画依赖连线 |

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

### 引用节点（ref，知识点复用）

同一知识点需要出现在树上多个位置时，**不要复制文本**，用引用占位文件指向原知识点（文件 id 或 `文件id#章节id`）：

```markdown
---
title: 应用：抛体运动   # 可选，缺省继承目标标题
ref: projectile-motion  # 也可以指向章节，如 friction#sliding
order: 3
---
```

构建时引用节点自动获得目标节点的内容（level/requires 未指定时一并继承），文本只维护一份。

正文为标准 Markdown，另外支持：

- **公式**：行内 `$F = ma$`，块级 `$$...$$`（KaTeX 渲染）
- **图片**：相对路径引用同级 `assets/` 下的图，SVG 优先，可编辑源文件（`.excalidraw` 等）与导出图一并提交
- **交互演示插槽**：`::: demo <组件名>` 容器，对应前端演示组件实现后自动挂载，未实现时显示容器内的静态降级内容

新增知识点 = 新增一个 `.md` 文件（或在现有文件里加一个 `## ` 章节）并提交 PR。

**内容自编译**：`npm run dev` 启动后，`content/` 目录的任何改动都会自动重新编译并刷新浏览器，无需手动执行 `build:content`（由 `apps/web/vite.config.ts` 中的 content-watcher 插件实现）。

## 管理模式（本地可视化维护）

`npm run dev` 状态下，树页面右上角有「管理模式」入口（或直接访问 `/admin/<项目id>`）。管理模式只存在于本地 dev server，所有操作直接写 `content/` 下的源文件（改动会出现在 git diff 里，确认后自行提交）：

| 操作 | 效果 |
|---|---|
| 拖动文件节点 → 目录/文件节点上 | 移动 `.md` 到目标目录（正文引用的相对图片自动复制过去） |
| 拖动章节节点 → 文件节点上 | 该 `## ` 章节从源文件剪切、追加到目标文件 |
| Alt + 拖动（文件或章节）→ 任意节点上 | 在目标目录生成 ref 引用占位文件，原文不动 |
| 点击节点 → 面板中「删除节点」 | 删除文件/章节，全项目指向它的 `requires` 自动清理 |

移动或删除节点时，全项目 `requires` / `ref` 中指向它的 id 会自动同步更新（章节移动到新文件后 id 会变化），无需手工修复。

文件操作 API 由 `scripts/admin-api.mjs`（Vite dev 中间件）提供，线上构建不包含。
