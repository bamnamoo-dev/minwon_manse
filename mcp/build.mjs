// 빌드: src/*.ts(+ 웹의 src/lib 검색·판정 코드) → dist/*.js 한 파일씩, 데이터 bundle.json 을 dist 에 복사
import { build } from "esbuild";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { execSync } from "node:child_process";

const bundle = "../public/data/bundle.json";
// 데이터는 빌드할 때마다 새로 만든다 — 이미 있는 파일을 그대로 쓰면 편람 데이터를 고친 뒤에도 옛 데이터가 들어갈 수 있다
console.log("data/ → bundle.json 새로 만들기 (웹과 같은 데이터)");
execSync("npx tsx scripts/build_data.ts", { cwd: "..", stdio: "inherit" });
if (!existsSync(bundle)) throw new Error(`${bundle} 을 만들지 못했습니다`);

const common = {
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  external: ["@modelcontextprotocol/sdk", "zod"],
  logLevel: "info",
};
await build({ ...common, entryPoints: ["src/stdio.ts"], outfile: "dist/stdio.js" }); // 첫 줄 #!/usr/bin/env node 는 src/stdio.ts 것이 그대로 남는다
await build({ ...common, entryPoints: ["src/http.ts"], outfile: "dist/http.js" });
// 컨테이너용(Dockerfile): 라이브러리까지 한 파일에 넣어 실행 이미지에 node_modules·npm 을 두지 않는다(취약점 검사 대상을 줄임)
if (process.env.STANDALONE === "1") {
  await build({
    ...common,
    external: [],
    entryPoints: ["src/http.ts"],
    outfile: "dist/server.mjs",
    banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  });
}

mkdirSync("dist", { recursive: true });
copyFileSync(bundle, "dist/bundle.json");
console.log("dist/bundle.json 복사 완료");
