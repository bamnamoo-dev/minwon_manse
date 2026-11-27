import { boundaryYears, defaultYear, periodBands, type DateSel } from "../lib/judge";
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

/** 한 번 눌러 고르는 버튼 줄. 같은 버튼을 다시 누르면 선택 해제 */
export function ChoiceButtons({
  options,
  active,
  onPick,
  big = false,
  label,
}: {
  options: string[];
  active: number | null;
  onPick: (i: number | null) => void;
  big?: boolean;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className={big ? "grid grid-cols-1 gap-2 sm:grid-cols-2" : "flex flex-wrap gap-2"}>
      {options.map((o, i) => {
        const on = active === i;
        return (
          <button
            key={o}
            type="button"
            aria-pressed={on}
            onClick={() => onPick(on ? null : i)}
            className={`cursor-pointer rounded-lg px-3 text-left font-medium tabular-nums ring-1 transition ${big ? "min-h-12 text-[15.5px]" : "py-1.5 text-[14px]"} ${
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
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2 text-[14px] text-ink">
        <span className="text-muted">{bands.length ? `또는 정확한 ${word} 연도` : `${word} 연도`}</span>
        <Stepper
          value={sel.year}
          onChange={(v) => onChange({ band: null, year: v, month: sel.month })}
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
    </div>
  );
}
