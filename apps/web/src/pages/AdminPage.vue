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
  if (!target || target.id === source.id || !project.value) return;
  try {
    if (source.kind === "project") throw new Error("项目根节点不支持拖移");
    // 结构操作只改 tree.yaml：拖到项目根/有子节点的节点上 = 挂为子节点，
    // 拖到叶子节点上 = 插入为其后一个兄弟（排序）；Alt = 复制引用
    const position =
      target.kind === "project" || target.children.length > 0
        ? "child"
        : "after";
    await api("place-node", {
      project: project.value.id,
      id: source.id,
      targetId: target.id,
      position,
      copy: alt,
    });
    status.value = alt
      ? `已在「${target.title}」处创建对「${source.title}」的引用`
      : position === "child"
        ? `已把「${source.title}」挂到「${target.title}」下`
        : `已把「${source.title}」移到「${target.title}」之后`;
    // tree.yaml 已改动，content-watcher 会自动重编译并刷新页面
  } catch (e) {
    status.value = `操作失败: ${e instanceof Error ? e.message : e}`;
  }
}

async function onDelete() {
  const n = selected.value;
  if (!n || !project.value) return;
  if (
    !confirm(
      `确定把「${n.title}」从树结构中移除？只改 tree.yaml，md 内容文件保留不动。`,
    )
  )
    return;
  try {
    await api("remove-node", { project: project.value.id, id: n.id });
    status.value = `已从树中移除「${n.title}」（内容文件保留）`;
    close();
  } catch (e) {
    status.value = `移除失败: ${e instanceof Error ? e.message : e}`;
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
        所有操作只改 tree.yaml，不动 md 文件。拖到分支/项目上 = 挂为子节点；拖到叶子上 = 排到它后面；Alt+拖动 = 复制引用；点击节点可预览/移除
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
