import { useEffect, useMemo, useRef, useState } from "react";
import { categoryTint } from "../lib/colors";
import { publicHomeHref, publicMinwonHref, publicPath, usePublicData, type PublicData } from "../lib/data";
import { helpTopics } from "../lib/help";
import { href, replaceHash, type Route } from "../lib/router";
import { useTitle } from "../lib/title";
import type { HelpTopic, PublicMinwon } from "../lib/types";
import { ArrowRightIcon, CloseIcon, SearchIcon, ShieldIcon } from "./Icons";
import { LoadError } from "./Problem";
import { PublicDetail } from "./PublicDetail";

/*
 * 대국민용(모바일) 화면 — Phase 6 (docs/Phase6_작업지시서.md)
 *   #/public                 첫 화면: 검색창 + 상황별 버튼(data/public_quick.json) + 분류별 전체
 *   #/public?q=검색어        검색 결과 (민원만, 업무안내 없음)
 *   #/public?k=0             상황별 버튼 0번을 연 상태 (뒤로가기로 닫힘)
 *   #/public/<별칭>          민원 상세 — 고정 주소, QR 코드에 들어감 (data/public_links.json)
 *   #/public/m/<ID>          민원 상세 — 별칭 없는 민원의 화면 안 이동용 (QR에 쓰지 않음)
 * 담당자용 묶음(bundle.json)은 받지 않고 bundle_public.json 만 받는다.
 */

/** 대국민 라우트 경로 조각 — #/public/<...> 와 대국민 전용 진입 #/<...> 둘 다 지원 */
const publicSegments = (path: string[]) => (path[0] === "public" ? path.slice(1) : path);

export function PublicApp({ route }: { route: Route }) {
  const { data, error, retry } = usePublicData();
  // 탭 제목: 「졸업증명서 — 민원 서류 안내」 (링크 공유·북마크 때 보이는 이름)
  const [a, b] = publicSegments(route.path);
  const id = a === "m" ? b : a ? data?.bundle.links[a] : undefined;
  const name = id ? data?.minwonById.get(id)?.title.replace(/ 신청$/, "") : undefined;
  useTitle(name ? `${name} — 민원 서류 안내` : "민원 서류 안내");
  return (
    <div className="easy-read flex min-h-screen flex-col bg-paper">
      <header className="no-print sticky top-0 z-20 bg-navy text-white">
        <div className="mx-auto flex h-13 max-w-2xl items-center gap-2 px-4">
          <a href={publicHomeHref()} className="flex items-center gap-2 text-white hover:opacity-90">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-white text-[13px] font-bold text-navy">민</span>
            <span className="text-[17px] font-bold tracking-[-0.02em]">민원 서류 안내</span>
          </a>
          {data && <span className="ml-auto text-[11.5px] text-white/55">{data.bundle.edition} 편람 기준</span>}
        </div>
      </header>

      <main className="flex-1">
        {error && <LoadError message={error} onRetry={retry} />}
        {!data && !error && <div className="p-16 text-center text-sm text-muted">안내 자료를 불러오는 중…</div>}
        {data && <PublicPage data={data} route={route} />}
      </main>

      <footer className="no-print mx-auto w-full max-w-2xl px-4 pb-10 pt-4 text-[12.5px] leading-relaxed text-muted">
        서울특별시교육청 「민원편람」{data ? ` ${data.bundle.edition}` : ""}을 바탕으로 정리한 <b className="font-semibold text-ink-2">비공식 안내</b>입니다.
        최종 확인은 해당 기관(학교·교육청)에 해 주세요. 관계 법령이 바뀐 경우 법령이 우선합니다.
      </footer>
    </div>
  );
}

function PublicPage({ data, route }: { data: PublicData; route: Route }) {
  const [a, b] = publicSegments(route.path);
  if (a) {
    const id = a === "m" ? b : data.bundle.links[a];
    const m = id ? data.minwonById.get(id) : undefined;
    // key: 다른 민원으로 바로 넘어가도 앞 민원의 상태(고른 증명서 등)가 남지 않게
    return m ? <PublicDetail key={m.id} data={data} m={m} /> : <PublicNotFound />;
  }
  const k = route.params.get("k");
  return <PublicHome data={data} q={route.params.get("q") ?? ""} open={k === null ? null : Number(k)} />;
}

