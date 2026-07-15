<script setup lang="ts">
import { computed, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import SkillTree from "../components/SkillTree.vue";
import NodeDrawer from "../components/NodeDrawer.vue";
import { loadProjects } from "../composables/useTree";
import type { Project, TreeNode } from "../types";

const route = useRoute();
const router = useRouter();
const project = ref<Project | null>(null);
const status = ref("");
/** 拖放失败/落空时 +1，重挂载 SkillTree 让节点回到布局位置 */
const version = ref(0);

loadProjects().then((ps) => {
  project.value = ps.find((p) => p.id === route.params.project) ?? null;
});

const nodeMap = computed(() => {
  const m = new Map<string, TreeNode>();
  const walk = (n: TreeNode) => {
    m.set(n.id, n);
    n.children.forEach(walk);
  };
  if (project.value) walk(project.value.tree);
  return m;
});
const selected = computed(
  () => nodeMap.value.get(String(route.query.node ?? "")) ?? null,
);

async function api(action: string, payload: Record<string, unknown>) {
  const res = await fetch(`/__admin/${action}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!data.ok) throw new Error(data.error);
}

async function onDrop({
  source,
  target,
  alt,
}: {
  source: TreeNode;
  target: TreeNode | null;
  alt: boolean;
}) {
  version.value++;
  if (!target || target.id === source.id) return;
  try {
    if (alt) {
      if (source.kind !== "file" && source.kind !== "section")
        throw new Error("只有文件或章节可以被引用");
      await api("create-ref", { targetId: source.id, toDir: target.dir });
      status.value = `已在「${target.title}」处创建对「${source.title}」的引用`;
    } else if (source.kind === "file") {
      await api("move-file", {
        file: `${source.dir}/${source.id}.md`,
        toDir: target.dir,
      });
      status.value = `已移动「${source.title}」到 ${target.dir}/`;
    } else if (source.kind === "section") {
      if (target.kind !== "file")
        throw new Error("章节只能拖到文件节点上（合并进该文件）");
      await api("move-section", {
        file: `${source.dir}/${source.id.split("#")[0]}.md`,
        sectionId: source.id.split("#")[1],
        toFile: `${target.dir}/${target.id}.md`,
      });
      status.value = `已把章节「${source.title}」移入「${target.title}」`;
    } else {
      throw new Error("项目/分支目录节点暂不支持拖移");
    }
    // 文件已改动，content-watcher 会自动重编译并刷新页面
  } catch (e) {
    status.value = `操作失败: ${e instanceof Error ? e.message : e}`;
  }
}

async function onDelete() {
  const n = selected.value;
  if (!n) return;
  const hint =
    n.kind === "section"
      ? "将从源文件中删除该章节"
      : "将删除对应 .md 文件（含其中全部章节）";
  if (!confirm(`确定删除「${n.title}」？${hint}，指向它的 requires 引用会一并清理。`))
    return;
  try {
    await api(
      "delete-node",
      n.kind === "section"
        ? {
            file: `${n.dir}/${n.id.split("#")[0]}.md`,
            sectionId: n.id.split("#")[1],
          }
        : { file: `${n.dir}/${n.id}.md` },
    );
    status.value = `已删除「${n.title}」`;
    close();
  } catch (e) {
    status.value = `删除失败: ${e instanceof Error ? e.message : e}`;
  }
}

function select(id: string) {
  router.replace({ query: { node: id } });
}
function close() {
  router.replace({ query: {} });
}
</script>

<template>
  <div class="tree-page">
    <div class="admin-banner">
      <strong>管理模式（本地）</strong>
      <span>
        拖动节点到目标节点上 = 移动（文件→目录 / 章节→文件）；Alt+拖动 = 创建引用；点击节点预览
      </span>
      <span v-if="status" class="admin-status">{{ status }}</span>
      <RouterLink v-if="project" :to="`/tree/${project.id}`" class="admin-exit">
        退出管理
      </RouterLink>
    </div>
    <SkillTree
      v-if="project"
      :key="version"
      :root="project.tree"
      :selected-id="selected?.id ?? null"
      editable
      @select="select"
      @drop="onDrop"
    />
    <p v-else class="tree-loading">加载中…</p>
    <NodeDrawer :node="selected" admin @close="close" @delete="onDelete" />
  </div>
</template>
