// NEWS-ADDICT-2 ■5 — 세계 지도(대문)가 쓰는 작은 찾아보기를 짓는다: frontend/data/country_index.json
// 큰 나라별 지표 파일(4.1MB)을 대문에서 받지 않게, 나라마다 이름과 분야별 지표 수만 뽑는다(규칙 = countries_rules.js globeIndex).
// 쓰는 법(backend 에서): node test/build_country_index.js
const fs = require('fs');
const path = require('path');
const front = path.join(__dirname, '..', '..', 'frontend');
const R = require(path.join(front, 'assets', 'countries', 'countries_rules.js'));
const big = JSON.parse(fs.readFileSync(path.join(front, 'data', 'addict_store_export_v1.json'), 'utf8'));
const out = path.join(front, 'data', 'country_index.json');
fs.writeFileSync(out, JSON.stringify(R.globeIndex(big)) + '\n', 'utf8');
console.log(out, fs.statSync(out).size, 'bytes', Object.keys(R.globeIndex(big).countries).length, 'countries');
