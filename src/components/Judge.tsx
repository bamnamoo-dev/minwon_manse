import { useId, useMemo, useState, type ReactNode } from "react";
import { ChoiceButtons, DatePicker, Disclosure, inputCls, Stepper } from "./inputs";
import { formUrl, pageRange, printedPage, type AppData, type PublicData } from "../lib/data";
import {
  atHome,
  estimateGraduation,
  guideMessage,
  judgeIdentity,
  judgeRule,
  manAge,
  mergeForPublic,
  publicOrder,
  datesFromSel,
  defaultBirthYear,
  emptyDateSel,
  selText,
  type DateSel,
  ageBands,
  inAgeBand,
  parseBirthDigits,
  ruleNeeds,
  type BirthHint,
  type CellResult,
  type SchoolLevel,
  type Verdict,
  type Visitor,
  type Ym,
} from "../lib/judge";
import { CheckIcon, CloseIcon, CopyIcon, DownloadIcon } from "./Icons";
import { PageViewer } from "./PageViewer";
import type { Gov24, Gov24Link, SourceRef } from "../lib/types";
import { DashList, NavyHero, Seg, Step } from "./ui";

/* 입력값(연도·나이)은 이 컴포넌트 상태에만 있고 주소·저장소·서버로 보내지 않는다. */

