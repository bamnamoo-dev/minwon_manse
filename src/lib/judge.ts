/**
 * 판별기 — 연도별 발급경로(data/rules/issuance_years.json), 신청인 신원 확인(data/rules/identity.json)
 * 규칙 데이터만 해석하고, 연도·서류 같은 민원 내용은 코드에 넣지 않는다.
 * 입력값(연도·나이)은 화면 안에서만 쓰이고 저장·전송하지 않는다.
 */
import type { Channel, Gov24, Gov24Link, IdentityRules, Rule, RuleCell } from "./types";

/* ---------------- 연월 ---------------- */

export interface Ym {
  year: number;
  /** 1~12, 모르면 undefined */
  month?: number;
}

/** "2003-02" / "2003" → 비교용 숫자 (연만 있으면 그해 1월) */
export function ymValue(s: string): { v: number; hasMonth: boolean } {
  const [y, m] = s.split("-").map(Number);
  return { v: y * 12 + ((m || 1) - 1), hasMonth: !!m };
}

export const fmtYm = (s?: string) =>
  !s ? "" : s.length === 4 ? `${s}년` : `${s.slice(0, 4)}년 ${Number(s.slice(5))}월`;

/* ---------------- 연도별 발급경로 ---------------- */

export type Verdict = "ok" | "no" | "check" | "need";

export interface CellResult {
  channel: Channel;
  verdict: Verdict;
  reason: string;
}

export interface JudgeInput {
  /** 기준 연월(졸업·제적·합격·퇴직 등). 여러 개면 "추정 범위"(예: 빠른년생) — 결과가 갈리면 '확인 필요' */
  dates: Ym[];
  /** 해당하는 신분 (재학생, 재학생(졸업예정자), 재직자, 퇴직예정자) */
  statuses: string[];
}

/** 연월 하나와 기준(from/to) 비교: 월을 모르는데 경계 연도면 판단 보류 */
function cmp(d: Ym, bound: string): -1 | 0 | 1 | null {
  const b = ymValue(bound);
  const by = Math.floor(b.v / 12);
  if (d.month === undefined) {
    if (d.year < by) return -1;
    if (d.year > by) return 1;
    return b.hasMonth ? null : 0; // 같은 해 + 기준에 월이 있으면 월을 알아야 함
  }
  const v = d.year * 12 + d.month - 1;
  return v < b.v ? -1 : v > b.v ? 1 : 0;
}

function dateVerdict(c: RuleCell, d: Ym): Verdict {
  if (c.s === "from") {
    const r = cmp(d, c.from!);
    return r === null ? "check" : r >= 0 ? "ok" : "no";
  }
  if (c.s === "range") {
    const a = cmp(d, c.from!);
    const b = cmp(d, c.to!);
    if (a === null || b === null) return a === -1 || b === 1 ? "no" : "check";
    return a >= 0 && b <= 0 ? "ok" : "no";
  }
  return "check";
}

export function judgeCell(c: RuleCell | undefined, input: JudgeInput): { verdict: Verdict; reason: string } {
  const note = c?.note ? ` — ${c.note}` : "";
  if (!c) return { verdict: "check", reason: "규칙 없음" };
  const statusHit = c.status?.find((s) => input.statuses.includes(s));
  switch (c.s) {
    case "yes":
      return { verdict: "ok", reason: "연도 제한 없음" + note };
    case "no":
      return { verdict: "no", reason: "이 방법으로는 발급 불가" + note };
    case "partial":
      return { verdict: "check", reason: (c.note ?? "일부 가능") + " (해당 학교·기관에 확인)" };
    case "text":
      return { verdict: "check", reason: c.note ?? "" };
    case "status":
      if (statusHit) return { verdict: "ok", reason: `${statusHit}이므로 가능` + note };
      return { verdict: "no", reason: `${c.status!.join("·")}만 가능` + note };
    case "from":
    case "range": {
      if (statusHit) return { verdict: "ok", reason: `${statusHit}이므로 가능` + note };
      const range = c.s === "from" ? `${fmtYm(c.from)} 이후` : `${fmtYm(c.from)} ~ ${fmtYm(c.to)}`;
      if (!input.dates.length) return { verdict: "need", reason: `${range}만 가능 — 연도를 입력하세요` + note };
      const vs = input.dates.map((d) => dateVerdict(c, d));
      const all = new Set(vs);
      if (all.size === 1 && !all.has("check")) {
        const v = vs[0];
        return { verdict: v, reason: (v === "ok" ? `${range} 해당` : `${range}만 가능`) + note };
      }
      return { verdict: "check", reason: `${range}만 가능 — 경계 연도라 정확한 연월 확인 필요` + note };
    }
  }
}

