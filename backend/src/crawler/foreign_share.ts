// ============================================================
// foreign_share.ts (NEWS-ADDICT-7 ■3) — 한 회차 해외 기사 자리를 출처끼리 나눈다.
//  · 출처는 차례대로 판정하므로, 앞 출처가 자리를 다 쓰면 뒤 출처는 한 건도 못 들어온다.
//  · 그래서 지금 출처가 쓸 수 있는 수 = 남은 자리 − 뒤에 남은 출처마다 떼어 둔 몫. 앞 출처가 덜 쓴 자리는 뒤로 넘어간다.
// ============================================================
export const FOREIGN_PER_RUN = 200;
/** 해외 출처가 쓰지 못하게 남겨 두는 호출(국내 출처 · 바로 들어온 줄의 판정 몫) */
export const CALLS_KEPT = 60;
/** 한 출처가 한 회차에 쓰는 가장 많은 호출 */
export const CALLS_PER_SOURCE = 60;

/** left = 남은 자리 · later = 이 출처 뒤에 남은 해외 출처 수 → 이 출처가 쓸 수 있는 가장 많은 수 */
export function foreignAllowance(left: number, later: number): number {
  if (left <= 0) return 0;
  const share = Math.floor(left / (Math.max(0, later) + 1));
  // 몫이 1 이 안 되면(출처가 자리보다 많으면) 온 차례대로 한 자리씩
  return share < 1 ? 1 : left - share * later;
}

/** 한 해외 출처의 한도: 실리는 자리(slots)와 판정 호출(calls)을 따로 센다 — 후보가 모두 거부돼도 그 출처가 뒤 출처의 호출까지 쓰지 못하게.
 * 호출은 뒤 출처마다 한 건 몫(2)만 떼어 둔다: 출처 94곳 가운데 하루에 실제로 부르는 곳은 2~17곳이라 똑같이 나누면 남는 호출을 두고 바쁜 출처를 막는다. */
export function foreignLimits(slotsLeft: number, callsLeft: number, later: number): { slots: number; calls: number } {
  const spare = callsLeft - CALLS_KEPT;
  return { slots: foreignAllowance(slotsLeft, later), calls: Math.max(0, Math.min(CALLS_PER_SOURCE, Math.max(2, spare - 2 * later), spare)) };
}
