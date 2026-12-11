import type { BuildResult } from "esbuild";
export function build_hosted_bootstrap(profile?: "public" | "ordinary"): Promise<BuildResult<{ metafile: true; write: false }>>;
