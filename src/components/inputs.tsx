import { useState, type ReactNode } from "react";
import { boundaryYears, defaultYear, periodBands, withYear, type DateSel } from "../lib/judge";
import type { Rule } from "../lib/types";

/*
 * 판별기 입력 부품 — 담당자(PC)·대국민(휴대폰) 공통
 * - 숫자 칸은 type="text" + inputMode="numeric" (브라우저 기본 number 스피너를 쓰지 않는다:
 *   휴대폰에서는 보이지 않고, PC에서는 마우스 휠로 값이 바뀌는 사고가 난다) → 옆에 직접 만든 − / + 버튼
 * - 입력값은 부모 컴포넌트 상태에만 있다 (주소·저장소·서버로 보내지 않음)
 */

export const inputCls =
  "rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-[15px] text-ink outline-none focus:border-accent focus:ring-2 focus:ring-accent/15";

/** 숫자 칸 + − / + 버튼. 빈 칸에서 누르면 start 부터 시작 */
export function Stepper({
  value,
  onChange,
  start,
  maxLength,
  label,
  placeholder,
  min = 0,
  max = 9999,
  big = false,
}: {
  value: string;
  onChange: (v: string) => void;
  start: number;
  maxLength: number;
  label: string;
  placeholder?: string;
  min?: number;
  max?: number;
  big?: boolean;
}) {
  const step = (d: number) => {
    const n = /^\d+$/.test(value) ? +value + d : start;
    onChange(String(Math.min(max, Math.max(min, n))));
  };
  const btn = `flex shrink-0 cursor-pointer select-none items-center justify-center border border-line-strong bg-sunk text-ink-2 hover:bg-line active:bg-line-strong ${
    big ? "w-11 text-xl" : "w-8 text-base"
  }`;
  return (
    <span className={`inline-flex items-stretch ${big ? "h-11" : "h-[34px]"}`}>
      <button type="button" className={`${btn} rounded-l-md`} onClick={() => step(-1)} aria-label={`${label} 1 줄이기`}>
        −
      </button>
      <input
        className={`min-w-0 border-y border-line-strong bg-surface px-1 text-center tabular-nums text-ink outline-none focus:bg-accent-soft ${
          big ? "text-[17px]" : "text-[15px]"
        }`}
        style={{ width: `${maxLength + 2}ch` }}
        inputMode="numeric"
        maxLength={maxLength}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, maxLength))}
        aria-label={label}
      />
      <button type="button" className={`${btn} rounded-r-md`} onClick={() => step(1)} aria-label={`${label} 1 늘리기`}>
        +
      </button>
    </span>
  );
}

/**
 * 접어 두는 부분 — 처음 열림 여부만 정하고, 그 뒤로는 사용자가 연 상태를 유지한다
 * (open 을 입력값에 묶으면 값을 지우는 순간 접혀 버린다)
 */
export function Disclosure({ summary, initiallyOpen = false, children }: { summary: string; initiallyOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <details className="text-[14px]" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer text-muted">{summary}</summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}

/** 한 번 눌러 고르는 버튼 줄. 같은 버튼을 다시 누르면 선택 해제 */
export function ChoiceButtons({
  options,
  active,
  onPick,
  big = false,
  cols = 2,
  label,
}: {
  options: string[];
  active: number | null;
  onPick: (i: number | null) => void;
  big?: boolean;
  /** big 일 때 한 줄에 몇 개 (2: 휴대폰은 한 줄에 하나, 3: 짧은 이름 셋을 한 줄에) */
  cols?: 2 | 3;
  label: string;
}) {
  const grid = cols === 3 ? "grid grid-cols-3 gap-2" : "grid grid-cols-1 gap-2 sm:grid-cols-2";
  return (
    <div role="group" aria-label={label} className={big ? grid : "flex flex-wrap gap-2"}>
      {options.map((o, i) => {
        const on = active === i;
        return (
          <button
            key={o}
            type="button"
            aria-pressed={on}
            onClick={() => onPick(on ? null : i)}
            // 좌우 여백은 한 곳에서만 정한다 (같은 속성 클래스가 둘이면 어느 쪽이 이길지 CSS 순서에 달려 있음)
            className={`cursor-pointer rounded-lg font-medium tabular-nums ring-1 transition ${
              big
                ? `min-h-12 break-keep text-[15.5px] ${cols === 3 ? "px-1.5 text-center leading-snug" : "px-3 text-left"}`
                : "px-3 py-1.5 text-left text-[14px]"
            } ${
              on ? "bg-accent text-white ring-accent" : "bg-surface text-ink ring-line-strong hover:ring-accent"
            }`}
          >
            {o}
          </button>
        );
      })}
    </div>
  );
}

/**
 * 기준 연월 입력 — ① 시기 구간 버튼(규칙의 경계에서 자동) ② 정확한 연도 직접 입력(− / +).
 * 월 선택은 입력한 연도가 경계 연도(월에 따라 결과가 갈리는 해)일 때만 강조해서 보여 준다.
 * 경계 연도에서 월을 안 고르면 판정은 '확인 필요' 그대로 (datesFromSel·judgeRule).
 */
export function DatePicker({ rule, sel, onChange, big = false }: { rule: Rule; sel: DateSel; onChange: (s: DateSel) => void; big?: boolean }) {
  const bands = periodBands(rule);
  const y = /^\d{4}$/.test(sel.year) ? +sel.year : undefined;
  const boundary = y !== undefined && boundaryYears(rule).includes(y);
  const word = rule.basis.replace(/연월|연도/, "");
  // 연도 직접 입력 + (경계 연도면) 월 선택
  const exact = (
    <>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2 text-[14px] text-ink">
          <span className="text-muted">{bands.length ? `또는 정확한 ${word} 연도` : `${word} 연도`}</span>
          <Stepper
            value={sel.year}
            onChange={(v) => onChange(withYear(sel, v))}
            start={defaultYear(rule) ?? new Date().getFullYear()}
            maxLength={4}
            min={1900}
            max={2100}
            label={`${rule.basis} 연도`}
            placeholder="연도"
            big={big}
          />
          년
        </div>
        {boundary && (
          <div className="flex flex-wrap items-center gap-2 border-l-2 border-amber-600 bg-amber-50/60 py-2 pl-3 pr-2 text-[14px] text-ink">
            <span>
              <b className="font-semibold">{y}년</b>은 월에 따라 결과가 달라집니다
            </span>
            <select
              className={inputCls}
              value={sel.month}
              onChange={(e) => onChange({ ...sel, month: e.target.value })}
              aria-label={`${word} 월`}
            >
              <option value="">월 모름</option>
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  {i + 1}월
                </option>
              ))}
            </select>
            {!sel.month && <span className="text-[12.5px] text-amber-800">모르면 '확인 필요'로 표시됩니다</span>}
          </div>
        )}
    </>
  );
  return (
    <div className="space-y-3">
      {bands.length > 0 && (
        <ChoiceButtons
          label={`${rule.basis} 구간`}
          options={bands.map((b) => b.label)}
          active={sel.band}
          onPick={(i) => onChange({ band: i, year: "", month: "" })}
          big={big}
        />
      )}
      {big && bands.length > 0 ? (
        // 휴대폰(대국민): 시기 버튼만 크게, 정확한 연도 입력은 접어 둔다 (신원 확인의 접기와 같은 모양)
        <Disclosure summary="정확한 연도로 직접 확인하기" initiallyOpen={!!sel.year}>
          <div className="space-y-3">
            {exact}
          </div>
        </Disclosure>
      ) : (
        exact
      )}
    </div>
  );
}
