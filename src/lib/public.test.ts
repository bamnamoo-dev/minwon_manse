import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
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
});
