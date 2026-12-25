import { compact } from "./hangul";
import type { HelpTopic, PublicHelp } from "./types";

/** 검색어에 관련 말이 들어 있는 안내 (예: "전학 절차" → 전학·편입학 안내). 띄어쓰기는 무시한다 */
export function helpTopics(q: string, help: PublicHelp): HelpTopic[] {
  const c = compact(q);
  return help.topics.filter((t) => t.words.some((w) => c.includes(compact(w))));
}
