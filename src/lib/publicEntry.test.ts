import { describe, expect, it } from "vitest";
import { publicEntryHtml, publicSiteHref } from "./publicEntry";

const built =
  '<head>\n    <link rel="icon" href="./favicon.svg" />\n    <title>민원만세 — 민원 검색</title>\n    <script type="module" src="./assets/index-a.js"></script>\n    <link rel="stylesheet" href="./assets/index-b.css">\n  </head>';

describe("민원인 화면 진입 파일", () => {
  it("파일 위치에 맞춰 자산 경로와 기준 경로를 바꾼다", () => {
    for (const base of ["./", "../", "/minwon/"]) {
      const html = publicEntryHtml(built, base);
      expect(html).toContain(`window.__PUBLIC_BASE__="${base}"`);
      expect(html).toContain(`src="${base}assets/index-a.js"`);
      expect(html).toContain(`href="${base}assets/index-b.css"`);
      expect(html).toContain(`href="${base}favicon.svg"`);
    }
  });
  it("창 제목은 민원인용", () => expect(publicEntryHtml(built, "./")).toContain("<title>민원 서류 안내</title>"));
});

describe("담당자 화면에서 민원인 화면으로 가는 주소", () => {
  it("첫 화면은 minwon, 상세는 minwon#/별칭 (지금 열린 사이트 기준)", () => {
    expect(new URL(publicSiteHref(), "https://x.kr/#/judge").href).toBe("https://x.kr/minwon");
    expect(new URL(publicSiteHref("cert-graduation"), "https://x.kr/#/m/M02").href).toBe("https://x.kr/minwon#/cert-graduation");
  });
});