export function judgeRule(rule: Rule, channels: Channel[], input: JudgeInput): CellResult[] {
  return channels.map((ch) => ({ channel: ch, ...judgeCell(rule.cells[ch.id], input) }));
}

/** 이 규칙에 연월 입력이 필요한지, 어떤 신분 선택지가 있는지 */
export function ruleNeeds(rule: Rule): { needsDate: boolean; basisLabel: string; statuses: string[] } {
  const cells = Object.values(rule.cells);
  const needsDate = cells.some((c) => c.s === "from" || c.s === "range");
  const statuses = [...new Set(cells.flatMap((c) => c.status ?? []))];
  return { needsDate, basisLabel: rule.basis, statuses };
}

/* ---------------- 출생연도 → 졸업연도 추정 ---------------- */

/** 신원 확인(①)에서 입력한 생년월일 → 발급 경로(③) 출생연도 자동 입력용 */
export interface BirthHint {
  year: number;
  month?: number;
}

export type SchoolLevel = "초" | "중" | "고";
const GRAD_OFFSET: Record<SchoolLevel, number> = { 초: 13, 중: 16, 고: 19 };

/**
 * 출생연도로 졸업연월(2월) 추정. 정규 진학 기준이며 유급·조기입학·검정고시 등은 반영하지 못한다.
 * 1~2월생("빠른년생")은 2008년까지 한 해 일찍 입학할 수 있었으므로 한 해 앞도 후보로 둔다
 * (생월을 모르면 1~2월생 가능성을 포함).
 */
export function estimateGraduation(birthYear: number, level: SchoolLevel, birthMonth?: number): Ym[] {
  const y = birthYear + GRAD_OFFSET[level];
  const early = (birthMonth === undefined || birthMonth <= 2) && birthYear <= 2002;
  return early ? [{ year: y - 1, month: 2 }, { year: y, month: 2 }] : [{ year: y, month: 2 }];
}

/* ---------------- 신청인 신원 확인(대리 발급) ---------------- */

export type Visitor = "self" | "guardian" | "proxy";

/** 만 나이 (기준일 today) */
export function manAge(birth: { year: number; month: number; day: number }, today = new Date()): number {
  let age = today.getFullYear() - birth.year;
  const m = today.getMonth() + 1;
  if (m < birth.month || (m === birth.month && today.getDate() < birth.day)) age--;
  return age;
}

export function judgeIdentity(rules: IdentityRules, visitor: Visitor, age: number) {
  const hit = rules.cases.find(
    (c) =>
      c.match.visitor === visitor &&
      (c.match.subjectAgeMin === undefined || age >= c.match.subjectAgeMin) &&
      (c.match.subjectAgeMax === undefined || age <= c.match.subjectAgeMax),
  );
  if (hit) return { matched: true as const, case: hit };
  const label = visitor === "self" ? "본인" : visitor === "guardian" ? "법정대리인" : "대리인";
  const note = rules.unmatched.find((u) => u.case.startsWith(label))?.note ?? "편람 표에 없는 경우 — 담당자 확인 필요";
  return { matched: false as const, note };
}

/* ---------------- 안내 멘트 ---------------- */

const EASY_ORDER = ["gov24Online", "kiosk", "neis", "certSystem", "faxEdu", "faxGu", "gov24Mail", "mail"];

