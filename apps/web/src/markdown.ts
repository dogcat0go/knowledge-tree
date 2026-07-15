import MarkdownIt from "markdown-it";
import container from "markdown-it-container";
import { katex } from "@mdit/plugin-katex";

const md = new MarkdownIt({ linkify: true });

md.use(katex);

// ::: demo <组件名>  交互演示插槽：对应演示组件实现后在这里挂载，
// 未实现时降级显示容器内的静态内容（通常是一张示意图）。
md.use(container, "demo", {
  render(tokens: any[], idx: number) {
    if (tokens[idx].nesting === 1) {
      const name = tokens[idx].info.trim().replace(/^demo\s*/, "");
      return `<div class="demo-slot" data-demo="${name}"><div class="demo-slot-label">交互演示 ${name}（规划中，当前为静态示意图）</div>\n`;
    }
    return "</div>\n";
  },
});

// 相对路径图片重写到 /content/<节点目录>/ 下
const defaultImage = md.renderer.rules.image!;
md.renderer.rules.image = (tokens, idx, options, env, self) => {
  const token = tokens[idx];
  const src = token.attrGet("src") ?? "";
  if (env?.baseDir && !/^(https?:)?\/\//.test(src) && !src.startsWith("/")) {
    token.attrSet("src", `/content/${env.baseDir}/${src.replace(/^\.\//, "")}`);
  }
  return defaultImage(tokens, idx, options, env, self);
};

export function renderMarkdown(src: string, baseDir: string): string {
  return md.render(src, { baseDir });
}