function PublicHome({ data, q, open }: { data: PublicData; q: string; open: number | null }) {
  const [input, setInput] = useState(q);
  const inputRef = useRef<HTMLInputElement>(null);

  // 입력 → 주소(#/public?q= 또는 #/?q=) — 뒤로가기로 결과 복귀. 검색어는 해시라 서버로 가지 않는다
  useEffect(() => {
    const t = setTimeout(() => {
      if (input.trim() !== q.trim()) replaceHash(href(publicPath(), { q: input.trim() || undefined }));
    }, 200);
    return () => clearTimeout(t);
  }, [input, q]);

  useEffect(() => {
    setInput((cur) => (cur.trim() === q.trim() ? cur : q));
  }, [q]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const hits = useMemo(() => (q ? data.index.search(q) : []), [data, q]);
  const button = open !== null ? data.bundle.quick[open] : undefined;

  return (
    <div>
      <section className="bg-navy text-white">
        <div className={`mx-auto max-w-2xl px-4 ${q ? "pb-6 pt-5" : "pb-20 pt-7"}`}>
          {!q && (
            <>
              <h1 className="text-[26px] font-bold leading-[1.3] tracking-[-0.03em]">어떤 서류가 필요하세요?</h1>
              <p className="mt-2 text-[14px] text-white/75">준비물, 발급 가능한 곳, 신청서 서식을 알려 드립니다.</p>
            </>
          )}
          <form
            role="search"
            className={q ? "" : "mt-5"}
            onSubmit={(e) => {
              e.preventDefault();
              inputRef.current?.blur(); // 휴대폰 자판 닫기
            }}
          >
            <label htmlFor="pq" className="sr-only">
              민원 검색
            </label>
            <div className="flex items-center gap-2 rounded-xl bg-white p-1.5 pl-3.5 shadow-[0_8px_30px_rgb(0_0_0/0.18)]">
              <SearchIcon size={19} className="text-accent" />
              <input
                id="pq"
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="예: 졸업증명서, 생활기록부"
                className="min-w-0 flex-1 bg-transparent py-2 text-[16px] text-ink outline-none placeholder:text-muted"
                autoComplete="off"
                enterKeyHint="search"
              />
              {input && (
                <button
                  type="button"
                  className="cursor-pointer p-1.5 text-muted"
                  onClick={() => {
                    setInput("");
                    inputRef.current?.focus();
                  }}
                  aria-label="검색어 지우기"
                >
                  <CloseIcon size={17} />
                </button>
              )}
            </div>
          </form>
          {!q && (
            <p className="mt-3 flex items-center gap-1.5 text-[12.5px] text-white/65">
              <ShieldIcon size={14} />
              입력한 내용은 이 휴대폰 안에서만 쓰이고 어디에도 보내지 않습니다
            </p>
          )}
        </div>
      </section>

      {q ? (
        <div className="mx-auto max-w-2xl px-4 pb-10 pt-5">
          <PublicResults data={data} hits={hits.map((h) => h.doc.item as PublicMinwon)} q={q} />
        </div>
      ) : (
        <div className="mx-auto -mt-14 max-w-2xl space-y-6 px-4 pb-6">
          <section className="panel p-4 shadow-[0_10px_30px_rgb(20_32_73/0.10)]">
            <h2 className="mb-3 text-[15px] font-bold text-ink">자주 찾는 서류</h2>
            <div className="grid grid-cols-2 gap-2">
              {data.bundle.quick.map((qb, i) => (
                <a
                  key={qb.label}
                  href={open === i ? publicHomeHref() : href(publicPath(), { k: String(i) })}
                  aria-expanded={open === i}
                  className={`flex min-h-14 items-center justify-center rounded-lg px-2 text-center text-[15px] font-semibold break-keep ring-1 transition ${
                    open === i ? "bg-accent text-white ring-accent" : "bg-surface text-ink ring-line-strong hover:ring-accent"
                  }`}
                >
                  {qb.label}
                </a>
              ))}
            </div>
            {button && (
              <MinwonList
                data={data}
                items={
                  button.links
                    ? button.links.map((al) => data.minwonById.get(data.bundle.links[al])).filter((m): m is PublicMinwon => !!m)
                    : data.bundle.minwon.filter((m) => m.category === button.category)
                }
                className="mt-4 border-t border-line pt-2"
              />
            )}
          </section>

          <AllByCategory data={data} />
        </div>
      )}
    </div>
  );
}

function PublicResults({ data, hits, q }: { data: PublicData; hits: PublicMinwon[]; q: string }) {
  const topics = helpTopics(q, data.bundle.help);
  if (!hits.length) {
    return (
      <div className="space-y-4">
        <div className="panel px-5 py-6 text-center">
          <p className="break-keep text-[17px] font-semibold text-ink">"{q}"에 맞는 민원을 찾지 못했습니다.</p>
          {!topics.length && <p className="mt-2 break-keep text-[15px] leading-relaxed text-ink-2">다른 말로 찾아보거나, 아래로 문의해 주세요.</p>}
        </div>
        <TopicLinks topics={topics} />
        <HelpBox data={data} />
      </div>
    );
  }
  return (
    <div>
      {topics.length > 0 && (
        <div className="mb-4">
          <TopicLinks topics={topics} />
        </div>
      )}
      <p className="mb-2 text-[13px] text-muted">
        검색 결과 <b className="font-semibold tabular-nums text-ink">{hits.length}</b>건
      </p>
      <MinwonList data={data} items={hits} className="panel px-4" />
      <div className="mt-5">
        <HelpBox data={data} />
      </div>
    </div>
  );
}

/** 편람 민원에는 없지만 자주 찾는 일(전학 등) — 교육청 누리집 안내로 연결 (data/public_help.json) */
function TopicLinks({ topics }: { topics: HelpTopic[] }) {
  return topics.map((t) => (
    <section key={t.title} className="panel p-4">
      <h2 className="text-[16px] font-bold text-ink">{t.title}</h2>
      <p className="mt-0.5 text-[14px] text-ink-2">서울특별시교육청 누리집에서 안내합니다.</p>
      <ul className="mt-2 divide-y divide-line">
        {t.links.map((l) => (
          <li key={l.url}>
            <OutLink url={l.url} label={l.label} />
          </li>
        ))}
      </ul>
    </section>
  ));
}

/** 찾는 민원이 없을 때의 문의처 — 전화 버튼과 교육지원청 목록 */
function HelpBox({ data }: { data: PublicData }) {
  const { callCenter: c, offices } = data.bundle.help;
  return (
    <section className="panel p-4" aria-label="문의처">
      <h2 className="text-[16px] font-bold text-ink">찾는 민원이 없나요?</h2>
      <a
        href={`tel:${c.phone}`}
        className="mt-3 flex min-h-12 items-center justify-center rounded-lg bg-accent px-3 py-2 text-center text-[16px] font-semibold break-keep text-white hover:opacity-90"
      >
        {c.name} {c.phone} 전화하기
      </a>
      <p className="mt-2 text-center text-[14px] text-ink-2">{c.hours}</p>
      <details className="group mt-3 border-t border-line pt-1">
        <summary className="flex min-h-12 cursor-pointer list-none items-center text-[15px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
          우리 동네 교육지원청 찾기
          <span className="ml-auto text-accent transition-transform group-open:rotate-90">›</span>
        </summary>
        <ul className="divide-y divide-line">
          {offices.map((o) => (
            <li key={o.url}>
              <OutLink url={o.url} label={o.label} note={o.area} />
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}

function OutLink({ url, label, note }: { url: string; label: string; note?: string }) {
  return (
    <a href={url} target="_blank" rel="noreferrer" className="flex min-h-12 items-center gap-3 py-2 text-ink hover:text-accent-ink">
      <span className="min-w-0 flex-1 break-keep">
        <span className="block text-[15.5px] font-semibold">{label}</span>
        {note && <span className="block text-[14px] text-ink-2">{note}</span>}
      </span>
      <span className="shrink-0 text-accent">↗</span>
    </a>
  );
}

function MinwonList({ data, items, className = "" }: { data: PublicData; items: PublicMinwon[]; className?: string }) {
  return (
    <ul className={`divide-y divide-line ${className}`}>
      {items.map((m) => {
        const t = categoryTint(data.categories, m.category);
        return (
          <li key={m.id}>
            <a href={publicMinwonHref(data.aliasOf, m.id)} className="group flex items-center gap-3 py-3">
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold" style={{ background: t.bg, color: t.fg }}>
                    {m.category}
                  </span>
                  <span className="truncate text-[15.5px] font-semibold text-ink group-hover:text-accent-ink">{m.title.replace(/ 신청$/, "")}</span>
                </span>
                {m.summary && <span className="mt-0.5 line-clamp-1 block text-[13px] text-muted">{m.summary}</span>}
              </span>
              <ArrowRightIcon size={15} className="shrink-0 text-muted" />
            </a>
          </li>
        );
      })}
    </ul>
  );
}

/** 분류별 전체 — 상황별 버튼에 없는 민원도 찾을 수 있게 (접어 둠) */
function AllByCategory({ data }: { data: PublicData }) {
  return (
    <section className="panel px-4">
      <h2 className="pb-1 pt-4 text-[15px] font-bold text-ink">분류별 전체 민원</h2>
      {data.categories.map((c) => {
        const items = data.bundle.minwon.filter((m) => m.category === c);
        const t = categoryTint(data.categories, c);
        return (
          <details key={c} className="group border-b border-line last:border-b-0">
            <summary className="flex cursor-pointer list-none items-center gap-2.5 py-3.5 [&::-webkit-details-marker]:hidden">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: t.fg }} />
              <span className="font-semibold text-ink">{c}</span>
              <span className="text-[13px] text-muted">{items.length}</span>
              <span className="ml-auto text-accent transition-transform group-open:rotate-90">›</span>
            </summary>
            <MinwonList data={data} items={items} className="pb-2" />
          </details>
        );
      })}
    </section>
  );
}

function PublicNotFound() {
  return (
    <div className="p-12 text-center">
      <p className="break-keep text-ink-2">찾는 안내가 없습니다. 주소가 바뀌었을 수 있어요.</p>
      <a href={publicHomeHref()} className="mt-3 inline-block text-sm font-medium text-accent underline">
        처음 화면으로
      </a>
    </div>
  );
}