export function guideMessage(rule: Rule, results: CellResult[], basisText: string): string {
  const ok = results.filter((r) => r.verdict === "ok").sort((a, b) => EASY_ORDER.indexOf(a.channel.id) - EASY_ORDER.indexOf(b.channel.id));
  const check = results.filter((r) => r.verdict === "check");
  const no = results.filter((r) => r.verdict === "no");
  const lines: string[] = [];
  lines.push(`[${rule.label}] ${basisText}`);
  if (ok.length) lines.push(`○ 발급 가능: ${ok.map((r) => r.channel.label).join(", ")}`);
  if (check.length) lines.push(`△ 확인 필요: ${check.map((r) => r.channel.label).join(", ")}`);
  if (no.length) lines.push(`× 발급 불가: ${no.map((r) => r.channel.label).join(", ")}`);
  if (!ok.length && !check.length) lines.push("안내 가능한 발급 방법이 없습니다. 담당 부서에 확인해 주세요.");
  lines.push("※ 방문 시 신분증을 지참해 주세요. 대리인은 위임장 등이 필요합니다.");
  return lines.join("\n");
}

/* 대국민 화면용: 민원인에게는 같은 곳인 경로(예: NEIS·증명발급시스템 → 학교·교육청 방문)를 한 줄로 묶는다.
   묶인 줄의 판정은 그중 가장 나은 것(가능 > 확인 필요 > 연도 입력 > 불가) — 둘 중 하나라도 되면 그 창구에서 발급된다 */
const BEST: Verdict[] = ["ok", "check", "need", "no"];
export function mergeForPublic(results: CellResult[]): CellResult[] {
  const groups = new Map<string, CellResult[]>();
  for (const r of results) groups.set(r.channel.publicLabel, [...(groups.get(r.channel.publicLabel) ?? []), r]);
  return [...groups].map(([label, rs]) => {
    const verdict = BEST.find((v) => rs.some((r) => r.verdict === v))!;
    // 대국민 화면은 연도를 버튼(시기 구간)으로 고르므로 안내 말도 맞춘다
    const reasons = [...new Set(rs.filter((r) => r.verdict === verdict).map((r) => r.reason.replace("연도를 입력하세요", "시기를 고르세요")))];
    // 뒤 문구가 같으면 한 번만 (예: "A — 연도를 입력하세요 / B — 연도를 입력하세요" → "A, B — 연도를 입력하세요")
    const tails = new Set(reasons.map((x) => x.split(" — ")[1]));
    const tail = reasons.length > 1 && tails.size === 1 ? [...tails][0] : undefined;
    const reason = tail ? `${reasons.map((x) => x.split(" — ")[0]).join(", ")} — ${tail}` : reasons.join(" / ");
    return { channel: { ...rs[0].channel, label }, verdict, reason };
  });
}

/** 대국민 화면 목록 순서: 되는 방법 먼저, 그 안에서는 간편한 순서 */
export function publicOrder(results: CellResult[]): CellResult[] {
  return [...results].sort(
    (a, b) => BEST.indexOf(a.verdict) - BEST.indexOf(b.verdict) || EASY_ORDER.indexOf(a.channel.id) - EASY_ORDER.indexOf(b.channel.id),
  );
}

/** 집에서 되는 가장 간편한 방법 — 편람 판정이 '가능'이고 확인된 정부24 바로가기가 있을 때만 권한다 */
export function atHome(results: CellResult[], gov24: Gov24, ruleId: string): { result: CellResult; how: string; links: Gov24Link[] } | undefined {
  const links = gov24.links[ruleId];
  if (!links?.length) return undefined;
  for (const [id, how] of Object.entries(gov24.channels)) {
    const result = results.find((r) => r.channel.id === id && r.verdict === "ok");
    if (result) return { result, how, links };
  }
  return undefined;
}

/* ---------------- 입력 도우미 (클릭 한 번 판정용) ----------------
   버튼·경계는 모두 규칙 데이터에서 만든다 — 코드에 나이·연도 숫자를 적지 않는다 */

const ymOf = (v: number): Ym => ({ year: Math.floor(v / 12), month: (v % 12) + 1 });

