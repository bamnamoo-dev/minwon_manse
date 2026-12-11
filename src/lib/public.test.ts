import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { assetBase, isPublicOnly, publicHomeHref, publicMinwonHref, publicPath } from "./data";
import { ruleNeeds } from "./judge";
import type { Bundle, PublicBundle } from "./types";

/* 대국민용 묶음(bundle_public.json) — npm run build-data 로 만든 실제 데이터로 검사 */
let pub: PublicBundle;
let full: Bundle;
const readJson = <T,>(p: string): T => JSON.parse(readFileSync(join(process.cwd(), p), "utf-8"));

beforeAll(() => {
  pub = readJson<PublicBundle>("public/data/bundle_public.json");
  full = readJson<Bundle>("public/data/bundle.json");
});

describe("대국민용 묶음", () => {
  it("담당자용 정보(업무안내·매뉴얼·서식함)가 없다", () => {
    expect(pub).not.toHaveProperty("guides");
    expect(pub).not.toHaveProperty("manuals");
    expect(pub).not.toHaveProperty("formsLibrary");
  });

  it("민원에 담당공무원 확인사항·처리과정이 없다", () => {
    for (const m of pub.minwon) {
      expect(m, m.id).not.toHaveProperty("officerChecks");
      expect(m, m.id).not.toHaveProperty("process");
    }
  });

  it("검수 완료 민원만, 빠짐없이 들어 있다", () => {
    const reviewed = full.minwon.filter((m) => m.reviewed).map((m) => m.id);
    expect(pub.minwon.map((m) => m.id)).toEqual(reviewed);
    expect(pub.minwon.every((m) => m.reviewed)).toBe(true);
  });

  it("별칭은 모두 대국민 묶음 안의 민원을 가리킨다", () => {
    const ids = new Set(pub.minwon.map((m) => m.id));
    for (const [alias, id] of Object.entries(pub.links)) expect(ids.has(id), `${alias} → ${id}`).toBe(true);
  });

  it("졸업증명서 별칭이 졸업증명서 민원으로 이어진다", () => {
    const m = pub.minwon.find((x) => x.id === pub.links["cert-graduation"]);
    expect(m?.title).toBe("졸업증명서 신청");
  });

  it("상황별 버튼은 있는 별칭·분류만 쓴다", () => {
    const cats = new Set(pub.minwon.map((m) => m.category));
    for (const b of pub.quick) {
      for (const a of b.links ?? []) expect(pub.links, `${b.label}: ${a}`).toHaveProperty(a);
      if (b.category) expect(cats.has(b.category), b.label).toBe(true);
    }
  });

  it("판별기에 필요한 연도표·신원확인 규칙은 들어 있다", () => {
    expect(Object.keys(pub.rules.rules).length).toBe(Object.keys(full.rules.rules).length);
    expect(pub.identity.cases.length).toBeGreaterThan(0);
  });

  it("담당자용보다 작다", () => {
    expect(JSON.stringify(pub).length).toBeLessThan(JSON.stringify(full).length * 0.7);
  });

  it("판별기 근거 원문 쪽이 데이터에 있다 (코드에 쪽 번호를 적지 않음)", () => {
    for (const src of [pub.rules.source, pub.identity.source, full.rules.source, full.identity.source]) {
      expect(src.title.length).toBeGreaterThan(1);
      expect(src.pdfPages.length).toBeGreaterThan(0);
    }
  });

  it("담당자 묶음에 안내 주소 복사용 별칭과 기준 주소가 있고 대국민 묶음과 같다", () => {
    expect(full.publicLinks["cert-graduation"]).toBe("M02");
    expect(pub.links).toEqual(full.publicLinks);
    expect(full.publicBaseUrl).toMatch(/^https?:\/\/[^#\s]+[^/#\s]$/);
  });
});

describe("담당자 검수 메모는 민원인 화면에 나가지 않는다", () => {
  const MEMO = /담당자\s?(확인|검수|실무)[^)]*?20\d\d-\d\d-\d\d/;
  it("담당자 묶음에는 메모가 있다 (거르는 대상이 실제로 있는지)", () => {
    const staff = [...full.minwon.flatMap((m) => m.notes), ...Object.values(full.rules.rules).flatMap((r) => r.notes)];
    expect(staff.some((x) => MEMO.test(x))).toBe(true);
  });
  it("대국민 묶음의 참고사항·규칙 메모·신원 확인 근거에는 없다", () => {
    const shown = [
      ...pub.minwon.flatMap((m) => m.notes),
      ...Object.values(pub.rules.rules).flatMap((r) => [...r.notes, ...Object.values(r.cells).map((c) => c.note ?? "")]),
      ...pub.identity.cases.map((c) => c.source ?? ""),
    ];
    expect(shown.filter((x) => MEMO.test(x) || x.includes("담당자 검수") || x.includes("담당자 확인"))).toEqual([]);
  });
  it("메모가 아닌 안내는 남는다 (M01 팩스 수수료 안내)", () => {
    expect(pub.minwon.find((m) => m.id === "M01")?.notes.some((n) => n.includes("FAX"))).toBe(true);
  });
});

describe("위임장 서식 링크 조건 (데이터)", () => {
  it("부모가 성인 자녀를 대리할 때도 필요 서류에 위임장이 있다 → 서식 링크를 보여야 함", () => {
    const name = full.formsCommon?.["위임장"]?.name ?? "";
    expect(name).toBe("위임장");
    const adult = full.identity.cases.find((c) => c.match.visitor === "guardian" && c.match.subjectAgeMin !== undefined);
    expect(adult?.documents.some((d) => d.includes(name))).toBe(true);
  });
});

describe("대국민 판별기 안내 문구 조건", () => {
  it("재학·재직증명서는 연도 입력이 필요 없다 (해와 달 안내 문구를 보이지 않음)", () => {
    expect(ruleNeeds(pub.rules.rules.enrollment_ko).needsDate).toBe(false);
    expect(ruleNeeds(pub.rules.rules.employment).needsDate).toBe(false);
    expect(ruleNeeds(pub.rules.rules.graduation_ko).needsDate).toBe(true);
  });
});

describe("대국민 전용 진입(aisen.kr/minwon) 경로 계산", () => {
  const aliasOf = new Map([["M02", "cert-graduation"]]);
  const g = globalThis as unknown as { window?: { __PUBLIC_BASE__?: string } };
  const prevWindow = g.window;

  afterEach(() => {
    if (prevWindow === undefined) delete g.window;
    else g.window = prevWindow;
  });

  it("기본 진입(minwon.aisen.kr)에서는 #/public 접두사를 쓴다", () => {
    g.window = {};
    expect(isPublicOnly()).toBe(false);
    expect(publicHomeHref()).toBe("#/public");
    expect(publicPath()).toBe("/public");
    expect(publicMinwonHref(aliasOf, "M02")).toBe("#/public/cert-graduation");
    expect(publicMinwonHref(aliasOf, "M21")).toBe("#/public/m/M21");
  });

  it("대국민 전용 진입(__PUBLIC_BASE__='/minwon/')에서는 #/ 접두사와 /minwon/ 자산 경로를 쓴다", () => {
    g.window = { __PUBLIC_BASE__: "/minwon/" };
    expect(isPublicOnly()).toBe(true);
    expect(assetBase()).toBe("/minwon/");
    expect(publicHomeHref()).toBe("#/");
    expect(publicPath()).toBe("/");
    expect(publicMinwonHref(aliasOf, "M02")).toBe("#/cert-graduation");
    expect(publicMinwonHref(aliasOf, "M21")).toBe("#/m/M21");
  });
});
