import { useEffect, useState } from "react";
import { categoryTint } from "../lib/colors";
import { formUrl, pageRange, printedPage, publicHomeHref, type PublicData } from "../lib/data";
import type { PublicMinwon } from "../lib/types";
import { ArrowLeftIcon, DownloadIcon, EyeIcon, FileTextIcon } from "./Icons";
import { IdentityJudge, IssuanceJudge } from "./Judge";
import { ruleNeeds } from "../lib/judge";
import { PageViewer } from "./PageViewer";
import { DashList, NavyHero, Step } from "./ui";

/*
 * 대국민용 민원 상세 (#/public/<별칭>, #/public/m/<ID>) — 휴대폰 기준 한 줄
 * - 담당자용과 달리: 담당공무원 확인사항·처리과정·발급 시스템 매뉴얼 없음(묶음에 없음), 출생연도 추정 없음,
 *   같은 창구는 한 줄로(학교·교육청 방문), 서식은 PDF 먼저·HWP는 접어 둠
 * - 입력값(졸업연도·생년월일)은 컴포넌트 상태에만 — 주소·저장소·서버로 보내지 않는다
 */

type Viewer = { title: string; pages: number[] } | null;

export function PublicDetail({ data, m }: { data: PublicData; m: PublicMinwon }) {
  const [viewer, setViewer] = useState<Viewer>(null);
  const ruleIds = m.yearRuleIds.filter((r) => data.bundle.rules.rules[r]);
  const [ruleId, setRuleId] = useState(ruleIds[0]);
  const instant = ruleIds.length > 0 || m.period === "즉시";
  const tint = categoryTint(data.categories, m.category);
  const title = m.title.replace(/ 신청$/, "");

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [m.id]);

  let n = 0;
  const next = () => ++n;

  return (
    <div>
      <NavyHero>
        <div className="flex items-center justify-between">
          <a href={publicHomeHref()} className="-ml-1 inline-flex items-center gap-1 text-[13px] font-medium text-white/75 hover:text-white">
            <ArrowLeftIcon size={15} />
            처음으로
          </a>
        </div>
        <header className="pt-4">
          <span className="rounded-md px-2 py-0.5 text-[12px] font-semibold" style={{ background: tint.bg, color: tint.fg }}>
            {m.category}
          </span>
          <h1 className="mt-2 break-keep text-[26px] font-bold leading-tight tracking-[-0.02em] text-white">{title}</h1>
          {m.summary && <p className="mt-2 break-keep text-[14px] leading-relaxed text-white/75">{m.summary}</p>}
        </header>
      </NavyHero>

      <div className="mx-auto -mt-14 max-w-2xl px-4">
        <dl className="panel px-5 shadow-[0_10px_30px_rgb(20_32_73/0.10)]">
          <Fact label="처리기간" value={m.period || "기관에 문의"} />
          <Fact label="수수료" value={m.fee || "-"} />
          {instant ? (
            <Fact label="준비물" value={m.documents.join(", ") || "신분증"} small />
          ) : (
            <Fact label="신청방법" value={m.methods.join(", ") || "-"} small />
          )}
        </dl>

        <div className="mt-6 flex flex-col gap-4">
          {ruleIds.length > 0 && ruleId && (
            <Step n={next()} title="어디서 발급받을 수 있나요?">
              {ruleIds.length > 1 && (
                // 증명서가 여럿이면(예: 영문 발급) 고르기 — 휴대폰 폭에서 탭은 줄이 깨져서 선택 상자로
                <label className="mb-4 block">
                  <span className="mb-1.5 block text-[13px] text-muted">증명서</span>
                  <select
                    className="w-full rounded-md border border-line-strong bg-surface px-2.5 py-2 text-[15px] text-ink outline-none focus:border-accent"
                    value={ruleId}
                    onChange={(e) => setRuleId(e.target.value)}
                  >
                    {ruleIds.map((r) => (
                      <option key={r} value={r}>
                        {data.bundle.rules.rules[r].label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <JudgeHint needs={ruleNeeds(data.bundle.rules.rules[ruleId])} />
              <IssuanceJudge key={ruleId} data={data} ruleId={ruleId} forPublic />
            </Step>
          )}

          {!instant && (
            <Step n={next()} title="준비할 서류">
              {m.documents.length ? <DashList items={m.documents} /> : <p className="text-sm text-muted">편람에 따로 적힌 서류가 없습니다. 기관에 문의해 주세요.</p>}
            </Step>
          )}

          {/* 신원 확인 표(편람 46쪽)는 증명서 발급용 — 인허가·신고 같은 기간형 민원에는 보이지 않는다 */}
          {instant && (
            <Step n={next()} title="누가 신청하나요?">
              <p className="mb-4 break-keep text-[14px] leading-relaxed text-ink-2">방문해서 신청할 때 보여 줘야 하는 신분증과 서류입니다.</p>
              <IdentityJudge key={m.id} data={data} forPublic />
            </Step>
          )}

          {m.notes.length > 0 && (
            <Step n={next()} title="알아 두세요">
              <DashList items={m.notes} />
            </Step>
          )}

          {m.forms.length > 0 && (
            <Step n={next()} title="신청서 서식">
              <PublicForms m={m} onView={setViewer} />
            </Step>
          )}

          <section className="panel px-5 py-4 text-[14px]">
            <dl className="grid grid-cols-[72px_1fr] gap-x-3 gap-y-2 text-ink">
              <dt className="text-muted">신청방법</dt>
              <dd className="break-keep">{m.methods.join(", ") || "-"}</dd>
              <dt className="text-muted">접수처</dt>
              <dd className="break-keep">{m.receivers.join(", ") || "-"}</dd>
            </dl>
          </section>
        </div>

        <p className="mt-5 text-[12px] leading-relaxed text-muted">
          출처: 서울특별시교육청 「민원편람」 {data.bundle.edition} {pageRange(m.sourcePages.map(printedPage))}쪽{" "}
          <button type="button" onClick={() => setViewer({ title: `${title} — 편람 원문`, pages: m.sourcePages })} className="link-quiet">
            원문 보기
          </button>
        </p>
      </div>
      {viewer && <PageViewer title={viewer.title} pages={viewer.pages} onClose={() => setViewer(null)} />}
    </div>
  );
}

/** 판별기 위 안내 — 증명서마다 입력할 것이 다르다(연도 / 신분 / 입력 없음) */
function JudgeHint({ needs }: { needs: ReturnType<typeof ruleNeeds> }) {
  const cls = "mb-4 break-keep text-[14px] leading-relaxed text-ink-2";
  if (needs.needsDate)
    return (
      <p className={cls}>
        졸업(제적·합격·퇴직)한 <b className="font-semibold text-ink">시기</b>를 누르면 발급받을 수 있는 곳을 알려 드립니다. 시기를 모르면 학교·교육청에 문의해 주세요.
      </p>
    );
  if (needs.statuses.length)
    return <p className={cls}>해당하는 경우를 고르면 발급받을 수 있는 곳을 알려 드립니다.</p>;
  return <p className={cls}>아래에서 발급받을 수 있는 곳을 확인하세요.</p>;
}

function Fact({ label, value, small }: { label: string; value: string; small?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-t border-line py-3 first:border-t-0">
      <dt className="shrink-0 text-xs text-muted">{label}</dt>
      <dd className={`break-keep text-right font-semibold text-ink ${small ? "text-[15px] leading-snug" : "text-lg"}`}>{value}</dd>
    </div>
  );
}

/** 서식 — PDF(또는 편람 원문 쪽) 먼저, 한글(HWP) 파일은 접어 둔다 */
function PublicForms({ m, onView }: { m: PublicMinwon; onView: (v: Viewer) => void }) {
  const hwps = m.forms.filter((f) => f.hwp);
  return (
    <div>
      <ul className="divide-y divide-line">
        {m.forms.map((f, i) => (
          <li key={i} className="py-2.5 first:pt-0">
            <div className="break-keep text-[15px] text-ink">{f.name}</div>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[14px]">
              {f.pdf && (
                <a href={formUrl(f.pdf)} target="_blank" rel="noreferrer" className="link-strong">
                  <EyeIcon size={14} />
                  PDF 보기
                </a>
              )}
              {f.pdfPages.length > 0 && (
                <button type="button" onClick={() => onView({ title: f.name, pages: f.pdfPages })} className="link-quiet inline-flex items-center gap-1">
                  <FileTextIcon size={14} />
                  편람 서식 보기
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {hwps.length > 0 && (
        <details className="mt-3 border-t border-line pt-3 text-[14px]">
          <summary className="cursor-pointer text-muted">한글(HWP) 파일로 받기 — 직접 작성할 때</summary>
          <ul className="mt-2 space-y-1.5">
            {hwps.map((f, i) => (
              <li key={i}>
                <a href={formUrl(f.hwp!)} download className="link-quiet inline-flex items-center gap-1">
                  <DownloadIcon size={13} />
                  {f.name}
                </a>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
