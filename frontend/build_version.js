// NEWS-ADDICT-2 ■6 — 판 꼬리표를 실제 배포 판과 같게: Vercel 이 배포할 때 이 파일을 돌려 version.json 을 그 배포의 커밋으로 쓴다.
// (vercel.json buildCommand · 꾸러미 설치 없음 · node 만 씀). 커밋을 알 수 없으면(로컬 · 다른 호스팅) 저장소의 version.json 을 그대로 둔다.
// 어떤 오류에도 배포를 막지 않는다(늘 0 으로 끝남).

/** 커밋 해시와 때(ms) → version.json 에 쓸 값. 해시가 아니면 null(파일을 건드리지 않는다). */
function versionOf(sha, nowMs) {
  var s = String(sha || '');
  if (!/^[0-9a-f]{7,40}$/.test(s)) return null;
  return {
    _comment: '배포할 때 build_version.js 가 쓴 값 — commit = 이 배포의 커밋 · built = 배포한 때(KST). docs/DEPLOY_PATHS.md',
    commit: s.slice(0, 7),
    built: new Date(nowMs + 9 * 3600 * 1000).toISOString().slice(0, 16) + '+09:00',
    by: 'deploy',
  };
}

if (require.main === module) {
  try {
    var fs = require('fs');
    var path = require('path');
    var out = versionOf(process.env.VERCEL_GIT_COMMIT_SHA, Date.now());
    if (out) {
      fs.writeFileSync(path.join(__dirname, 'version.json'), JSON.stringify(out, null, 2) + '\n', 'utf8');
      console.log('version.json <- ' + out.commit + ' ' + out.built);
    } else {
      console.log('version.json kept (no VERCEL_GIT_COMMIT_SHA)');
    }
  } catch (e) {
    console.log('version.json kept (' + (e && e.message) + ')');
  }
}

module.exports = { versionOf: versionOf };
