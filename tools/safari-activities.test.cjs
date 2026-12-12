/* WebKit + small iPhone viewports. This is not a physical iPhone/Safari test. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { webkit, devices } = require('playwright');
const root = path.resolve(__dirname, '..');
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'data/experiments.json'), 'utf8'));
const resultsDir = path.join(root, '.preview-tmp/safari');

async function reachable(locator, label) {
  await locator.waitFor({ state: 'visible', timeout: 15000 });
  const hit = await locator.evaluate(element => {
    const rect = element.getBoundingClientRect();
    const target = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    return !element.disabled && rect.width > 0 && rect.height > 0 && rect.left >= -1 && rect.right <= innerWidth + 1
      && rect.top >= -1 && rect.bottom <= innerHeight + 1 && (target === element || element.contains(target));
  });
  assert.ok(hit, label + ': button is clipped, covered or disabled');
}

async function activityViewport(page, width, height) {
  const bounds = await page.locator('#expFrame').boundingBox();
  const toolbar = await page.locator('#viewerOrientationToggle').boundingBox();
  assert.ok(toolbar && toolbar.y >= 0 && toolbar.y + toolbar.height < height,
    'Orientation control must remain visible above the activity');
  const top = toolbar.y + toolbar.height;
  assert.ok(bounds && Math.abs(bounds.x) <= 1 && Math.abs(bounds.width - width) <= 1
    && Math.abs(bounds.y - top) <= 1 && Math.abs(bounds.y + bounds.height - height) <= 1,
    'Activity must fill the visible area below the orientation toolbar');
  return bounds;
}

test('WebKit: all activities on small iPhone screens, older APIs, game start and rotation', { timeout: 600000 }, async t => {
  const server = http.createServer((req, res) => {
    const relative = decodeURIComponent(new URL(req.url, 'http://localhost').pathname).replace(/^\/+/, '') || 'index.html';
    const file = path.resolve(root, relative);
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end(); return; }
    const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp' };
    res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
    fs.createReadStream(file).pipe(res);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  fs.mkdirSync(resultsDir, { recursive: true });
  let browser;
  try {
    browser = await webkit.launch({ headless: true });
    for (const entry of [...catalog.plays, ...catalog.experiments]) {
      if (process.env.SAFARI_ONLY && !process.env.SAFARI_ONLY.split(',').includes(entry.id)) continue;
      await t.test(entry.id, { timeout: 60000 }, async () => {
        const context = await browser.newContext({ ...devices['iPhone SE'], viewport: { width: 320, height: 460 }, deviceScaleFactor: 1, locale: 'ko-KR', colorScheme: 'light', serviceWorkers: 'block' });
        const page = await context.newPage();
        page.setDefaultTimeout(12000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        try {
          await context.route('**/*', route => {
            const req = route.request(), url = new URL(req.url());
            if (url.pathname.endsWith('/firebase-config.js')) return route.fulfill({ contentType: 'text/javascript', body: 'window.FIREBASE_CONFIG = {};' });
            if (req.method() === 'GET' && (url.origin === origin || ['fonts.googleapis.com', 'fonts.gstatic.com', 'cdn.jsdelivr.net'].includes(url.hostname))) return route.continue();
            return route.abort();
          });
          await context.addInitScript(id => {
            // Exercise fallbacks for APIs absent from older iOS releases.
            delete CanvasRenderingContext2D.prototype.roundRect;
            if (window.Path2D) delete Path2D.prototype.roundRect;
            window.OffscreenCanvas = undefined;
            window.DecompressionStream = undefined;
            window.createImageBitmap = () => Promise.reject(new Error('Test: image bitmap unavailable'));
            sessionStorage.setItem('visit_counted', '1');
            if (id === 'giants-shoulders' || id === 'newton-rush') {
              Element.prototype.requestFullscreen = undefined;
              Element.prototype.webkitRequestFullscreen = undefined;
            }
          }, entry.id);
          await page.goto(origin + '/view.html?id=' + encodeURIComponent(entry.id), { waitUntil: 'load', timeout: 40000 });
          await page.waitForFunction(id => {
            const frame = document.querySelector('#expFrame');
            return frame?.contentDocument?.body?.textContent.trim().length > 20 && frame.src.includes(id);
          }, entry.id);
          const frame = await (await page.locator('#expFrame').elementHandle()).contentFrame();
          assert.ok(frame, 'Activity document was not loaded');
          assert.equal(new URL(frame.url()).pathname, new URL(entry.path, origin + '/').pathname,
            'Viewer must load the catalog activity path');
          await frame.evaluate(() => Promise.race([
            Promise.all([document.fonts.ready, ...Array.from(document.images, image => image.decode().catch(() => {}))]),
            new Promise(resolve => setTimeout(resolve, 8000))
          ]));
          await page.waitForTimeout(900);
          const rotationNotice = frame.locator('#rotate, #rotateOverlay');
          if (entry.id === 'bamti-escape') {
            for (const theme of ['school', 'wave', 'prom', 'manor', 'temple', 'apes']) {
              await page.setViewportSize({ width: 568, height: 260 });
              await frame.locator('[data-id=' + theme + ']').tap();
              const game = await (await frame.locator('#frame').elementHandle()).contentFrame();
              const start = game.locator(theme === 'prom' ? '#btnStart' : '#startBtn');
              await start.scrollIntoViewIfNeeded();
              await reachable(start, theme + ' start');
              await start.tap();
              await page.waitForTimeout(250);
              assert.equal(await game.locator('#intro').isVisible(), false, theme + ' started');
              assert.ok(await game.locator('canvas').first().evaluate(c => c.width > 0 && c.height > 0), theme + ' canvas');
              await page.setViewportSize({ width: 320, height: 460 });
              await frame.locator('#rotateHint').waitFor({ state: 'visible' });
              assert.equal(await frame.locator('#rotateHint').isVisible(), true, theme + ' rotate hint');
              await page.setViewportSize({ width: 568, height: 210 });
              await frame.locator('#rotateHint').waitFor({ state: 'hidden' });
              await reachable(frame.locator('#backBtn'), theme + ' return control');
              await frame.locator('#backBtn').tap();
              await frame.locator('#okBtn').tap();
              assert.equal(await frame.locator('#menu').isVisible(), true);
            }
          }
          const needsLandscape = await rotationNotice.count() > 0 && await rotationNotice.first().isVisible();
          if (needsLandscape) {
            assert.match(await rotationNotice.first().innerText(), /가로|돌려/, 'Portrait must explain how to enter the landscape activity');
            await page.setViewportSize({ width: 568, height: 260 });
            await page.waitForTimeout(250);
            assert.equal(await rotationNotice.first().isVisible(), false, 'Rotation notice must clear when the phone is turned');
          }
          if (entry.id === 'giants-shoulders') {
            assert.ok(await frame.locator('#app').evaluate(app => app.classList.contains('expanded-screen')), 'Phone must expand without the Fullscreen API');
            await frame.locator('.giants-screen-restore').tap();
            assert.equal(await frame.locator('#app').evaluate(app => app.classList.contains('expanded-screen')), false);
            await frame.locator('#fullscreenButton').tap();
            assert.ok(await frame.locator('#app').evaluate(app => app.classList.contains('expanded-screen')), '크게 보기 must work even when native fullscreen is unavailable');
          }
          if (entry.id === 'newton-rush' || entry.id === 'physics-fighter' || entry.id === 'giants-shoulders') {
            const selector = { 'newton-rush': '#start', 'physics-fighter': '#startBtn', 'giants-shoulders': '[data-do=new]' }[entry.id];
            const start = frame.locator(selector);
            // Loading must finish without requiring a first keyboard/mouse action.
            await frame.waitForFunction(selector => !document.querySelector(selector)?.disabled, selector);
            for (const [width, height] of [[320, 460], [568, 260], [568, 210], [375, 550], [667, 310], [320, 460]]) {
              if (height === 210 && entry.id === 'physics-fighter') continue;
              if (needsLandscape && height > width) continue;
              await page.setViewportSize({ width, height });
              await page.waitForTimeout(150);
              await activityViewport(page, width, height);
              await reachable(start, entry.id + ' ' + width + '×' + height);
              if (entry.id === 'giants-shoulders' && height === 210 && process.env.SAFARI_SCREENSHOTS === '1') {
                await page.screenshot({ path: path.join(resultsDir, 'giants-se-address-bar-start.png') });
              }
            }
            await start.tap();
            await page.waitForTimeout(500);
            if (entry.id === 'newton-rush') {
              assert.equal(await frame.locator('body').getAttribute('data-mode'), 'running');
              await reachable(frame.locator('#jump'), 'Jump control');
              await frame.locator('#jump').tap();
              // A nonzero canvas is not enough: short Safari screens must devote
              // nearly all their height to gameplay, not stacked information rows.
              for (const [width, height] of [[568, 260], [667, 310], [568, 210]]) {
                await page.setViewportSize({ width, height });
                await page.waitForTimeout(180);
                const viewport = await activityViewport(page, width, height);
                const stage = await frame.locator('#stage').boundingBox();
                assert.ok(stage.height >= viewport.height * .9 && stage.y >= viewport.y
                  && stage.y + stage.height <= viewport.y + viewport.height,
                  `Runner at ${width}×${height} must fill the visible height; got ${stage.height}px`);
                for (const control of ['#jump', '#slide', '#pause']) await reachable(frame.locator(control), control);
              }
              const stageBeforeLore = await frame.locator('#stage').boundingBox();
              await frame.locator('#lore-card').waitFor({ state: 'visible' });
              await page.waitForTimeout(1150); // Let the actual science note slide into view.
              const note = await frame.locator('#lore-idea').boundingBox();
              const viewport = await activityViewport(page, 568, 210);
              assert.ok(note.width > 0 && note.x >= viewport.x && note.x + note.width <= viewport.x + viewport.width
                && note.y + note.height < viewport.y + 120,
                'Science clue must remain readable above the runner');
              assert.equal((await frame.locator('#stage').boundingBox()).height, stageBeforeLore.height,
                'Science notes must not shrink gameplay');
              if (process.env.SAFARI_SCREENSHOTS === '1') await page.screenshot({ path: path.join(resultsDir, 'newton-se-landscape-play.png') });
              await frame.locator('#pause').tap();
              await reachable(frame.locator('#resume'), 'Resume on shortest landscape screen');
              await frame.locator('#resume').tap();
              assert.equal(await frame.locator('body').getAttribute('data-mode'), 'running');
            }
            if (entry.id === 'physics-fighter') assert.equal(await frame.locator('#fightScreen').isVisible(), true);
            if (entry.id === 'giants-shoulders') assert.equal(await frame.locator('[data-do=new]').count(), 0);
          }
          if (entry.id === 'lunch-tray') {
            const solo = frame.locator('#home [data-a=solo]');
            const hint = frame.locator('#keys [data-a=hint]');
            const put = frame.locator('#keys [data-a=put]');
            for (const [width, height] of [[568, 210], [320, 460]]) {
              await page.setViewportSize({ width, height });
              await page.waitForTimeout(200);
              await reachable(solo, 'Lunch mission ' + width + '×' + height);
              await reachable(frame.locator('#home [data-a=two]'), 'Two chefs ' + width + '×' + height);
            }
            await solo.tap();
            await reachable(hint, 'Lunch hint');
            await frame.locator('#cells [data-index="2"]').tap();
            await frame.locator('#top [data-a=science]').tap();
            const moments = frame.locator('#modal .moments td');
            assert.deepEqual(await moments.allTextContents(), ['−0.08624', '+0.08624', '0.00000']);
            await frame.locator('#modal .exit').tap();
            await page.setViewportSize({ width: 568, height: 210 });
            await page.waitForTimeout(250);
            await reachable(put, 'Lunch landscape serve');
            await put.tap();
            await frame.locator('#order .big b').filter({ hasText: '주먹밥' }).waitFor({ state: 'visible' });
            assert.match(await frame.locator('#numbers').innerText(), /−2\.63 cm/);
            await reachable(hint, 'Lunch landscape hint');
          }
          if (entry.id === 'echo-night') {
            const start = frame.locator('#home [data-act=start]');
            const ping = frame.locator('[data-act=ping]');
            const log = frame.locator('[data-act=log]');
            for (const [width, height] of [[568, 210], [320, 460]]) {
              await page.setViewportSize({ width, height });
              await page.waitForTimeout(200);
              await reachable(start, 'Echo Night start ' + width + '×' + height);
            }
            await start.tap();
            await reachable(ping, 'Echo Night portrait pulse');
            await ping.tap();
            await frame.locator('#cue b').filter({ hasText: '친구가 깨어났어요!' }).waitFor({ state: 'visible' });
            await log.tap();
            const rows = frame.locator('#card tbody tr');
            assert.equal(await rows.count(), 4);
            assert.match(await rows.first().innerText(), /위\s+130\.0 ms\s+22\.10 m/);
            await page.setViewportSize({ width: 568, height: 210 });
            await page.waitForTimeout(250);
            assert.match(await rows.first().innerText(), /오른쪽\s+130\.0 ms\s+22\.10 m/);
            await frame.locator('#card .x').tap();
            for (const name of ['pause', 'log', 'hint', 'ping']) {
              await reachable(frame.locator('#stage [data-act=' + name + ']'), 'Echo Night landscape ' + name);
            }
          }
          if (entry.id === 'penguin-flick') {
            const duel = frame.locator('#home [data-do=duel]');
            for (const [width, height] of [[568, 210], [320, 460]]) {
              await page.setViewportSize({ width, height });
              await page.waitForTimeout(200);
              await reachable(duel, 'Penguin Flick duel ' + width + '×' + height);
            }
            await duel.tap();
            const first = frame.locator('[data-do=stage][data-index="0"]');
            await first.waitFor({state:'visible'});
            await first.tap();
            await reachable(frame.locator('[data-do=pause]'), 'Penguin Flick pause');
            await frame.locator('[data-do=pause]').tap();
            const mode = frame.locator('[data-do=pull]');
            assert.match(await mode.innerText(), /당기기/);
            await mode.tap();
            assert.match(await mode.innerText(), /밀기/);
            await mode.tap();
            await frame.locator('#panel .big[data-do=close]').tap();
            await page.setViewportSize({ width: 568, height: 260 });
            await page.waitForTimeout(250);
            await reachable(frame.locator('[data-do=record]'), 'Penguin Flick collision log');
          }
          if (entry.id === 'orbit-cats') {
            const start = frame.locator('#home [data-action=start]');
            const launch = frame.locator('#launch');
            const aim = frame.locator('[data-action="angle+"]');
            for (const [width, height] of [[568, 210], [667, 310], [320, 460]]) {
              await page.setViewportSize({ width, height });
              await page.waitForTimeout(180);
              await reachable(start, 'Orbit Rescue start ' + width + '×' + height);
            }
            await start.tap();
            await reachable(launch, 'Orbit Rescue launch');
            await reachable(aim, 'Orbit Rescue angle');
            const speed = await frame.locator('#speedVal').innerText();
            await aim.tap();
            assert.equal(await frame.locator('#speedVal').innerText(), speed);
            await frame.locator('[data-action=reset]').tap();
            await page.setViewportSize({ width: 568, height: 210 });
            await page.waitForTimeout(180);
            await reachable(launch, 'Orbit Rescue short landscape');
            await launch.tap();
            await frame.locator('#panel[data-type=finished]').waitFor({ state: 'visible', timeout: 15000 });
            assert.match(await frame.locator('#stat').innerText(), /1\/1/);
            await frame.locator('[data-action=next]').tap();
            await frame.locator('#launch').waitFor({ state: 'visible' });
            assert.match(await frame.locator('#stage').innerText(), /MISSION 02/);
          }
          if (entry.id === 'faraday-flight') {
            await frame.waitForFunction(() => !document.querySelector('#startBtn').disabled);
            for (const viewport of [{width:320,height:460},{width:568,height:210},{width:667,height:310}]) {
              await page.setViewportSize(viewport);
              await page.waitForTimeout(150);
              await reachable(frame.locator('#startBtn'), 'Faraday start '+viewport.width+'x'+viewport.height);
            }
            await page.setViewportSize({width:320,height:460});
            await frame.locator('#startBtn').click();
            await reachable(frame.locator('#briefingLaunch'), 'Faraday chapter launch');
            await frame.locator('#briefingLaunch').click();
            await frame.waitForFunction(() => document.body.dataset.mode === 'play');
            await reachable(frame.locator('#pulseBtn'), 'Faraday special');
            await frame.locator('#pulseBtn').click();
            await frame.locator('#pauseBtn').click();
            await frame.locator('[data-action=resume]').click();
            assert.equal(await frame.locator('#modal').isVisible(), false);
          }
          if (entry.id === 'afterlight') {
            const start = frame.locator('#startBtn');
            for (const [width, height] of [[320, 460], [568, 260], [568, 210], [375, 550], [667, 310]]) {
              await page.setViewportSize({ width, height });
              await page.waitForTimeout(180);
              await reachable(start, 'Afterlight start ' + width + '×' + height);
            }
            await page.setViewportSize({ width: 320, height: 460 });
            await start.tap();
            assert.equal(await frame.locator('body').getAttribute('data-mode'), 'play');
            const mirror = frame.locator('[data-action=rotate]').first();
            await mirror.scrollIntoViewIfNeeded();
            await reachable(mirror, 'Afterlight mirror');
            await mirror.tap();
            assert.ok(await frame.locator('#sendBtn').isEnabled(), 'Correct optical path enables sending');
            await frame.locator('#sendBtn').tap();
            await frame.locator('[data-action=next]').tap();
            assert.equal(await frame.locator('#levelTitle').innerText(), '옥상 사이의 길');
          }
          if (entry.id === 'center-of-mass') {
            await frame.getByRole('button', {name:'재료가 있는 곳',exact:true}).tap();
            const start=frame.getByRole('button', {name:'직접 찾아보기',exact:true});
            await start.scrollIntoViewIfNeeded();await reachable(start,'Center of mass start');await start.tap();
            const assertAttachmentOnEdge=async()=>{
              const distance=await frame.locator('svg.stage').evaluate(svg=>{
                const pin=svg.querySelector('[data-attachment]'),m=pin.transform.baseVal.consolidate().matrix;
                const points=pin.parentElement.querySelector('polygon').points;
                let nearest=Infinity;
                for(let i=0;i<points.numberOfItems;i++){
                  const a=points.getItem(i),b=points.getItem((i+1)%points.numberOfItems);
                  const dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((m.e-a.x)*dx+(m.f-a.y)*dy)/(dx*dx+dy*dy)));
                  nearest=Math.min(nearest,Math.hypot(m.e-a.x-t*dx,m.f-a.y-t*dy));
                }
                return nearest;
              });
              assert.ok(distance<.0001,'The displayed attachment stays on the plate boundary');
            };
            await assertAttachmentOnEdge();
            const firstPosition=frame.locator('#attachment-position');
            assert.ok(await firstPosition.isVisible(),'First attachment has the same edge slider as the second');
            const firstX=Number(await firstPosition.inputValue());
            await frame.getByRole('button',{name:'오른쪽으로 점 옮기기',exact:true}).tap();
            assert.ok(Number(await firstPosition.inputValue())>firstX,'First attachment moves right along the edge');
            await assertAttachmentOnEdge();
            await frame.locator('svg.stage').tap();
            await assertAttachmentOnEdge(); // Tapping the interior chooses its upper edge, never an interior pin.
            const firstPin=await frame.locator('[data-attachment]').getAttribute('transform');
            await frame.locator('svg.stage').press('ArrowDown');
            assert.equal(await frame.locator('[data-attachment]').getAttribute('transform'),firstPin,'Vertical keys cannot move the attachment into the plate');
            const hang=frame.getByRole('button',{name:'이 점에 매달아 보기',exact:true});
            await hang.scrollIntoViewIfNeeded();await reachable(hang,'Center of mass hang');await hang.tap();
            await frame.locator('[data-live-plumb]').waitFor({state:'visible'});
            const save=frame.getByRole('button',{name:'찾았어요 · 점선 A 남기기',exact:true});
            await frame.waitForFunction(()=>document.querySelector('.rotation-feedback')?.textContent.includes('처음 회전:'),null,{timeout:10000});
            assert.equal(await save.isEnabled(),true,'Students may record an off-balance first choice');
            await frame.getByRole('button',{name:'원래 방향으로 · 점 다시 고르기',exact:true}).tap();
            // The first uniform triangle has x_cm=(-105-70+125)/3=-50/3.
            // Set its visible range control, rather than changing game state.
            await firstPosition.evaluate(input=>{input.value='-16.7';input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));});
            await assertAttachmentOnEdge();
            await hang.scrollIntoViewIfNeeded();await hang.tap();
            assert.equal(await save.isEnabled(),true,'Recording does not require waiting for an automatic judgment');
            await frame.waitForFunction(()=>{const b=Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('점선 A 남기기'));return b&&!b.disabled;},null,{timeout:10000});
            await save.scrollIntoViewIfNeeded();await save.tap();
            await frame.getByRole('button',{name:'물체 90° 돌리기',exact:true}).tap();
            assert.equal(await frame.locator('[data-line="A"]').count(),1);
            const position=frame.locator('#attachment-position'),before=Number(await position.inputValue());
            await frame.getByRole('button',{name:'오른쪽으로 점 옮기기',exact:true}).tap();
            assert.ok(Number(await position.inputValue())>before,'Second attachment moves right along upper material edge');
            await assertAttachmentOnEdge();
            for(const size of [{width:390,height:844},{width:844,height:390},{width:568,height:260}]){
              await page.setViewportSize(size);
              const metrics=await frame.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth+1,buttons:[...document.querySelectorAll('.attachment-arrows button')].map(b=>({w:b.getBoundingClientRect().width,h:b.getBoundingClientRect().height})),plate:document.querySelector('.experiment').getBoundingClientRect().toJSON(),controls:document.querySelector('.control-panel').getBoundingClientRect().toJSON()}));
              assert.equal(metrics.overflow,false,'Phone layout must not scroll horizontally');
              assert.ok(metrics.buttons.every(b=>b.w>=44&&b.h>=44),'Movement buttons need 44px touch targets');
              if(size.width>size.height)assert.ok(metrics.plate.right<=metrics.controls.left,'Landscape keeps the plate beside the controls');
            }
            await page.setViewportSize({width:844,height:390});
            const right=frame.getByRole('button',{name:'오른쪽으로 점 옮기기',exact:true});
            await right.scrollIntoViewIfNeeded();await reachable(right,'Phone movement');
            const box=await right.boundingBox(),holdStart=Number(await position.inputValue());
            await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();
            try{await frame.waitForFunction(start=>Number(document.querySelector('#attachment-position').value)>=start+9,holdStart,{timeout:3000});}finally{await page.mouse.up();}
            const stopped=await position.inputValue();await page.waitForTimeout(200);
            assert.equal(await position.inputValue(),stopped,'Releasing a held button stops movement');
            await assertAttachmentOnEdge();
            const chosenPin=await frame.locator('[data-attachment]').evaluate(p=>{const m=p.transform.baseVal.consolidate().matrix;return {x:m.e,y:m.f};});
            await hang.scrollIntoViewIfNeeded();await hang.tap();
            const saveB=frame.getByRole('button',{name:'찾았어요 · 점선 B 남기기',exact:true});
            assert.equal(await saveB.isEnabled(),true,'Second line can be recorded immediately');
            await frame.waitForFunction(()=>document.querySelector('.rotation-feedback')?.textContent.includes('처음 회전:'),null,{timeout:10000});
            assert.equal(await saveB.isEnabled(),true,'A visibly wrong second choice still can be recorded');
            await saveB.scrollIntoViewIfNeeded();await reachable(saveB,'Save second phone observation');await saveB.tap();
            const recordedPin=await frame.locator('[data-line="B"] line').first().evaluate(l=>({x:(l.x1.baseVal.value+l.x2.baseVal.value)/2,y:(l.y1.baseVal.value+l.y2.baseVal.value)/2}));
            assert.ok(Math.hypot(recordedPin.x-chosenPin.x,recordedPin.y-chosenPin.y)<.0001,'B records the selected point without correcting it');
            await frame.locator('svg.stage').scrollIntoViewIfNeeded();
            const crossing=await frame.evaluate(()=>{
              const read=name=>{const l=document.querySelector('[data-line="'+name+'"] line'),m=l.getScreenCTM(),p=new DOMPoint(l.x1.baseVal.value,l.y1.baseVal.value).matrixTransform(m),q=new DOMPoint(l.x2.baseVal.value,l.y2.baseVal.value).matrixTransform(m);return {x:p.x,y:p.y,dx:q.x-p.x,dy:q.y-p.y};};
              const a=read('A'),b=read('B'),cross=a.dx*b.dy-a.dy*b.dx,t=((b.x-a.x)*b.dy-(b.y-a.y)*b.dx)/cross;
              return {x:a.x+t*a.dx,y:a.y+t*a.dy,independence:Math.abs(cross)/Math.hypot(a.dx,a.dy)/Math.hypot(b.dx,b.dy)};
            });
            assert.ok(crossing.independence>.99,'The recorded phone lines give two independent directions');
            const frameBox=await page.locator('#expFrame').boundingBox();await page.mouse.click(frameBox.x+crossing.x,frameBox.y+crossing.y);
            const guess=frame.locator('[data-guess]');assert.equal(await guess.count(),1);
            const originalGuess=await guess.getAttribute('transform');
            await page.setViewportSize({width:390,height:844});
            assert.equal(await guess.getAttribute('transform'),originalGuess,'Changing phone orientation preserves the chosen point');
            const adjust=frame.getByRole('button',{name:'교점 오른쪽',exact:true});await adjust.scrollIntoViewIfNeeded();await reachable(adjust,'Fine adjustment on portrait phone');await adjust.tap();
            assert.notEqual(await guess.getAttribute('transform'),originalGuess,'Touch fine adjustment moves the answer');
            const submit=frame.getByRole('button',{name:'여기가 질량중심!',exact:true});await submit.scrollIntoViewIfNeeded();await reachable(submit,'Submit phone answer');await submit.tap();
            const score=Number((await frame.locator('.round-score strong').innerText()).split('/')[0]);
            assert.ok(Number.isInteger(score)&&score>=0&&score<95,'An inaccurate chosen B line leads to a lower integer score');
          }
          if (entry.id === 'kkabo-science') {
            // One canvas draws the whole game; a tap anywhere on its title starts it. body[data-scene] names the
            // current screen (title → story → map → play) and body[data-view] is "3d" once WebGL is running.
            const screen = frame.locator('#game');
            const scene = () => frame.locator('body').getAttribute('data-scene');
            await frame.waitForFunction(() => document.body.dataset.scene === 'title' && document.body.dataset.view);
            for (const [width, height] of [[320, 460], [568, 260], [568, 210]]) {
              await page.setViewportSize({ width, height });
              await page.waitForTimeout(180);
              await reachable(screen, 'Kkabo title ' + width + '×' + height);
            }
            await page.setViewportSize({ width: 568, height: 260 });
            await page.waitForTimeout(180);
            await screen.tap();
            if (await frame.locator('body').getAttribute('data-view') === '3d') {
              await frame.waitForFunction(() => document.body.dataset.scene !== 'title');
              // First visit: story pages turn on taps. The map's start button is the bottom middle of the picture.
              for (let i = 0; i < 20 && await scene() === 'story'; i++) { await screen.tap(); await page.waitForTimeout(400); }
              assert.equal(await scene(), 'map', 'Story pages must lead to the stage map');
              const picture = await screen.boundingBox();
              await screen.tap({ position: { x: picture.width / 2, y: picture.height * .9 } });
              await frame.waitForFunction(() => document.body.dataset.scene === 'play');
              // The touch pad and the three buttons must stay on screen and uncovered, sideways and upright.
              for (const [width, height] of [[568, 260], [320, 460]]) {
                await page.setViewportSize({ width, height });
                await page.waitForTimeout(250);
                for (const control of ['#dpad', '#bA', '#bB', '#bC']) await reachable(frame.locator(control), 'Kkabo ' + control + ' ' + width + '×' + height);
              }
              await frame.locator('#bA').tap();
            } else {
              // Without WebGL the title keeps its notice instead of starting a game it cannot draw.
              await page.waitForTimeout(500);
              assert.equal(await scene(), 'title', 'Without WebGL the game must stay on its notice');
            }
          }
          if (entry.id === 'hero-maker') {
            const normalized = await frame.evaluate(async () => {
              const canvas = document.createElement('canvas'); canvas.width = 40; canvas.height = 30;
              canvas.getContext('2d').fillRect(0, 0, 40, 30);
              const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
              return normalizePhotoFile(new File([blob], 'test.png', { type: 'image/png' }));
            });
            assert.ok(normalized.startsWith('data:image/jpeg;base64,'), 'Photo fallback failed');
          }
          if (entry.id === 'newton-laws') {
            for (const [tab, button] of [['law1', '#l1-push'], ['law2', '#l2-go'], ['law3', '#l3-push']]) {
              await frame.locator('[data-tab=' + tab + ']').tap();
              for (const [width, height] of [[320, 460], [568, 260]]) {
                await page.setViewportSize({ width, height });
                await page.waitForTimeout(180);
                const bounds = await frame.locator('#' + tab + ' canvas').boundingBox();
                assert.ok(bounds.height >= 140, tab + ': drawing space must not collapse');
                await frame.locator(button).tap();
              }
            }
          }
          if (entry.path.startsWith('experiments/')) {
            // Exercise a visible start/play button and one setting, when present.
            const controls = frame.locator('button');
            for (let i = 0; i < await controls.count(); i++) {
              const button = controls.nth(i);
              if (/시작|재생|▶/.test(await button.innerText()) && await button.isVisible() && await button.isEnabled()) {
                await button.tap(); break;
              }
            }
            const range = frame.locator('input[type=range]').first();
            if (await range.count()) await range.evaluate(input => { input.value = String((Number(input.min) + Number(input.max)) / 2); input.dispatchEvent(new Event('input', { bubbles: true })); });
          }
          for (const [width, height] of [[320, 460], [568, 260]]) {
            await page.setViewportSize({ width, height });
            await page.waitForTimeout(350);
            if (needsLandscape && height > width) { assert.equal(await rotationNotice.first().isVisible(), true); continue; }
            const drawing = await frame.evaluate(() => {
              const canvases = Array.from(document.querySelectorAll('canvas')).filter(c => c.getBoundingClientRect().width > 0);
              return !canvases.length || canvases.some(c => c.width > 0 && c.height > 0 && c.getBoundingClientRect().height > 16);
            });
            assert.ok(drawing, 'Activity canvas collapsed after rotation');
          }
          assert.deepEqual(errors, [], 'JavaScript errors');
          if (process.env.SAFARI_SCREENSHOTS === '1') await page.screenshot({ path: path.join(resultsDir, entry.id + '-passed.png') });
        } catch (error) {
          await page.screenshot({ path: path.join(resultsDir, entry.id + '.png') }).catch(() => {});
          fs.writeFileSync(path.join(resultsDir, entry.id + '.txt'), String(error.stack || error) + '\n' + errors.join('\n'));
          throw error;
        } finally { await context.close(); }
      });
    }
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
});
