// ============================================================
// foreign_share.ts (NEWS-ADDICT-7 ■3) — 한 회차 해외 기사 자리를 출처끼리 나눈다.
//  · 출처는 차례대로 판정하므로, 앞 출처가 자리를 다 쓰면 뒤 출처는 한 건도 못 들어온다.
//  · 그래서 지금 출처가 쓸 수 있는 수 = 남은 자리 − 뒤에 남은 출처마다 떼어 둔 몫. 앞 출처가 덜 쓴 자리는 뒤로 넘어간다.
// ============================================================
export const FOREIGN_PER_RUN = 200;

/** left = 남은 자리 · later = 이 출처 뒤에 남은 해외 출처 수 → 이 출처가 쓸 수 있는 가장 많은 수 */
export function foreignAllowance(left: number, later: number): number {
  if (left <= 0) return 0;
  const share = Math.floor(left / (Math.max(0, later) + 1));
  // 몫이 1 이 안 되면(출처가 자리보다 많으면) 온 차례대로 한 자리씩
  return share < 1 ? 1 : left - share * later;
}
