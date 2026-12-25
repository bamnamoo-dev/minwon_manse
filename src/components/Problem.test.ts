import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ErrorBoundary, LoadError } from "./Problem";

describe("오류 화면", () => {
  it("데이터를 못 받으면 이유와 다시 시도 버튼", () => {
    const html = renderToStaticMarkup(createElement(LoadError, { message: "데이터를 불러오지 못했습니다 (503)", onRetry: () => {} }));
    expect(html).toContain("데이터를 불러오지 못했습니다 (503)");
    expect(html).toMatch(/<button[^>]*>다시 시도<\/button>/);
  });
  it("화면 오류가 나면 흰 화면 대신 새로고침 안내", () => {
    const b = new ErrorBoundary({ children: "본문" });
    expect(b.render()).toBe("본문");
    b.state = ErrorBoundary.getDerivedStateFromError();
    expect(renderToStaticMarkup(b.render() as never)).toContain("새로고침");
  });
});