/** 규칙의 기준 연월 문자열(from/to) 모두 */
function ruleBounds(rule: Rule): string[] {
  const out: string[] = [];
  for (const c of Object.values(rule.cells)) {
    if (c.from) out.push(c.from);
    if (c.to) out.push(c.to);
  }
  return out;
}

export interface PeriodBand {
  /** 버튼 글자 (예: "1982년 2월 ~ 2002년 2월", "2003년 3월부터", "1977년까지") */
  label: string;
  /** 이 구간을 대표하는 연월 — 구간 안에서는 판정이 모두 같으므로 이것으로 판정한다 */
  rep: Ym;
  /** 구간 첫 달·마지막 달 (월 번호 = 연*12+월-1, 끝이 열려 있으면 undefined) */
  start?: number;
  end?: number;
}

/**
 * 시기 구간 버튼 — 규칙 칸의 from(그 달부터)·to(그 달까지)로 경계를 잡아 구간을 나눈다.
 * 경계가 모두 연도뿐(예: "1978")이면 연 단위로 표시한다. 날짜가 필요 없는 규칙이면 빈 배열.
 */
export function periodBands(rule: Rule): PeriodBand[] {
  const cuts = new Set<number>();
  for (const c of Object.values(rule.cells)) {
    if (c.from) cuts.add(ymValue(c.from).v);
    if (c.s === "range" && c.to) cuts.add(ymValue(c.to).v + 1); // to 는 그 달까지 → 다음 달부터 새 구간
  }
  const cs = [...cuts].sort((a, b) => a - b);
  if (!cs.length) return [];
  const yearOnly = ruleBounds(rule).every((b) => b.length === 4);
  const f = (v: number) => {
    const d = ymOf(v);
    return yearOnly ? `${d.year}년` : `${d.year}년 ${d.month}월`;
  };
  const bands: PeriodBand[] = [{ label: `${f(cs[0] - 1)}까지`, rep: ymOf(cs[0] - 1), end: cs[0] - 1 }];
  for (let i = 1; i < cs.length; i++) bands.push({ label: `${f(cs[i - 1])} ~ ${f(cs[i] - 1)}`, rep: ymOf(cs[i - 1]), start: cs[i - 1], end: cs[i] - 1 });
  bands.push({ label: `${f(cs.at(-1)!)}부터`, rep: ymOf(cs.at(-1)!), start: cs.at(-1)! });
  return bands.reverse(); // 최근 구간이 위로 (찾는 사람이 많은 쪽)
}

/** 월을 알아야 판정이 갈리는 해 — 기준에 월이 있는 연도 (이 해에 월을 모르면 '확인 필요') */
export function boundaryYears(rule: Rule): number[] {
  return [...new Set(ruleBounds(rule).filter((b) => ymValue(b).hasMonth).map((b) => Number(b.slice(0, 4))))].sort((a, b) => a - b);
}

/** 연도 칸이 비어 있을 때 증감 버튼이 시작할 연도 — 규칙의 가장 최근 기준 연도 */
export function defaultYear(rule: Rule): number | undefined {
  const ys = ruleBounds(rule).map((b) => Number(b.slice(0, 4)));
  return ys.length ? Math.max(...ys) : undefined;
}

/** 출생연도 칸 시작값 — 기준 연도에 졸업했을 나이만큼 앞 (정규 진학 기준) */
export function defaultBirthYear(rule: Rule, level: SchoolLevel): number | undefined {
  const y = defaultYear(rule);
  return y === undefined ? undefined : y - GRAD_OFFSET[level];
}

/** 기간 입력 상태: 구간 버튼(band) 또는 직접 입력(year·month) */
export interface DateSel {
  band: number | null;
  year: string;
  month: string;
}
export const emptyDateSel: DateSel = { band: null, year: "", month: "" };

const validYear = (s: string) => /^\d{4}$/.test(s) && +s >= 1900 && +s <= 2100;

