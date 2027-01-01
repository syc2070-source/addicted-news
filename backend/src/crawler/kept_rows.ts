// NEWS-ADDICT-7 ■1: 2026-12-28 앞에 수집을 거치지 않고 들어온 901건 — 어떤 값도 쓰지 않는다. 표에 쓰는 문장이 이 조건을 뺀다.
/** 이 때부터 들어온 줄만 다룬다(901건의 마지막은 2026-12-13) */
export const SECOND_INTAKE_SINCE = '2026-12-28T00:00:00+09:00';

export function keptAsIsSql(): string {
  return `raw_body IS NULL AND published_ts IS NULL AND source_grade IS NULL AND created_at < '${SECOND_INTAKE_SINCE}'`;
}
