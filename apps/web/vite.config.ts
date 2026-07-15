import path from "node:path";
import { execFileSync } from "node:child_process";
import { defineConfig, type Plugin } from "vite";
import vue from "@vitejs/plugin-vue";
// @ts-expect-error 无类型声明的本地 mjs 模块
import { adminApi } from "../../scripts/admin-api.mjs";

const CONTENT_DIR = path.resolve(import.meta.dirname, "../../content");
const BUILD_SCRIPT = path.resolve(
  import.meta.dirname,
  "../../scripts/build-content.mjs",
);

// 监听 content/ 目录，任何变动自动重新编译 tree.json 并触发页面刷新
function contentWatcher(): Plugin {
  let timer: ReturnType<typeof setTimeout> | null = null;

  const rebuild = () => {
    try {
      const out = execFileSync(process.execPath, [BUILD_SCRIPT], {
        encoding: "utf8",
      });
      console.log(out.trim());
    } catch (e) {
      console.error("[content-watcher] 内容编译失败:", e);
    }
  };

  return {
    name: "knowledge-tree:content-watcher",
    apply: "serve",
    configureServer(server) {
      rebuild();
      server.watcher.add(CONTENT_DIR);
      const onChange = (file: string) => {
        if (!file.startsWith(CONTENT_DIR)) return;
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          rebuild();
          server.ws.send({ type: "full-reload" });
        }, 200);
      };
      server.watcher.on("add", onChange);
      server.watcher.on("change", onChange);
      server.watcher.on("unlink", onChange);
    },
  };
}

export default defineConfig({
  plugins: [vue(), contentWatcher(), adminApi() as Plugin],
});
