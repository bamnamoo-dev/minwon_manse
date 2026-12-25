import { defineConfig } from "vitest/config";

// 테스트는 src 안의 것만 찾는다 — docs/영상/frames 의 브라우저 프로필처럼 git 에 없는 작업 폴더에
// 남의 *.spec.js 가 들어 있어도 우리 테스트로 읽지 않게
export default defineConfig({
  test: { include: ["src/**/*.test.{ts,tsx}"] },
});
