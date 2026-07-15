export interface TreeNode {
  id: string;
  title: string;
  /** 0 = 项目根节点，1/2/3 = 梯度阶数 */
  level: number;
  order: number;
  requires: string[];
  /** 相对 content/ 的目录，用于解析 Markdown 中的相对图片路径 */
  dir: string;
  content: string;
  children: TreeNode[];
}

export interface Project {
  id: string;
  name: string;
  description: string;
  tree: TreeNode;
}
