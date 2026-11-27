import { useEffect } from "react";

/** 브라우저 탭 제목 — 여러 탭을 열어 두고 비교·북마크할 때 어느 민원인지 보이게 (입력값은 넣지 않는다) */
export function useTitle(title: string) {
  useEffect(() => {
    document.title = title;
  }, [title]);
}
