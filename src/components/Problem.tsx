import { Component, type ReactNode } from "react";

/* 문제가 생겼을 때 화면 — 흰 화면이나 막다른 안내로 끝나지 않게 다음에 누를 것을 준다 */

const BUTTON = "mt-4 cursor-pointer rounded-lg bg-accent px-4 py-2 text-[14px] font-semibold text-white hover:bg-accent-ink";

/** 데이터를 받지 못했을 때 */
export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="mx-auto max-w-md p-8 text-center" role="alert">
      <p className="border-l-2 border-rose-600 pl-3 text-left text-sm text-rose-800">{message}</p>
      <button type="button" onClick={onRetry} className={BUTTON}>다시 시도</button>
    </div>
  );
}

/** 화면을 그리다 오류가 나면 흰 화면 대신 안내를 보여준다 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="mx-auto max-w-md p-12 text-center" role="alert">
        <p className="text-ink-2">화면을 표시하지 못했습니다. 새로고침해도 같으면 첫 화면에서 다시 찾아 주세요.</p>
        <button type="button" onClick={() => window.location.reload()} className={BUTTON}>새로고침</button>
      </div>
    );
  }
}
