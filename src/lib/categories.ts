// 기본 카테고리와 키워드 기반 자동 분류 (CSV 업로드 시 카테고리가 비어 있을 때 사용)

export const DEFAULT_CATEGORIES = [
  { name: "식비", color: "#f97316", icon: "utensils" },
  { name: "카페·간식", color: "#a16207", icon: "coffee" },
  { name: "교통", color: "#0ea5e9", icon: "bus" },
  { name: "쇼핑", color: "#ec4899", icon: "shopping-bag" },
  { name: "주거·관리비", color: "#6366f1", icon: "home" },
  { name: "통신", color: "#14b8a6", icon: "smartphone" },
  { name: "구독", color: "#8b5cf6", icon: "repeat" },
  { name: "문화·여가", color: "#22c55e", icon: "ticket" },
  { name: "의료·건강", color: "#ef4444", icon: "heart-pulse" },
  { name: "기타", color: "#64748b", icon: "tag" },
] as const;

const KEYWORDS: Record<string, string[]> = {
  "카페·간식": ["스타벅스", "카페", "커피", "이디야", "투썸", "메가", "빽다방", "컴포즈", "베이커리", "파리바게뜨", "뚜레쥬르", "배스킨", "설빙"],
  식비: ["배달의민족", "배민", "요기요", "쿠팡이츠", "식당", "김밥", "치킨", "피자", "맥도날드", "버거", "롯데리아", "편의점", "gs25", "cu", "세븐일레븐", "이마트24", "마트", "식당", "국밥", "분식"],
  교통: ["택시", "카카오t", "버스", "지하철", "티머니", "코레일", "ktx", "srt", "주유", "gs칼텍스", "sk에너지", "s-oil", "주차", "고속도로", "하이패스"],
  쇼핑: ["쿠팡", "11번가", "g마켓", "옥션", "무신사", "29cm", "지그재그", "올리브영", "다이소", "이케아", "네이버페이", "ssg", "현대백화점", "롯데백화점"],
  "주거·관리비": ["월세", "관리비", "전기", "가스", "수도", "도시가스", "한국전력"],
  통신: ["skt", "kt", "lg u+", "lgu+", "유플러스", "알뜰폰", "통신", "인터넷"],
  구독: ["넷플릭스", "netflix", "유튜브", "youtube", "디즈니", "disney", "티빙", "웨이브", "왓챠", "쿠팡플레이", "멜론", "지니", "스포티파이", "spotify", "애플", "apple", "icloud", "chatgpt", "openai", "claude", "notion", "adobe", "microsoft", "밀리의서재", "리디"],
  "문화·여가": ["cgv", "메가박스", "롯데시네마", "영화", "공연", "인터파크", "yes24", "교보", "헬스", "필라테스", "요가", "pc방", "노래방"],
  "의료·건강": ["병원", "의원", "약국", "치과", "한의원", "안과"],
};

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** 짧은 영문 키워드(cu, kt 등)는 단어 중간(예: scuba, pakt)에서 일치하지 않도록 경계를 요구한다 */
function matches(merchantLower: string, word: string): boolean {
  const w = word.toLowerCase();
  if (/^[a-z0-9+ ]+$/.test(w) && w.length <= 3) {
    return new RegExp(`(^|[^a-z0-9])${escapeRe(w)}($|[^a-z0-9])`).test(merchantLower);
  }
  return merchantLower.includes(w);
}

/** 일치하는 키워드 중 가장 긴(=가장 구체적인) 키워드의 카테고리를 고른다 (예: '쿠팡플레이' > '쿠팡') */
export function guessCategoryName(merchant: string): string | null {
  const m = merchant.toLowerCase();
  let best: { cat: string; len: number } | null = null;
  for (const [cat, words] of Object.entries(KEYWORDS)) {
    for (const w of words) {
      if (matches(m, w) && (!best || w.length > best.len)) best = { cat, len: w.length };
    }
  }
  return best?.cat ?? null;
}
