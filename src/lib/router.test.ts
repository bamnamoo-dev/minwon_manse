import { describe, expect, it } from "vitest";
import { parseHash } from "./router";

describe("주소(해시) 읽기", () => {
  it("민원 상세", () => expect(parseHash("#/m/M02").path).toEqual(["m", "M02"]));
  it("한글이 인코딩된 검색어", () => expect(parseHash("#/?q=%EC%A1%B8%EC%97%85").params.get("q")).toBe("졸업"));
  it("빈 주소는 첫 화면", () => expect(parseHash("").path).toEqual([]));
  // 메신저에서 링크가 잘리면 % 뒤가 깨진다 → 오류로 흰 화면이 되지 않고 '찾는 페이지가 없습니다'로 가야 함
  it("깨진 주소도 오류 없이 읽는다", () => expect(parseHash("#/m/%E0%A4%A").path).toEqual(["m", "%E0%A4%A"]));
});
