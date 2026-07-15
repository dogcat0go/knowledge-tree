export interface TreeNode {
  id: string;
  /** project=项目根 branch=目录分支 file=md文件 section=文件内章节 */
  kind: "project" | "branch" | "file" | "section";
  title: string;
  /** 0 = 项目根节点，1/2/3 = 梯度阶数 */
  level: number;
  order: number;
  requires: string[];
  /** 相对 content/ 的目录，用于解析 Markdown 中的相对图片路径 */
  dir: string;
  /** 引用节点：内容复用自该 id 指向的节点 */
  refTo?: string;
  content: string;
  children: TreeNode[];
}

export interface Project {
  id: string;
  name: string;
  description: string;
  tree: TreeNode;
}
