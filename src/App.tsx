import type { ReactNode } from "react";
import { GuideDetail } from "./components/GuideDetail";
import { FormsPage } from "./components/FormsPage";
import { CompassIcon, FileTextIcon, PhoneIcon, SearchIcon } from "./components/Icons";
import { JudgePage } from "./components/Judge";
import { MinwonDetail } from "./components/MinwonDetail";
import { PublicApp } from "./components/Public";
import { SearchPage } from "./components/SearchPage";
import { isPublicOnly, useAppData, type AppData } from "./lib/data";
import { useRoute, type Route } from "./lib/router";
import { useTitle } from "./lib/title";

export default function App() {
  const route = useRoute();
  // 대국민용(#/public… 또는 aisen.kr/minwon 전용 진입)은 데이터를 받기 전에 갈라야 담당자용 묶음(bundle.json)을 받지 않는다
  if (isPublicOnly() || route.path[0] === "public") return <PublicApp route={route} />;
  return <StaffApp route={route} />;
}

/** 담당자용(행정실 PC) */
function StaffApp({ route }: { route: Route }) {
  const { data, error } = useAppData();
  useTitle(staffTitle(data, route));
  const section = route.path[0] ?? "";
  const isJudge = section === "judge";
  const isForms = section === "forms";

  return (
    <div className="min-h-screen bg-paper">
      <header className="no-print sticky top-0 z-20 bg-navy text-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 whitespace-nowrap px-4 sm:px-6">
          <a href="#/" className="flex items-center gap-2 text-white hover:opacity-90">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-white text-[13px] font-bold text-navy">민</span>
            <span className="text-[17px] font-bold tracking-[-0.02em]">민원만세</span>
          </a>
          <span className="hidden text-[13px] text-white/60 md:inline">서울시교육청 민원편람 실무 검색</span>
          <nav className="ml-auto flex items-center gap-1 text-sm" aria-label="주 메뉴">
            {/* 좁은 화면(휴대폰)에서는 짧은 이름 — 머리글이 넘쳐 화면이 옆으로 밀리지 않게 */}
            <NavLink href="#/" active={!isJudge && !isForms} icon={<SearchIcon size={14} />}>
              <span className="sm:hidden">검색</span>
              <span className="hidden sm:inline">민원 검색</span>
            </NavLink>
            <NavLink href="#/judge" active={isJudge} icon={<CompassIcon size={14} />}>
              <span className="sm:hidden">판별</span>
              <span className="hidden sm:inline">발급경로 판별</span>
            </NavLink>
            <NavLink href="#/forms" active={isForms} icon={<FileTextIcon size={14} />}>
              <span className="sm:hidden">서식</span>
              <span className="hidden sm:inline">서식함</span>
            </NavLink>
            {/* 민원인(대국민) 화면 — 새 탭으로 (담당자 화면은 그대로 두고 민원인에게 보이는 모습 확인) */}
            {/* 휴대폰 폭에서는 머리글이 넘치지 않게 아이콘만 */}
            <NavLink href="#/public" active={false} newTab icon={<PhoneIcon size={14} />} label="민원인 화면 (새 탭)">
              <span className="hidden sm:inline">민원인 화면</span>
            </NavLink>
          </nav>
          {data && <span className="ml-2 hidden text-xs text-white/50 lg:inline">{data.bundle.version}</span>}
        </div>
      </header>

      <main>
        {error && (
          <div className="mx-auto max-w-md p-8 text-center">
            <p className="border-l-2 border-rose-600 pl-3 text-left text-sm text-rose-800">{error}</p>
          </div>
        )}
        {!data && !error && (
          <div className="p-16 text-center text-sm text-muted">민원 데이터를 불러오는 중…</div>
        )}
        {data && <Page data={data} route={route} />}
      </main>
    </div>
  );
}

function Page({ data, route }: { data: AppData; route: Route }) {
  const [kind, id] = route.path;
  if (kind === "judge") return <JudgePage data={data} />;
  if (kind === "forms") return <FormsPage data={data} />;
  if (kind === "m") {
    const m = data.minwonById.get(id);
    return m ? <MinwonDetail data={data} m={m} /> : <NotFound />;
  }
  if (kind === "g") {
    const g = data.guideById.get(id);
    return g ? <GuideDetail g={g} /> : <NotFound />;
  }
  return <SearchPage key="search" data={data} q={route.params.get("q") ?? ""} cat={route.params.get("c") ?? ""} />;
}

/** 탭 제목: 「졸업증명서 — 민원만세」 (검색어는 넣지 않는다) */
function staffTitle(data: AppData | undefined, route: Route): string {
  const [kind, id] = route.path;
  const name =
    kind === "m"
      ? data?.minwonById.get(id)?.title.replace(/ 신청$/, "")
      : kind === "g"
        ? data?.guideById.get(id)?.title
        : kind === "judge"
          ? "발급 경로 판별기"
          : kind === "forms"
            ? "서식함"
            : undefined;
  return name ? `${name} — 민원만세` : "민원만세 — 민원 검색";
}

function NotFound() {
  return (
    <div className="p-12 text-center">
      <p className="text-ink-2">찾는 페이지가 없습니다.</p>
      <a href="#/" className="mt-3 inline-block text-sm font-medium text-accent underline">
        검색으로 돌아가기
      </a>
    </div>
  );
}

function NavLink({
  href,
  active,
  icon,
  newTab,
  label,
  children,
}: {
  href: string;
  active: boolean;
  icon: ReactNode;
  newTab?: boolean;
  label?: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      aria-label={label}
      target={newTab ? "_blank" : undefined}
      rel={newTab ? "noopener" : undefined}
      title={newTab ? "새 탭에서 열림" : undefined}
      aria-current={active ? "page" : undefined}
      className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 transition-colors sm:px-3 ${
        active ? "bg-white/12 font-semibold text-white" : "text-white/75 hover:bg-white/8 hover:text-white"
      }`}
    >
      {icon}
      {children}
    </a>
  );
}