/** 판별 근거 — 편람 원문 위치(규칙 파일 _meta.sourceRef, 판이 바뀌면 데이터만 고침) + 원문 보기 */
/** forPublic: 민원인에게는 인쇄 쪽만 (PDF 물리 쪽은 담당자용) */
function SourceNote({ source, forPublic = false, children }: { source?: SourceRef; forPublic?: boolean; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  if (!source) return <div className="text-xs leading-relaxed text-muted">{children}</div>;
  return (
    <div className="text-xs leading-relaxed text-muted">
      근거: 민원편람 {forPublic ? `${pageRange(source.pdfPages.map(printedPage))}쪽` : `${pageRange(source.pdfPages)}쪽(인쇄 ${pageRange(source.pdfPages.map(printedPage))}쪽)`} 「{source.title}」{" "}
      <button type="button" onClick={() => setOpen(true)} className="link-quiet no-print">
        원문 보기
      </button>
      {children}
      {open && <PageViewer title={source.title} pages={source.pdfPages} onClose={() => setOpen(false)} />}
    </div>
  );
}


/* 판별 결과 표시 — 색은 판별 결과에만 쓴다(○ 초록 · △ 노랑 · × 흐림) */
const VERDICT: Record<Verdict, { label: string; sym: string; cls: string }> = {
  ok: { label: "가능", sym: "○", cls: "text-emerald-700" },
  check: { label: "확인 필요", sym: "△", cls: "text-amber-700" },
  need: { label: "연도 입력", sym: "–", cls: "text-muted" },
  no: { label: "불가", sym: "×", cls: "text-muted" },
};

const ESTIMATE_BASIS = ["졸업연월", "제적연월", "해당연월"];

/** 판별기를 쓰는 화면 — 담당자용(전체 묶음) 또는 대국민용(bundle_public). 둘 다 rules·identity·formsCommon 을 갖고 있다 */
type JudgeData = AppData | PublicData;

/**
 * 연도별 발급경로 판별기. ruleId를 주면 그 증명서로 고정, 없으면 선택 목록 표시
 * forPublic(대국민용): 출생연도 추정 없음(졸업 연·월 직접 입력만), 같은 창구는 한 줄로 묶음, 담당자용 안내 문구 복사 없음
 */
export function IssuanceJudge({
  data,
  ruleId: fixedId,
  birthHint,
  forPublic = false,
}: {
  data: JudgeData;
  ruleId?: string;
  birthHint?: BirthHint | null;
  forPublic?: boolean;
}) {
  const { rules, channels, reviewed } = data.bundle.rules;
  const [pickedId, setPickedId] = useState(Object.keys(rules)[0]);
  const ruleId = fixedId ?? pickedId;
  const rule = rules[ruleId];
  const needs = useMemo(() => ruleNeeds(rule), [rule]);

  // null = 아직 직접 안 고침 → 신원 확인에서 입력한 생년월일을 따른다
  const [modePicked, setMode] = useState<"direct" | "birth" | null>(null);
  // 기준 연월: 시기 구간 버튼 또는 연도 직접 입력 (components/inputs.tsx DatePicker)
  const [sel, setSel] = useState<DateSel>(emptyDateSel);
  const [birthYearTyped, setBirthYear] = useState<string | null>(null);
  const [birthMonthTyped, setBirthMonth] = useState<string | null>(null);
  const mode = modePicked ?? (birthHint && !sel.year && sel.band === null ? "birth" : "direct");
  const birthYear = birthYearTyped ?? (birthHint ? String(birthHint.year) : "");
  const birthMonth = birthMonthTyped ?? (birthHint?.month ? String(birthHint.month) : "");
  const [level, setLevel] = useState<SchoolLevel>("고");
  const [statuses, setStatuses] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);

  // 대국민용은 추정하지 않는다 — 추정 결과를 확정으로 오해할 위험 (docs/Phase6_작업지시서.md)
  const canEstimate = !forPublic && ESTIMATE_BASIS.includes(rule.basis);
  const validYear = (s: string) => /^\d{4}$/.test(s) && +s >= 1900 && +s <= 2100;

  const dates: Ym[] = useMemo(() => {
    if (!needs.needsDate) return [];
    if (mode === "birth" && canEstimate) {
      return validYear(birthYear) ? estimateGraduation(+birthYear, level, birthMonth ? +birthMonth : undefined) : [];
    }
    return datesFromSel(rule, sel);
  }, [needs.needsDate, mode, canEstimate, birthYear, birthMonth, level, rule, sel]);

  const results = useMemo(() => {
    const r = judgeRule(rule, channels, { dates, statuses });
    return forPublic ? mergeForPublic(r) : r;
  }, [rule, channels, dates, statuses, forPublic]);
  const hasInput = dates.length > 0 || statuses.length > 0;

  const basisText =
    dates.length === 0
      ? statuses.join("·") || ""
      : mode === "direct" || !canEstimate
        ? selText(rule, sel)
        : dates.length === 1
          ? `${rule.basis.replace(/연월|연도/, "")} ${dates[0].year}년 ${dates[0].month}월 (${level}졸 추정)`
          : `${level}졸 추정 ${dates.map((d) => d.year).join(" 또는 ")}년 2월`;

  const message = guideMessage(rule, results, basisText);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      alert("복사하지 못했습니다. 직접 선택해서 복사해 주세요.");
    }
  };

  const groups = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const [id, r] of Object.entries(rules)) m.set(r.group, [...(m.get(r.group) ?? []), id]);
    return m;
  }, [rules]);

  return (
    <div className="space-y-5 text-ink">
      {!fixedId && (
        <label className="block">
          <span className="mb-1.5 block text-[13px] text-muted">증명서</span>
          <select
            className={inputCls + " w-full"}
            value={pickedId}
            onChange={(e) => {
              setPickedId(e.target.value);
              setStatuses([]);
              setSel(emptyDateSel); // 구간 버튼은 증명서마다 다르다
            }}
          >
            {[...groups].map(([g, ids]) => (
              <optgroup key={g} label={g}>
                {ids.map((id) => (
                  <option key={id} value={id}>
                    {rules[id].label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
      )}

      {needs.needsDate && (
        <div>
          <div className="mb-2.5 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
            <span className="text-muted">
              기준 <b className="font-semibold text-ink">{rule.basis}</b>
              {rule.basis.includes("연") && " (출생연도 아님)"}
            </span>
            {canEstimate && (
              <Seg
                value={mode}
                onChange={setMode}
                options={[
                  ["direct", "직접 입력"],
                  ["birth", "출생연도로 추정"],
                ]}
              />
            )}
          </div>
          {mode === "direct" || !canEstimate ? (
            <DatePicker rule={rule} sel={sel} onChange={setSel} big={forPublic} />
          ) : (
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Stepper
                  value={birthYear}
                  onChange={setBirthYear}
                  start={defaultBirthYear(rule, level) ?? new Date().getFullYear()}
                  maxLength={4}
                  min={1900}
                  max={2100}
                  label="출생연도"
                  placeholder="연도"
                />
                년생
                <select className={inputCls} value={birthMonth} onChange={(e) => setBirthMonth(e.target.value)} aria-label="출생월">
                  <option value="">생월 모름</option>
                  {Array.from({ length: 12 }, (_, i) => (
                    <option key={i + 1} value={i + 1}>
                      {i + 1}월생
                    </option>
                  ))}
                </select>
                <select className={inputCls} value={level} onChange={(e) => setLevel(e.target.value as SchoolLevel)} aria-label="학교급">
                  <option value="초">초등학교</option>
                  <option value="중">중학교</option>
                  <option value="고">고등학교</option>
                </select>
                {birthYearTyped === null && birthHint && <span className="ml-1 text-[13px] text-accent">① 생년월일에서 자동 입력</span>}
              </div>
              {/* 출생연도와 졸업연도를 헷갈리지 않게 — 판정 기준이 되는 졸업연월을 크게 (민원 상세와 같음) */}
              {dates.length > 0 && (
                <p className="mt-3 text-[15px] text-ink">
                  →{" "}
                  <b className="font-bold">
                    {dates.map((d) => `${d.year}년 ${d.month}월`).join(" 또는 ")} {rule.basis.replace(/연월|연도/, "")}
                  </b>{" "}
                  기준으로 판정 <span className="text-[13px] text-muted">({birthYear}년생 추정{dates.length > 1 && " · 1~2월생은 한 해 일찍 입학했을 수 있음"})</span>
                </p>
              )}
              <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
                정규 진학 기준 추정이라 유급·조기입학·검정고시·전학 등은 반영되지 않습니다. 졸업연도를 꼭 확인하세요.
              </p>
            </div>
          )}
        </div>
      )}

      {needs.statuses.length > 0 && forPublic && (
        // 휴대폰(대국민): 작은 체크박스 대신 시기 버튼과 같은 큰 버튼 (다시 누르면 해제)
        <div role="group" aria-label="해당 신분">
          <p className="mb-2 text-[14px] text-ink-2">{needs.needsDate ? "또는 지금 해당하면 눌러 주세요" : "해당하면 눌러 주세요"}</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {needs.statuses.map((s) => {
              const on = statuses.includes(s);
              return (
                <button
                  key={s}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setStatuses((cur) => (on ? cur.filter((x) => x !== s) : [...cur, s]))}
                  className={`min-h-12 cursor-pointer rounded-lg px-3 text-left text-[15.5px] font-medium break-keep ring-1 transition ${
                    on ? "bg-accent text-white ring-accent" : "bg-surface text-ink ring-line-strong hover:ring-accent"
                  }`}
                >
                  {s}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {needs.statuses.length > 0 && !forPublic && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[15px]">
          <span className="text-sm text-muted">해당 신분</span>
          {needs.statuses.map((s) => (
            <label key={s} className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                className="h-4 w-4 accent-ink"
                checked={statuses.includes(s)}
                onChange={(e) => setStatuses((cur) => (e.target.checked ? [...cur, s] : cur.filter((x) => x !== s)))}
              />
              {s}
            </label>
          ))}
        </div>
      )}

      {/* 대국민용: 고르기 전에는 결과 목록을 숨긴다 (휴대폰 화면을 짧게 + 일부 경로만 먼저 보여 오해하지 않게)
          - 시기가 필요한 증명서: 시기(또는 신분)를 고르기 전
          - 신분만 묻는 증명서(재학·재직 등): 신분을 고르기 전 — 안 고른 상태의 '불가'를 발급 불가로 오해하지 않게
          - 고를 것이 없는 증명서는 처음부터 결과를 보여 준다 */}
      {forPublic && (needs.needsDate ? !hasInput : needs.statuses.length > 0 && statuses.length === 0) ? (
        <p className="border-l-2 border-accent pl-3.5 text-[14.5px] text-ink-2">
          {needs.needsDate ? "위에서 시기를 고르면 발급받을 수 있는 곳이 나옵니다." : "위에서 해당하는 경우를 고르면 결과가 나옵니다."}
        </p>
      ) : "gov24" in data.bundle ? (
        <PublicResults results={results} gov24={data.bundle.gov24} ruleId={ruleId} />
      ) : (
        <ResultList results={results} hasInput={hasInput} />
      )}

      {hasInput && !forPublic && (
        <div className="border-l-2 border-accent pl-3.5">
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-ink-2">민원인 안내 문구</span>
            <button type="button" onClick={copy} className="link-quiet inline-flex items-center gap-1 text-xs">
              {copied ? <CheckIcon size={13} className="text-emerald-700" /> : <CopyIcon size={13} />}
              {copied ? "복사됨" : "복사"}
            </button>
          </div>
          <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-ink">{message}</pre>
        </div>
      )}

      {rule.notes.length > 0 && <DashList items={rule.notes} />}
      <SourceNote source={data.bundle.rules.source} forPublic={forPublic}>
        {" "}· 입력한 연도는 저장되지 않습니다
        {!reviewed && " · 규칙 검수 전"}
      </SourceNote>
    </div>
  );
}

/** 바로가기 글자 — 여럿이면 이름만 짧게. ↗ 는 앞말과 붙여(줄바꿈 없는 공백) 혼자 다음 줄로 떨어지지 않게 */
const gov24LinkText = (l: Gov24Link, all: Gov24Link[]) => `${all.length > 1 ? "" : "정부24에서 "}${l.label} 신청\u00a0↗`;

/** 대국민용 결과 — 집에서 되는 가장 간편한 방법을 맨 위 상자로, 나머지는 간편한 순서로 */
function PublicResults({ results, gov24, ruleId }: { results: CellResult[]; gov24: Gov24; ruleId: string }) {
  const best = atHome(results, gov24, ruleId);
  const rest = publicOrder(results).filter((r) => r !== best?.result);
  return (
    <div className="space-y-4">
      {best && (
        <section className="rounded-xl bg-accent-soft p-4 ring-1 ring-accent" aria-label="가장 간편한 방법">
          <p className="text-[13px] font-bold text-accent-ink">가장 간편한 방법</p>
          <p className="mt-1 break-keep text-[18px] font-bold leading-snug text-ink">{best.how}</p>
          <p className="mt-0.5 text-[13px] text-ink-2">
            {best.result.channel.label} · {best.result.reason}
          </p>
          <div className="mt-3 space-y-2">
            {best.links.map((l) => (
              <a
                key={l.url}
                href={l.url}
                target="_blank"
                rel="noreferrer"
                className="flex min-h-12 items-center justify-center rounded-lg bg-accent px-3 py-2 text-center text-[15.5px] font-semibold break-keep text-white hover:opacity-90"
              >
                {gov24LinkText(l, best.links)}
              </a>
            ))}
          </div>
          <p className="mt-2.5 break-keep text-[13px] leading-relaxed text-ink-2">{gov24.note}</p>
        </section>
      )}
      <div>
        {best && <p className="mb-1.5 text-[14px] font-semibold text-ink">다른 방법</p>}
        <ResultList results={rest} hasInput={false} gov24Links={gov24.links[ruleId]} />
      </div>
    </div>
  );
}

/** gov24Links: 정부24 줄의 바로가기를 첫 화면 대신 그 증명서 화면으로 (대국민용) */
function ResultList({ results, hasInput, gov24Links }: { results: CellResult[]; hasInput: boolean; gov24Links?: Gov24Link[] }) {
  const order: Verdict[] = ["ok", "check", "need", "no"];
  const sorted = hasInput ? [...results].sort((a, b) => order.indexOf(a.verdict) - order.indexOf(b.verdict)) : results;
  return (
    <ul className="divide-y divide-line border-y border-line">
      {sorted.map((r) => {
        const v = VERDICT[r.verdict];
        const dim = r.verdict === "no";
        return (
          <li key={r.channel.id} className="flex items-baseline gap-3 py-2.5">
            <span className={`w-5 shrink-0 text-center text-base font-bold leading-none ${v.cls}`}>{v.sym}</span>
            <span className="min-w-0 flex-1">
              <span className={`text-[15px] font-semibold ${dim ? "text-muted" : "text-ink"}`}>{r.channel.label}</span>
              <span className={`mt-0.5 block text-[13px] leading-relaxed ${dim ? "text-muted" : "text-ink-2"}`}>{r.reason}</span>
              {r.verdict === "ok" &&
                r.channel.url &&
                (gov24Links ?? [{ label: `${new URL(r.channel.url).host} 열기`, url: r.channel.url }]).map((l) => (
                  <a key={l.url} href={l.url} target="_blank" rel="noreferrer" className="link-strong mt-1 mr-4 text-[13px]">
                    {gov24Links ? gov24LinkText(l, gov24Links) : `${l.label} ↗`}
                  </a>
                ))}
            </span>
            <span className={`shrink-0 text-[13px] font-semibold ${v.cls}`}>{v.label}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** 신청인 신원 확인(방문 시) — 누가 왔는지 + 대상자 나이 → 구비서류. 제목·상자 없이 내용만(단계 안에 넣어 쓴다) */
/** onBirth: 생년월일(연·월)을 넣으면 위로 알려 준다 → 발급 경로의 출생연도 자동 입력 */
/** forPublic(대국민용): 위임장 서식을 PDF 먼저(휴대폰에서 바로 보기), HWP는 뒤로 */
export function IdentityJudge({ data, onBirth, forPublic = false }: { data: JudgeData; onBirth?: (b: BirthHint | null) => void; forPublic?: boolean }) {
  const rules = data.bundle.identity;
  const [visitor, setVisitorRaw] = useState<Visitor>("self");
  // 대상자 나이는 셋 중 하나로: 연령대 버튼(band) / 생년월일 6·8자리(birth) / 만 나이(age, − + 버튼)
  // 하나를 고르면 나머지는 비운다 (값이 서로 어긋나지 않게)
  const [band, setBand] = useState<number | null>(null);
  const [birth, setBirth] = useState("");
  const [age, setAge] = useState("");
  const birthId = `birth-${useId()}`; // 생년월일 칸 이름표 연결 (훅은 이른 return 보다 위에)

  const bands = useMemo(() => (rules ? ageBands(rules, visitor) : []), [rules, visitor]);
  const parsed = useMemo(() => parseBirthDigits(birth), [birth]);
  const birthAge = parsed ? manAge(parsed) : undefined;
  const ageNum = band !== null ? bands[band]?.rep : (birthAge ?? (/^\d{1,3}$/.test(age) ? +age : undefined));
  const activeBand = band ?? (ageNum === undefined ? null : bands.findIndex((b) => inAgeBand(b, ageNum)));

  const setVisitor = (v: Visitor) => {
    setVisitorRaw(v);
    setBand(null); // 방문자마다 연령대 경계가 다르다 — 직접 넣은 생년월일·나이는 그대로 둔다
  };
  const pickBand = (i: number | null) => {
    setBand(i);
    setAge("");
    if (birth) {
      setBirth("");
      onBirth?.(null);
    }
  };
  const typeAge = (v: string) => {
    setBand(null);
    setAge(v);
    if (birth) {
      setBirth("");
      onBirth?.(null);
    }
  };
  const typeBirth = (v: string) => {
    const d = v.replace(/\D/g, "").slice(0, 8);
    setBirth(d);
    setBand(null);
    setAge("");
    const p = parseBirthDigits(d);
    onBirth?.(p ? { year: p.year, month: p.month } : null);
  };

  // (이전 버전 데이터가 캐시에 남아 있으면 규칙이 없을 수 있음 → 화면을 깨뜨리지 않고 숨김)
  if (!rules) return null;
  const proxyForm = data.bundle.formsCommon?.["위임장"];
  const res = ageNum === undefined ? null : judgeIdentity(rules, visitor, ageNum);
  const visitors: [Visitor, string][] = [
    ["self", "본인"],
    ["guardian", "부모(법정대리인)"],
    ["proxy", "그 밖의 대리인"],
  ];
  const badBirth = (birth.length === 6 || birth.length === 8) && !parsed;

  const exact = (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-2 text-[14px]">
      <span className="flex items-center gap-1.5">
        <label htmlFor={birthId} className="text-muted">
          생년월일
        </label>
        <span className="relative inline-flex">
          <input
            id={birthId}
            className={inputCls + " w-[8.5rem] pr-7 tabular-nums"}
            inputMode="numeric"
            maxLength={8}
            placeholder="예: 800325"
            value={birth}
            onChange={(e) => typeBirth(e.target.value)}
            aria-label="생년월일 숫자 6자리 또는 8자리"
          />
          {birth && (
            // 한 번에 비우기 (검색창의 지우기 버튼과 같은 모양)
            <button
              type="button"
              onClick={() => typeBirth("")}
              className="absolute inset-y-0 right-1 flex cursor-pointer items-center p-1 text-muted hover:text-ink"
              aria-label="생년월일 지우기"
            >
              <CloseIcon size={15} />
            </button>
          )}
        </span>
      </span>
      <span className="text-muted">또는</span>
      <span className="flex items-center gap-1.5">
        만
        <Stepper
          value={birthAge !== undefined ? String(birthAge) : age}
          onChange={typeAge}
          start={bands[1]?.min ?? bands[0]?.rep ?? 0}
          maxLength={3}
          max={130}
          label="만 나이"
          placeholder="나이"
          big={forPublic}
        />
        세
      </span>
      {parsed && (
        <span className="w-full text-[13px] text-accent-ink">
          → {parsed.year}년 {parsed.month}월 {parsed.day}일생 · 만 {birthAge}세
        </span>
      )}
      {badBirth && <span className="w-full text-[13px] text-amber-800">날짜를 다시 확인해 주세요 (예: 800325 또는 19800325)</span>}
    </div>
  );

  return (
    <div className="space-y-4 text-ink">
      {forPublic ? (
        // 휴대폰(대국민): 아래 연령대 버튼과 같은 카드형 버튼 — 누르기 쉽고 버튼인 게 바로 보이게
        <div>
          <p className="mb-2 text-[14px] text-ink-2">누가 신청하러 가나요?</p>
          <ChoiceButtons
            label="신청하러 가는 사람"
            options={visitors.map(([, l]) => l)}
            active={visitors.findIndex(([v]) => v === visitor)}
            onPick={(i) => i !== null && setVisitor(visitors[i][0])}
            big
            cols={3}
          />
        </div>
      ) : (
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-[15px]">
        {visitors.map(([v, label]) => (
          <button
            key={v}
            type="button"
            onClick={() => setVisitor(v)}
            aria-pressed={visitor === v}
            className={`cursor-pointer border-b-2 pb-1 ${
              visitor === v ? "border-accent font-semibold text-accent-ink" : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      )}

      <div className="space-y-3">
        {bands.length > 0 && (
          <div className={forPublic ? "" : "flex flex-wrap items-center gap-x-3 gap-y-2"}>
            {forPublic ? <p className="mb-2 text-[14px] text-ink-2">증명서를 받을 사람(대상자)의 나이</p> : <span className="text-sm text-muted">증명서 대상자</span>}
            <ChoiceButtons label="증명서 대상자 나이" options={bands.map((b) => b.label)} active={activeBand !== -1 ? activeBand : null} onPick={pickBand} big={forPublic} />
          </div>
        )}
        {forPublic ? (
          // 휴대폰: 연령대 버튼만 크게, 정확한 입력은 접어 둔다
          <Disclosure summary="생일 전후라 만 나이가 헷갈릴 때" initiallyOpen={!!birth || !!age}>
            {exact}
          </Disclosure>
        ) : (
          exact
        )}
      </div>

      {/* 대국민: 나이를 고르기 전에는 결과 자리에 안내 한 줄 (처음 열 때·방문자를 바꿀 때 비어 보이지 않게) */}
      {forPublic && !res && bands.length > 0 && (
        <p className="border-l-2 border-accent pl-3.5 text-[14.5px] text-ink-2">위에서 대상자 나이를 고르면 필요 서류가 나옵니다.</p>
      )}

      {res &&
        (res.matched ? (
          res.case.denied ? (
            <div className="border-l-2 border-rose-600 pl-3.5 text-[15px]">
              <div className="font-semibold text-rose-800">
                × {res.case.visitor} · 대상자 {res.case.subject} — 신청 불가
              </div>
              <p className="mt-1 leading-relaxed">{res.case.message}</p>
              {res.case.source && <p className="mt-1.5 text-xs text-muted">근거: {res.case.source}</p>}
            </div>
          ) : (
            <div className="border-l-2 border-emerald-600 pl-3.5">
              <div className="mb-2 text-[15px] font-semibold text-emerald-800">
                {res.case.visitor} · 대상자 {res.case.subject} — 필요 서류
              </div>
              <DashList items={res.case.documents} />
              {res.case.source && <p className="mt-2 text-xs text-muted">근거: {res.case.source}</p>}
            </div>
          )
        ) : (
          <div className="border-l-2 border-amber-600 pl-3.5 text-[15px] text-ink">△ {res.note}</div>
        ))}
      {proxyForm && (visitor === "proxy" || (res?.matched && res.case.documents.some((d) => d.includes(proxyForm.name)))) && (
        <p className="flex flex-wrap items-baseline gap-x-3 text-[13px] text-ink-2">
          {proxyForm.name} 서식
          {forPublic ? (
            <>
              <a href={formUrl(proxyForm.pdf)} target="_blank" rel="noreferrer" className="link-strong">
                PDF 보기
              </a>
              <a href={formUrl(proxyForm.hwp)} download className="link-quiet inline-flex items-center gap-1">
                <DownloadIcon size={13} />
                HWP
              </a>
            </>
          ) : (
            <>
              <a href={formUrl(proxyForm.hwp)} download className="link-strong">
                <DownloadIcon size={13} />
                HWP
              </a>
              <a href={formUrl(proxyForm.pdf)} target="_blank" rel="noreferrer" className="link-quiet">
                PDF
              </a>
            </>
          )}
        </p>
      )}
      <SourceNote source={rules.source} forPublic={forPublic}>
        {" "}· 대리인 위임장은 「민원 처리에 관한 법률 시행규칙」 별지 제3호 서식
        {!rules.reviewed && " · 규칙 검수 전"}
      </SourceNote>
    </div>
  );
}

export function JudgePage({ data }: { data: AppData }) {
  const [birthHint, setBirthHint] = useState<BirthHint | null>(null);
  return (
    <div>
      <NavyHero>
      <header className="pt-4">
        <h1 className="text-[28px] font-bold leading-tight tracking-[-0.02em] text-white sm:text-[34px]">발급 경로 판별기</h1>
        <p className="mt-2 max-w-3xl break-keep text-[14.5px] leading-relaxed text-white/75">
          누가 방문했는지와 생년월일(또는 만 나이)을 한 번 넣으면 신원 확인 서류와, 졸업(합격·퇴직)연도에 따라 나이스·학교증명발급시스템·정부24·무인발급기·FAX
          중 어디서 발급되는지 함께 확인합니다. 민원 상세 화면에도 같은 판별이 들어 있습니다.
        </p>
      </header>
      </NavyHero>
      <div className="mx-auto -mt-14 max-w-6xl px-4 pb-20 sm:px-6">
      {/* 민원 상세와 같은 흐름: 한 줄로 ① 누가 왔나요(생년월일 한 번) → ② 연도별 발급 경로(출생연도 자동 입력) */}
      <div className="flex flex-col gap-4">
        <Step n={1} title="누가 왔나요?" note="방문 시 신원 확인 서류">
          <IdentityJudge data={data} onBirth={setBirthHint} />
        </Step>
        <Step n={2} title="연도별 발급 경로" note="생년월일을 넣으면 출생연도가 자동으로 들어갑니다">
          <IssuanceJudge data={data} birthHint={birthHint} />
        </Step>
      </div>
      <p className="mt-10 text-xs text-muted">{data.bundle.version} 기준 · 관계 법령이 바뀐 경우 법령이 우선합니다.</p>
      </div>
    </div>
  );
}
