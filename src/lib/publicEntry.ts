/**
 * 민원인 화면 전용 진입 — 담당자 화면과 같은 앱을 `<사이트>/minwon` 에서 민원인 화면으로만 연다.
 * 파일은 vite.config.ts 가 빌드 때 만든다 (window.__PUBLIC_BASE__ 가 있으면 민원인 전용, data.ts isPublicOnly)
 */

/** 빌드된 index.html → 민원인 전용 진입 파일. base: 그 파일에서 본 자산(assets·data·forms) 위치 */
export function publicEntryHtml(html: string, base: string): string {
  return html
    .replace(/(href|src)="(\.?\/)(assets\/|favicon\.svg)/g, `$1="${base}$3`)
    .replace(/<title>[^<]*<\/title>/, "<title>민원 서류 안내</title>")
    .replace("<head>", `<head>\n    <script>window.__PUBLIC_BASE__=${JSON.stringify(base)};</script>`);
}

/** 담당자 화면에서 민원인 화면을 여는 주소 — 도메인을 적지 않고 지금 열린 사이트 기준 상대 주소로 */
export const publicSiteHref = (alias?: string): string => (alias ? `minwon#/${alias}` : "minwon");
