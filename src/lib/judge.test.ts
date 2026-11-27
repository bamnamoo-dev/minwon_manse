import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import {
  ageBands,
  boundaryYears,
  datesFromSel,
  defaultYear,
  emptyDateSel,
  estimateGraduation,
  inAgeBand,
  judgeIdentity,
  judgeRule,
  manAge,
  mergeForPublic,
  parseBirthDigits,
  periodBands,
  withYear,
  type JudgeInput,
  type Ym,
} from "./judge";
import type { Bundle } from "./types";

let b: Bundle;
beforeAll(() => {
  b = JSON.parse(readFileSync(join(process.cwd(), "public/data/bundle.json"), "utf-8"));
});

/** 규칙 하나를 판별해 {채널id: verdict} 로 */
function run(ruleId: string, input: Partial<JudgeInput>) {
  const r = judgeRule(b.rules.rules[ruleId], b.rules.channels, { dates: [], statuses: [], ...input });
  return Object.fromEntries(r.map((x) => [x.channel.id, x.verdict]));
}
const at = (year: number, month?: number) => ({ dates: [{ year, month }] });

describe("졸업증명서(국문) 경계값", () => {
  it("NEIS 1982년 2월부터", () => {
    expect(run("graduation_ko", at(1982, 2)).neis).toBe("ok");
    expect(run("graduation_ko", at(1982, 1)).neis).toBe("no");
    expect(run("graduation_ko", at(1981, 2)).neis).toBe("no");
  });
  it("증명발급시스템 1951-02 ~ 2002-02", () => {
    expect(run("graduation_ko", at(1951, 2)).certSystem).toBe("ok");
    expect(run("graduation_ko", at(1951, 1)).certSystem).toBe("no");
    expect(run("graduation_ko", at(2002, 2)).certSystem).toBe("ok");
    expect(run("graduation_ko", at(2002, 3)).certSystem).toBe("no");
    expect(run("graduation_ko", at(1990, 2)).certSystem).toBe("ok");
  });
  it("FAX·우편은 연도 무관", () => {
    const r = run("graduation_ko", at(1960, 2));
    expect([r.faxEdu, r.faxGu, r.mail]).toEqual(["ok", "ok", "ok"]);
    expect(r.gov24Online).toBe("no");
    expect(r.kiosk).toBe("no");
  });
  it("연도만 입력 + 경계 연도 → 확인 필요", () => {
    expect(run("graduation_ko", at(1982)).neis).toBe("check");
    expect(run("graduation_ko", at(1983)).neis).toBe("ok");
    expect(run("graduation_ko", at(1981)).neis).toBe("no");
  });
  it("연도 미입력 → 입력 요청", () => {
    expect(run("graduation_ko", {}).neis).toBe("need");
  });
});

describe("다른 증명서 경계값", () => {
  it("학교생활기록부 NEIS 2003-02", () => {
    expect(run("record_ko", at(2003, 2)).neis).toBe("ok");
    expect(run("record_ko", at(2003, 1)).neis).toBe("no");
    expect(run("record_ko", at(2002, 2)).certSystem).toBe("ok");
    expect(run("record_ko", at(2002, 2)).neis).toBe("no");
  });
  it("제적증명서 2003-03", () => {
    expect(run("expulsion_ko", at(2003, 3)).neis).toBe("ok");
    expect(run("expulsion_ko", at(2003, 2)).neis).toBe("no");
  });
  it("대입전형용 생기부 2013-02, 무인발급 불가", () => {
    expect(run("record_admission_ko", at(2013, 2)).neis).toBe("ok");
    expect(run("record_admission_ko", at(2013, 1)).neis).toBe("no");
    expect(run("record_admission_ko", at(2020, 2)).kiosk).toBe("no");
  });
  it("영문 성적증명서 2014-03 입학생부터", () => {
    expect(run("transcript_en", at(2014, 3)).neis).toBe("ok");
    expect(run("transcript_en", at(2014, 2)).neis).toBe("no");
  });
  it("교육비납입 납부연도 2010 (연만 있는 기준)", () => {
    expect(run("tuition_paid_ko", at(2010)).neis).toBe("ok");
    expect(run("tuition_paid_ko", at(2009)).neis).toBe("no");
  });
  it("검정고시 1978 합격자부터 (무인발급도 1978 — 담당자 결정)", () => {
    expect(run("ged_pass_ko", at(1978)).neis).toBe("ok");
    expect(run("ged_pass_ko", at(1977)).neis).toBe("no");
    expect(run("ged_pass_ko", at(1980)).kiosk).toBe("ok");
  });
  it("검정고시 합격증서 재교부: 방문·우편·정부24 가능, FAX·무인 불가 (민원 38번 요약표)", () => {
    const r = run("ged_reissue", {});
    expect([r.mail, r.gov24Online, r.gov24Mail]).toEqual(["ok", "ok", "ok"]);
    expect([r.faxEdu, r.faxGu, r.kiosk]).toEqual(["no", "no", "no"]);
    expect(r.neis).toBe("check"); // 합격한 시·도교육청 방문 안내
  });
});

