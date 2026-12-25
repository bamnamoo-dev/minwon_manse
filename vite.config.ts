import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { publicEntryHtml } from "./src/lib/publicEntry";

/**
 * 민원인 화면 전용 진입 파일 (내용은 src/lib/publicEntry.ts)
 * - minwon.html · minwon/index.html: 이 사이트의 `/minwon` · `/minwon/` (GitHub Pages 가 확장자 없이 열어 준다)
 * - public.html: aisen.kr/minwon 프록시용. Next.js(trailingSlash: false) 아래 `/minwon`(끝 슬래시 없음)에서
 *   상대 경로가 깨지지 않도록 자산 경로를 `/minwon/` 기준으로 둔다
 * - 담당자용 dist/index.html 은 바꾸지 않는다
 */
const PUBLIC_ENTRIES = { "minwon.html": "./", "minwon/index.html": "../", "public.html": "/minwon/" };

function publicEntryPlugin(): Plugin {
  return {
    name: "minwon-public-entry",
    apply: "build",
    enforce: "post",
    generateBundle(_options, bundle) {
      const indexAsset = bundle["index.html"];
      if (!indexAsset || indexAsset.type !== "asset" || typeof indexAsset.source !== "string") return;
      for (const [fileName, base] of Object.entries(PUBLIC_ENTRIES))
        this.emitFile({ type: "asset", fileName, source: publicEntryHtml(indexAsset.source, base) });
    },
  };
}

/** 개발 서버에서도 /minwon 을 민원인 화면으로 */
function publicEntryDevPlugin(): Plugin {
  return {
    name: "minwon-public-entry-dev",
    apply: "serve",
    transformIndexHtml: (html, ctx) => (/^\/minwon\/?(\?|$)/.test(ctx.originalUrl ?? "") ? publicEntryHtml(html, "/") : html),
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), publicEntryPlugin(), publicEntryDevPlugin()],
  // 상대 경로 빌드: GitHub Pages(…/minwon_manse/)·nginx·하위 폴더 어디에 올려도 동작 (해시 라우팅이라 서버 설정 불필요)
  base: "./",
  // 개발 서버가 우리 화면만 읽고 감시하게 — 정하지 않으면 폴더 안의 모든 html 을 훑는데,
  // docs/영상/frames 의 브라우저 프로필(파일 수만 개)이 있으면 서버가 응답하지 않는다
  optimizeDeps: { entries: ["index.html"] },
  server: { watch: { ignored: ["**/docs/**", "**/review/**", "**/source/**"] } },
});
