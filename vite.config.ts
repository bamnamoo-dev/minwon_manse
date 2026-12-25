import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

/**
 * 대국민 전용 진입 파일(dist/public.html) 생성 — aisen.kr/minwon 프록시용.
 * - Next.js(trailingSlash: false) 아래 `/minwon`(끝 슬래시 없음)에서 상대 경로 `./assets`가 깨지지 않도록
 *   자산 경로를 `/minwon/` 기준으로 치환하고 `window.__PUBLIC_BASE__`를 주입한다.
 * - 기존 dist/index.html(minwon.aisen.kr)은 전혀 바꾸지 않는다.
 */
function publicEntryPlugin(mountPath = "/minwon/"): Plugin {
  return {
    name: "minwon-public-entry",
    apply: "build",
    enforce: "post",
    generateBundle(_options, bundle) {
      const indexAsset = bundle["index.html"];
      if (!indexAsset || indexAsset.type !== "asset" || typeof indexAsset.source !== "string") return;
      const html = indexAsset.source
        .replace(/(href|src)="(\.?\/)(assets\/|favicon\.svg)/g, `$1="${mountPath}$3`)
        .replace(/<title>[^<]*<\/title>/, "<title>민원 서류 안내</title>")
        .replace("<head>", `<head>\n    <script>window.__PUBLIC_BASE__=${JSON.stringify(mountPath)};</script>`);
      this.emitFile({ type: "asset", fileName: "public.html", source: html });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), publicEntryPlugin("/minwon/")],
  // 상대 경로 빌드: GitHub Pages(…/minwon_manse/)·nginx·하위 폴더 어디에 올려도 동작 (해시 라우팅이라 서버 설정 불필요)
  base: "./",
  // 개발 서버가 우리 화면만 읽고 감시하게 — 정하지 않으면 폴더 안의 모든 html 을 훑는데,
  // docs/영상/frames 의 브라우저 프로필(파일 수만 개)이 있으면 서버가 응답하지 않는다
  optimizeDeps: { entries: ["index.html"] },
  server: { watch: { ignored: ["**/docs/**", "**/review/**", "**/source/**"] } },
});