describe("신분 조건", () => {
  it("경력증명서: 재직자는 연도 없이 가능, 퇴직자는 2003년부터", () => {
    expect(run("career", { statuses: ["재직자"] }).neis).toBe("ok");
    expect(run("career", at(2003)).neis).toBe("ok");
    expect(run("career", at(2002)).neis).toBe("no");
  });
  it("재학증명서: 재학생만 NEIS·정부24, FAX는 가능", () => {
    expect(run("enrollment_ko", { statuses: ["재학생"] }).neis).toBe("ok");
    expect(run("enrollment_ko", {}).neis).toBe("no");
    expect(run("enrollment_ko", {}).faxEdu).toBe("ok");
  });
  it("정원외관리 NEIS는 학교별 상이 → 확인 필요", () => {
    expect(run("extra_mgmt_ko", at(2010, 2)).neis).toBe("check");
  });
});

describe("출생연도 → 졸업연도 추정", () => {
  it("고졸: 출생+19, 2월", () => {
    expect(estimateGraduation(1990, "고", 5)).toEqual([{ year: 2009, month: 2 }]);
  });
  it("1~2월생(2002년 이전 출생)은 한 해 앞도 후보", () => {
    expect(estimateGraduation(1990, "고", 1)).toEqual([{ year: 2008, month: 2 }, { year: 2009, month: 2 }]);
    expect(estimateGraduation(2005, "고", 1)).toEqual([{ year: 2024, month: 2 }]);
  });
  it("추정 범위가 경계를 넘으면 확인 필요", () => {
    // 1983년 1월생 고졸 → 2001 또는 2002년 2월 졸업: 증명발급시스템 둘 다 가능
    expect(run("record_ko", { dates: estimateGraduation(1983, "고", 1) }).certSystem).toBe("ok");
    // 1984년 1월생 고졸 → 2002 또는 2003년 2월: NEIS 가능 여부가 갈림
    expect(run("record_ko", { dates: estimateGraduation(1984, "고", 1) }).neis).toBe("check");
  });
});

describe("신청인 신원 확인", () => {
  it("만 나이 계산", () => {
    const today = new Date(2026, 10, 16);
    expect(manAge({ year: 2012, month: 11, day: 16 }, today)).toBe(14);
    expect(manAge({ year: 2012, month: 11, day: 17 }, today)).toBe(13);
  });
  const id = (v: "self" | "guardian" | "proxy", age: number) => {
    const r = judgeIdentity(b.identity, v, age);
    return r.matched ? r.case.id : "unmatched";
  };
  it("본인: 만 14세 이상만 가능 (미만은 신청 불가 — 실무 기준)", () => {
    expect(id("self", 14)).toBe("self");
    expect(id("self", 13)).toBe("self_under14");
    const r = judgeIdentity(b.identity, "self", 10);
    expect(r.matched && r.case.denied).toBe(true);
  });
  it("부모: 미성년 자녀는 법정대리인, 성인 자녀는 위임장+가족관계 증빙 (실무 기준)", () => {
    expect(id("guardian", 18)).toBe("legal_guardian");
    expect(id("guardian", 19)).toBe("guardian_adult");
    const r = judgeIdentity(b.identity, "guardian", 30);
    expect(r.matched && r.case.documents.join()).toMatch(/위임장.*가족관계.*부모.*자녀/);
  });
  it("모든 방문자 × 나이 조합이 규칙에 걸림 (빈칸 없음)", () => {
    for (const v of ["self", "guardian", "proxy"] as const)
      for (let age = 0; age <= 100; age++) expect(judgeIdentity(b.identity, v, age).matched).toBe(true);
  });
  it("대리인: 14세 기준", () => {
    expect(id("proxy", 13)).toBe("proxy_under14");
    expect(id("proxy", 14)).toBe("proxy_14plus");
    expect(id("proxy", 40)).toBe("proxy_14plus");
  });
});

