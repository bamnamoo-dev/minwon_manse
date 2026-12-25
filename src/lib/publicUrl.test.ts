import { describe, expect, it } from "vitest";
import { publicUrl } from "./publicUrl";

describe("민원인 안내 주소", () => {
  it("기준 주소가 있으면 그 주소 + 별칭", () => expect(publicUrl("cert-graduation", "https://aisen.kr/minwon", "https://x.kr/")).toBe("https://aisen.kr/minwon#/cert-graduation"));
  it("기준 주소 끝의 / 는 뺀다", () => expect(publicUrl("a", "https://aisen.kr/minwon/", "https://x.kr/")).toBe("https://aisen.kr/minwon#/a"));
  it("기준 주소가 없으면 그 사이트의 #/public", () => expect(publicUrl("a", undefined, "https://x.kr/")).toBe("https://x.kr/#/public/a"));
});
