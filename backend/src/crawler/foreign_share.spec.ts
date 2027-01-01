import { CALLS_KEPT, FOREIGN_PER_RUN, foreignAllowance, foreignLimits } from './foreign_share';

/** 출처를 차례대로 돌며 후보를 뽑는다(수집기와 같은 셈) */
function draw(cands: number[], cap: number): number[] {
  let used = 0;
  return cands.map((n, i) => {
    const took = Math.min(n, foreignAllowance(cap - used, cands.length - i - 1));
    used += took;
    return took;
  });
}

describe('NEWS-ADDICT-7 ■3 해외 기사 자리 나누기', () => {
  it('출처 다섯에 후보가 고르지 않아도 모든 출처에서 한 건 이상 뽑힌다', () => {
    const got = draw([150, 90, 40, 3, 20], 100);
    expect(got.every((n) => n >= 1)).toBe(true);
    expect(got.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(100);
    expect(got[3]).toBe(3);
  });
  it('자리가 넉넉하면 모두 뽑고 · 앞 출처가 덜 쓴 자리는 뒤로 간다', () => {
    expect(draw([10, 20, 30, 1, 5], FOREIGN_PER_RUN)).toEqual([10, 20, 30, 1, 5]);
    expect(draw([0, 0, 0, 0, 80], 50)).toEqual([0, 0, 0, 0, 50]);
  });
  it('자리가 출처보다 적어도 상한은 넘지 않는다', () => {
    expect(draw([9, 9, 9, 9, 9], 3)).toEqual([1, 1, 1, 0, 0]);
    expect(foreignAllowance(0, 4)).toBe(0);
  });
  it('한 회차 상한은 200', () => expect(FOREIGN_PER_RUN).toBe(200));
  it('첫 출처의 후보가 모두 거부돼도 뒤 출처 넷이 모두 판정을 받는다', () => {
    const cands = [150, 90, 40, 3, 20];
    let calls = 100 + CALLS_KEPT;
    let slots = FOREIGN_PER_RUN;
    const judged = cands.map((n, i) => {
      const lim = foreignLimits(slots, calls, cands.length - i - 1);
      let took = 0;
      let asked = 0;
      let spent = 0;
      while (asked < n && took < lim.slots && spent < lim.calls) { asked++; spent += 2; if (i > 0) took++; }
      calls -= spent;
      slots -= took;
      return asked;
    });
    expect(judged.every((n) => n >= 1)).toBe(true);
    expect(calls).toBeGreaterThanOrEqual(CALLS_KEPT - 2 * cands.length);
  });
});