describe("대국민 화면: 같은 창구 묶기 (mergeForPublic)", () => {
  /** 졸업증명서(국문)를 판별해 묶은 뒤 {대국민 이름: verdict} */
  const pub = (input: Partial<JudgeInput>) =>
    Object.fromEntries(
      mergeForPublic(judgeRule(b.rules.rules.graduation_ko, b.rules.channels, { dates: [], statuses: [], ...input })).map((x) => [x.channel.label, x.verdict]),
    );
  const VISIT = "학교·교육청 방문";

  it("NEIS·증명발급시스템이 한 줄로 묶인다", () => {
    const labels = mergeForPublic(judgeRule(b.rules.rules.graduation_ko, b.rules.channels, { dates: [], statuses: [] })).map((x) => x.channel.label);
    expect(labels.filter((l) => l === VISIT)).toHaveLength(1);
    expect(labels).not.toContain("NEIS (교육기관 방문)");
  });
  it("둘 중 하나라도 되면 가능 (1960년 2월: 증명발급시스템만 가능)", () => {
    expect(pub(at(1960, 2))[VISIT]).toBe("ok");
    expect(pub(at(2010, 2))[VISIT]).toBe("ok");
  });
  it("둘 다 안 되면 불가 (1950년 2월)", () => {
    expect(pub(at(1950, 2))[VISIT]).toBe("no");
  });
  it("경계 연도에서 월 모름 → 확인 필요가 가장 나은 판정이면 확인 필요 (1951)", () => {
    expect(pub(at(1951))[VISIT]).toBe("check");
  });
  it("1982 월 모름: NEIS는 확인 필요지만 증명발급시스템이 가능 → 가능", () => {
    expect(pub(at(1982))[VISIT]).toBe("ok");
  });
  it("대국민 안내 말: '연도를 입력하세요' 대신 '시기를 고르세요'", () => {
    const r = mergeForPublic(judgeRule(b.rules.rules.graduation_ko, b.rules.channels, { dates: [], statuses: [] }));
    const reasons = r.map((x) => x.reason).join(" ");
    expect(reasons).not.toContain("연도를 입력하세요");
    expect(reasons).toContain("시기를 고르세요");
  });
  it("묶이지 않는 경로는 그대로", () => {
    expect(pub(at(1960, 2))["무인민원발급기"]).toBe("no");
  });
});

describe("생년월일 숫자 6·8자리", () => {
  const today = new Date(2026, 10, 27); // 2026-11-27
  it("8자리", () => {
    expect(parseBirthDigits("19800325", today)).toEqual({ year: 1980, month: 3, day: 25 });
  });
  it("6자리 — 올해 끝 두 자리 이하는 2000년대, 크면 1900년대", () => {
    expect(parseBirthDigits("800325", today)).toEqual({ year: 1980, month: 3, day: 25 });
    expect(parseBirthDigits("050101", today)).toEqual({ year: 2005, month: 1, day: 1 });
    expect(parseBirthDigits("260101", today)).toEqual({ year: 2026, month: 1, day: 1 });
    expect(parseBirthDigits("271231", today)).toEqual({ year: 1927, month: 12, day: 31 });
  });
  it("없는 날짜·미래·자릿수 오류는 null", () => {
    expect(parseBirthDigits("801332", today)).toBeNull();
    expect(parseBirthDigits("800230", today)).toBeNull();
    expect(parseBirthDigits("19000229", today)).toBeNull(); // 1900년은 윤년 아님
    expect(parseBirthDigits("20000229", today)).toEqual({ year: 2000, month: 2, day: 29 });
    expect(parseBirthDigits("20301231", today)).toBeNull();
    expect(parseBirthDigits("8003", today)).toBeNull();
    expect(parseBirthDigits("1980032", today)).toBeNull();
  });
  it("만 나이 계산과 이어짐 (생일 전후)", () => {
    expect(manAge(parseBirthDigits("19801127", today)!, today)).toBe(46);
    expect(manAge(parseBirthDigits("19801128", today)!, today)).toBe(45);
  });
});

describe("연령대 버튼 (identity.json 에서 자동)", () => {
  it("방문자마다 경계 나이로 나뉜다", () => {
    expect(ageBands(b.identity, "self").map((x) => x.label)).toEqual(["만 14세 미만", "만 14세 이상"]);
    expect(ageBands(b.identity, "guardian").map((x) => x.label)).toEqual(["만 19세 미만", "만 19세 이상"]);
    expect(ageBands(b.identity, "proxy").map((x) => x.label)).toEqual(["만 14세 미만", "만 14세 이상"]);
  });
  it("버튼의 대표 나이로 판정한 결과 = 그 구간 끝 나이로 판정한 결과", () => {
    for (const v of ["self", "guardian", "proxy"] as const) {
      for (const band of ageBands(b.identity, v)) {
        const at = (age: number) => {
          const r = judgeIdentity(b.identity, v, age);
          return r.matched ? r.case.id : "unmatched";
        };
        expect(inAgeBand(band, band.rep)).toBe(true);
        expect(at(band.rep), `${v} ${band.label}`).toBe(at(band.max ?? band.rep + 60));
        expect(at(band.rep), `${v} ${band.label}`).toBe(at(band.min ?? 0));
      }
    }
  });
});

