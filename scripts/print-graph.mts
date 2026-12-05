/**
 * 소비 상담 챗봇의 LangGraph 구조를 Mermaid 다이어그램으로 출력한다.
 *
 *   npm run graph
 *
 * 출력된 텍스트를 https://mermaid.live 에 붙여넣거나, GitHub 마크다운의 ```mermaid 블록에 넣으면 그림으로 보인다.
 * (노드나 분기를 고친 뒤 실행하면 바뀐 구조를 바로 확인할 수 있다)
 */
import { buildChatGraph } from "../src/lib/ai/chat/graph";

// 구조만 그리는 용도라 LLM·DB 는 아무것도 하지 않는 가짜를 넣는다
const noop = async () => {
  throw new Error("구조 출력용이라 실행되지 않습니다");
};
const graph = buildChatGraph({
  llm: { classify: noop, analyze: noop, followup: noop, answer: noop },
  loadContext: noop,
  saveAnalysis: noop,
});

console.log((await graph.getGraphAsync()).drawMermaid());
