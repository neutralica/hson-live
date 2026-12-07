import type { BuildResult } from "esbuild";
export function build_hosted_bootstrap(): Promise<BuildResult<{ metafile: true; write: false }>>;
