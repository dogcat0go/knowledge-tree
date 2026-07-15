import type { Project } from "../types";

let cache: Project[] | null = null;

export async function loadProjects(): Promise<Project[]> {
  if (!cache) {
    const res = await fetch("/data/tree.json");
    cache = (await res.json()).projects as Project[];
  }
  return cache;
}
