// Register 「까 보면 과학!」 in both catalogs and refresh their cache versions.
// Run again after replacing plays/kkabo-science.html: the ?v= value follows the file. The play stands right after 히어로 만들기
// (hero-maker); every other activity keeps its place and order.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const write = (file, data) => fs.writeFileSync(path.join(root, file), data);
const hash = data => crypto.createHash('sha256').update(data.replace(/\r\n/g, '\n')).digest('hex').slice(0, 10);
const data = JSON.parse(read('data/experiments.json'));
const id = 'kkabo-science';
const entry = {
  id, title: '까 보면 과학!', icon: '🍬',
  description: '수상한 유사과학 상품을 잠자리채로 잡아 까 보면 과학자의 간식이 나옵니다. 간식을 먹고 뉴턴·패러데이·장영실 등 과학자 37명의 특기로 변신해 여덟 스테이지를 모험하는 횡스크롤 액션 게임입니다. 키보드와 모바일 터치 조작을 지원합니다.',
  path: 'plays/kkabo-science.html?v=' + hash(read('plays/kkabo-science.html')),
  date: '2026-12-10', tags: ['유사과학', '과학자', '변신', '횡스크롤', '액션', '과학 놀이']
};
const existing = data.plays.findIndex(p => p.id === id);
// Keep fields added later when refreshing an existing entry.
const kept = existing < 0 ? entry : { ...data.plays[existing], ...entry };
if (existing >= 0) data.plays.splice(existing, 1);
const hero = data.plays.findIndex(p => p.id === 'hero-maker');
if (hero < 0) throw new Error('hero-maker is not registered; check the play order before registering');
data.plays.splice(hero + 1, 0, kept);
const json = JSON.stringify(data, null, 2) + '\n';
const js = 'window.EXPERIMENTS_DATA = ' + json.trimEnd() + ';\n';
write('data/experiments.json', json); write('assets/js/experiments-data.js', js);
for (const file of ['index.html', 'lab.html', 'view.html', 'admin-k7f3x9q2.html']) {
  write(file, read(file).replace(/assets\/js\/experiments-data\.js(?:\?v=[^"\s]+)?/g,
    'assets/js/experiments-data.js?v=' + hash(js)));
}
console.log('Registered kkabo-science: ' + entry.path + ' (' + data.plays.length + ' plays)');