/** 입력 상태 → 판정에 넣을 연월. 경계 연도가 아니면 월은 판정에 영향이 없으므로 넣지 않는다 */
export function datesFromSel(rule: Rule, sel: DateSel): Ym[] {
  if (sel.band !== null) {
    const b = periodBands(rule)[sel.band];
    return b ? [b.rep] : [];
  }
  if (!validYear(sel.year)) return [];
  const y = +sel.year;
  return [{ year: y, month: boundaryYears(rule).includes(y) && sel.month ? +sel.month : undefined }];
}

/** 입력 상태를 안내 문구용 글자로 (예: "졸업 1982년 2월 ~ 2002년 2월", "졸업 1995년") */
export function selText(rule: Rule, sel: DateSel): string {
  const word = rule.basis.replace(/연월|연도/, "");
  if (sel.band !== null) return `${word} ${periodBands(rule)[sel.band]?.label ?? ""}`;
  const d = datesFromSel(rule, sel)[0];
  return d ? `${word} ${d.year}년${d.month ? ` ${d.month}월` : ""}` : "";
}

export interface AgeBand {
  /** 버튼 글자 (예: "만 14세 미만", "만 14세 이상") */
  label: string;
  min?: number;
  max?: number;
  /** 이 구간을 대표하는 나이 — 판정에 쓴다 */
  rep: number;
}

/** 연령대 버튼 — 그 방문자 유형의 신원 확인 규칙(subjectAgeMin·Max)에서 경계 나이를 뽑아 나눈다 */
export function ageBands(rules: IdentityRules, visitor: Visitor): AgeBand[] {
  const cuts = new Set<number>();
  for (const c of rules.cases) {
    if (c.match.visitor !== visitor) continue;
    if (c.match.subjectAgeMin !== undefined) cuts.add(c.match.subjectAgeMin);
    if (c.match.subjectAgeMax !== undefined) cuts.add(c.match.subjectAgeMax + 1);
  }
  const cs = [...cuts].sort((a, b) => a - b);
  if (!cs.length) return [];
  const bands: AgeBand[] = [{ label: `만 ${cs[0]}세 미만`, max: cs[0] - 1, rep: cs[0] - 1 }];
  for (let i = 1; i < cs.length; i++) bands.push({ label: `만 ${cs[i - 1]}~${cs[i] - 1}세`, min: cs[i - 1], max: cs[i] - 1, rep: cs[i - 1] });
  bands.push({ label: `만 ${cs.at(-1)}세 이상`, min: cs.at(-1)!, rep: cs.at(-1)! });
  return bands;
}

export const inAgeBand = (b: AgeBand, age: number) => (b.min === undefined || age >= b.min) && (b.max === undefined || age <= b.max);

/**
 * 생년월일 숫자 6자리(YYMMDD) 또는 8자리(YYYYMMDD) → 날짜. 없는 날짜·미래 날짜는 null.
 * 6자리의 세기: 올해 끝 두 자리 이하면 2000년대, 크면 1900년대 (예: 2026년에 "250101"→2025, "800325"→1980)
 */
export function parseBirthDigits(s: string, today = new Date()): { year: number; month: number; day: number } | null {
  const d = s.replace(/\D/g, "");
  let year: number;
  if (d.length === 8) year = +d.slice(0, 4);
  else if (d.length === 6) {
    const yy = +d.slice(0, 2);
    year = (yy <= today.getFullYear() % 100 ? 2000 : 1900) + yy;
  } else return null;
  const month = +d.slice(-4, -2);
  const day = +d.slice(-2);
  if (month < 1 || month > 12 || day < 1 || day > new Date(year, month, 0).getDate()) return null;
  if (new Date(year, month - 1, day) > today) return null;
  return { year, month, day };
}

/** 연도 칸이 바뀔 때 — 구간 선택을 풀고, 연도가 달라지면 고른 월을 비운다
    (이어지는 경계 연도, 예: 2002→2003 에서 앞 해의 월로 몰래 판정되지 않게 → 월 모름 = '확인 필요') */
export const withYear = (sel: DateSel, year: string): DateSel => ({ band: null, year, month: year === sel.year ? sel.month : "" });
