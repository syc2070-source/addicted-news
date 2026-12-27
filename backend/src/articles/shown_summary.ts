// ============================================================
// shown_summary.ts (NEWS-ADDICT-6 ■3) — 보일 때만 고치는 요약(저장된 글은 그대로).
//  · 마지막 문장에 「원문」과 「끊겨 · 잘려 · 누락」이 함께 있으면 그 문장을 빼고 보인다. 마지막 문장만 본다.
//  · 그 문장뿐인 요약은 빈 글이 된다(기계 말을 보이느니 비운다).
// ============================================================
const CUT = /끊겨|잘려|누락/;

export function shownSummary(text: string | null | undefined): string {
  const s = String(text ?? '');
  const parts = s.trim().split(/(?<=[.!?。])\s+/);
  const last = parts[parts.length - 1];
  if (!last.includes('원문') || !CUT.test(last)) return s;
  return s.trim().slice(0, -last.length).trim();
}
