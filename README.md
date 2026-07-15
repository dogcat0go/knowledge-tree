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

正文为标准 Markdown，另外支持：

- **公式**：行内 `$F = ma$`，块级 `$$...$$`（KaTeX 渲染）
- **图片**：相对路径引用同级 `assets/` 下的图，SVG 优先，可编辑源文件（`.excalidraw` 等）与导出图一并提交
- **交互演示插槽**：`::: demo <组件名>` 容器，对应前端演示组件实现后自动挂载，未实现时显示容器内的静态降级内容

新增知识点 = 新增一个 `.md` 文件并提交 PR，CI/本地运行 `npm run build:content` 后即可在树上看到。