describe("시기 구간 버튼 (issuance_years.json 에서 자동)", () => {
  const verdicts = (ruleId: string, d: Ym) =>
    Object.fromEntries(judgeRule(b.rules.rules[ruleId], b.rules.channels, { dates: [d], statuses: [] }).map((x) => [x.channel.id, x.verdict]));
  const ym = (v: number): Ym => ({ year: Math.floor(v / 12), month: (v % 12) + 1 });

  it("졸업증명서: 경계 1951-02 · 1982-02 · 2002-02(까지) → 4구간, 최근이 위", () => {
    expect(periodBands(b.rules.rules.graduation_ko).map((x) => x.label)).toEqual([
      "2002년 3월부터",
      "1982년 2월 ~ 2002년 2월",
      "1951년 2월 ~ 1982년 1월",
      "1951년 1월까지",
    ]);
  });
  it("연도만 있는 규칙(검정고시 1978)은 연 단위", () => {
    expect(periodBands(b.rules.rules.ged_pass_ko).map((x) => x.label)).toEqual(["1978년부터", "1977년까지"]);
  });
  it("날짜가 필요 없는 규칙은 버튼 없음", () => {
    expect(periodBands(b.rules.rules.enrollment_ko)).toEqual([]);
  });
  it("모든 규칙·모든 구간: 구간 첫 달과 마지막 달의 판정이 같고, '확인 필요'가 나오지 않는다", () => {
    for (const [id, rule] of Object.entries(b.rules.rules)) {
      for (const band of periodBands(rule)) {
        const first = band.start ?? band.end! - 120;
        const last = band.end ?? band.start! + 120;
        const a = verdicts(id, ym(first));
        expect(verdicts(id, band.rep), `${id} ${band.label} 대표`).toEqual(a);
        expect(verdicts(id, ym(last)), `${id} ${band.label} 끝`).toEqual(a);
        // 날짜로 정해지는 칸(from·range)은 구간을 고르면 반드시 확정된다 (△·학교별 칸은 원래 '확인 필요')
        const dated = Object.entries(rule.cells).filter(([, c]) => c.s === "from" || c.s === "range").map(([ch]) => ch);
        for (const ch of dated) expect(a[ch], `${id} ${band.label} ${ch}`).not.toBe("check");
      }
    }
  });
});

describe("연도 직접 입력: 경계 연도에서만 월을 묻는다", () => {
  const rule = () => b.rules.rules.graduation_ko;
  it("경계 연도 목록", () => {
    expect(boundaryYears(rule())).toEqual([1951, 1982, 2002]);
    expect(boundaryYears(b.rules.rules.ged_pass_ko)).toEqual([]); // 연도만 있는 기준은 월 불필요
  });
  it("경계 연도인데 월을 안 고르면 '확인 필요' 유지", () => {
    const d = datesFromSel(rule(), { band: null, year: "1982", month: "" });
    expect(d).toEqual([{ year: 1982, month: undefined }]);
    expect(run("graduation_ko", { dates: d }).neis).toBe("check");
  });
  it("경계 연도에서 월을 고르면 확정", () => {
    expect(run("graduation_ko", { dates: datesFromSel(rule(), { band: null, year: "1982", month: "2" }) }).neis).toBe("ok");
    expect(run("graduation_ko", { dates: datesFromSel(rule(), { band: null, year: "1982", month: "1" }) }).neis).toBe("no");
  });
  it("경계 연도가 아니면 남아 있는 월은 무시 (판정에 영향 없음)", () => {
    expect(datesFromSel(rule(), { band: null, year: "1995", month: "7" })).toEqual([{ year: 1995, month: undefined }]);
  });
  it("구간 버튼을 고르면 대표 연월로", () => {
    expect(datesFromSel(rule(), { ...emptyDateSel, band: 0 })).toEqual([{ year: 2002, month: 3 }]);
  });
  it("연도를 바꾸면 고른 월은 비워진다 — 이어지는 경계 연도(2002→2003)에서 앞 해의 월로 판정되지 않게", () => {
    const rec = b.rules.rules.record_ko;
    expect(boundaryYears(rec)).toEqual(expect.arrayContaining([2002, 2003]));
    const s1 = { band: null, year: "2002", month: "1" };
    const s2 = withYear(s1, "2003");
    expect(s2.month).toBe("");
    expect(datesFromSel(rec, s2)).toEqual([{ year: 2003, month: undefined }]);
    expect(withYear(s1, "2002").month).toBe("1"); // 같은 연도면 그대로
  });
  it("빈 칸 증감 시작 연도 = 가장 최근 기준 연도", () => {
    expect(defaultYear(rule())).toBe(2002);
  });
});
