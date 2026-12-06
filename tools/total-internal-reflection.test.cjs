'use strict';
// Test the actual HTML model and actual UI event handlers.
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const html=fs.readFileSync(path.join(__dirname,'..','experiments','total-internal-reflection.html'),'utf8');
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];new vm.Script(script);
const pure=script.slice(script.indexOf('function fresnel'),script.indexOf('const SAMPLES'));
const model=vm.runInNewContext('const DEG=Math.PI/180;'+pure+';fresnel;');
let cases=0,maxResidual=0;
for(const n of [1.33,1.5,2.41])for(const [n1,n2]of [[n,1],[1,n]])for(let i=0;i<=899;i++){
 const a=i/10,f=model(n1,n2,a),demand=n1/n2*Math.sin(a*Math.PI/180);
 assert.equal(f.status,demand>1?'tir':'refract');assert(Math.abs(f.R+f.T-1)<1e-12);assert(f.R>=0&&f.T>=0);
 if(f.tir){assert.equal(f.rDeg,null);assert.equal(f.sinR,null);assert.equal(f.ratio,null);assert.equal(f.R,1);}
 else{
  const residual=Math.abs(n1*Math.sin(a*Math.PI/180)-n2*Math.sin(f.rDeg*Math.PI/180));maxResidual=Math.max(maxResidual,residual);assert(residual<1e-12);
  if(a===0)assert.equal(f.ratio,null);else assert(Math.abs(f.ratio-n2/n1)<1e-12);
  assert(f.rDeg>=0&&f.rDeg<90);
 }
 cases++;
}
for(const n of [1.33,1.5,2.41]){
 const tc=Math.asin(1/n)*180/Math.PI,f=model(n,1,tc);
 assert.equal(f.status,'critical');assert(!f.tir);assert.equal(f.rDeg,90);assert.equal(f.sinR,1);assert(Math.abs(f.ratio-1/n)<1e-12);
 assert.equal(f.T,0);assert.equal(model(n,1,tc-1e-6).status,'refract');assert.equal(model(n,1,tc+1e-6).status,'tir');
}
assert(Math.abs(model(1.5,1,30).rDeg-48.59037789072914)<1e-10);
assert(Math.abs(model(1,1.5,30).rDeg-19.47122063449069)<1e-10);
console.log(`PASS 스넬 법칙·사인값 비 ${cases}상태, 최대 잔차 ${maxResidual.toExponential(2)}; 0/0·정확 임계각 90°·전반사 경계`);
function context(){const t={events:[],points:[],clearRect(){this.events=[]},beginPath(){this.points=[]},moveTo(x,y){assert(Number.isFinite(x)&&Number.isFinite(y));this.points.push({x,y})},lineTo(x,y){assert(Number.isFinite(x)&&Number.isFinite(y));this.points.push({x,y})},stroke(){this.events.push({type:'stroke',points:[...this.points],width:this.lineWidth,color:this.strokeStyle})},arc(...args){assert(args.every(x=>typeof x!=='number'||Number.isFinite(x)));this.events.push({type:'arc',args})},fillRect(...args){assert(args.every(Number.isFinite));this.events.push({type:'fillRect',args,color:this.fillStyle})},measureText(t){return {width:String(t).length*6}},createLinearGradient(){return {addColorStop(){}}}};return new Proxy(t,{get(t,k){return k in t?t[k]:(()=>{})},set(t,k,v){t[k]=v;return true}})}
const nodes=new Map(),groups={'#smpRow button':[],'#dirRow button':[],'[data-step]':[]};let raf;
class Node{
 constructor(id){this.id=id;this.events={};this.style={};this.dataset={};this.attrs={};this.classList={add(){},remove(){},toggle(){}};this.disabled=false;this.hidden=id==='help';this.value='';this.ctx=context();this.children=[];}
 addEventListener(t,fn){(this.events[t]??=[]).push(fn)}
 emit(t,e={}){for(const fn of this.events[t]??[])fn({target:this,preventDefault(){},...e})}
 click(){if(!this.disabled)this.emit('click')}
 setAttribute(k,v){this.attrs[k]=v}
 hasAttribute(k){return k in this.attrs}
 focus(){document.activeElement=this}
 setPointerCapture(){}
 getContext(){return this.ctx}
 getBoundingClientRect(){return {width:700,height:500,left:0,top:0}}
 querySelector(){return new Node('key')}
}
const $=id=>{if(!nodes.has(id))nodes.set(id,new Node(id));return nodes.get(id)};
for(const m of html.matchAll(/\bid="([^"]+)"/g))$(m[1]);
for(const [attr,group]of [['s','#smpRow button'],['d','#dirRow button'],['step','[data-step]']])for(const m of html.matchAll(new RegExp('<button\\b[^>]*data-'+attr+'="([^"]+)"','g'))){const b=new Node(attr+'-'+m[1]);b.dataset[attr]=m[1];groups[group].push(b);}
const document={getElementById:$,querySelectorAll:q=>groups[q]||[],querySelector:q=>$(q),documentElement:{style:{}},activeElement:null,addEventListener(){}};
const sandbox={document,window:{devicePixelRatio:1},screen:{},ResizeObserver:class{observe(){}},matchMedia:()=>({matches:false}),getComputedStyle:()=>({rowGap:'9',paddingTop:'11',paddingBottom:'11'}),requestAnimationFrame(fn){raf=fn;return 1},setTimeout(){return 1},clearTimeout(){}};
const at=script.lastIndexOf('})();');vm.runInNewContext(script.slice(0,at)+'globalThis.app={S,setTheta,n1n2,recordCurrent,toggleTrend,analyzeRecords,trendSegment};'+script.slice(at),sandbox);const app=sandbox.app,flush=()=>{const f=raf;raf=null;if(f)f()};flush();
const button=(attr,value)=>Object.values(groups).flat().find(b=>b.dataset[attr]===String(value));
// Only an explicit record adds a point; every valid record immediately adds one.
const points=()=>$('graph').ctx.events.filter(e=>e.type==='arc'),trend=()=>$('graph').ctx.events.find(e=>e.type==='stroke'&&e.width===1.8);
const shading=()=>$('graph').ctx.events.find(e=>e.type==='fillRect'&&e.color==='#f4e5e1');
assert.equal(app.S.observations.length,0);assert.equal(app.S.plot,null);assert($('trendBtn').disabled);assert.equal(points().length,0);assert(!nodes.has('drawBtn'));
for(const id of ['trialA','trialB','trialC']){$(id).click();flush();}
$('thRange').value='60';$('thRange').emit('input');$('thRange').emit('change');flush();
assert.equal(app.S.observations.length,0);assert.equal(app.S.plot,null);
for(const [i,angle] of [10,20,30,40].entries()){
 app.setTheta(angle);flush();assert.equal(points().length,i);$('recordBtn').click();flush();
 assert.equal(app.S.observations.length,i+1);assert.equal(points().length,i+1);assert($('trendBtn').disabled);assert(!trend());assert($('observations').innerHTML.includes(`<td>${$('vTh').textContent}</td><td>${$('vRef').textContent}</td>`));
 for(const [j,p] of app.S.observations.entries()){assert(Math.abs(points()[j].args[0]-(44+428*p.sinI))<1e-9);assert(Math.abs(points()[j].args[1]-(30+428*(1-p.sinR)))<1e-9);}
}
assert.equal(app.S.observations.length,4);$('trendBtn').click();flush();assert(!app.S.showTrend);assert.equal(app.toggleTrend(),false);flush();assert.equal(points().length,4);
app.setTheta(50);flush();assert.equal(app.S.observations.length,4);$('recordBtn').click();flush();assert.equal(app.S.observations.length,5);assert(!$('trendBtn').disabled);assert.equal(app.S.plot.rows.length,5);assert.equal(points().length,5);assert(!trend());
$('recordBtn').click();flush();assert.equal(app.S.observations.length,5);assert($('recordStatus').textContent.includes('이미'));
assert.equal(points().length,5);assert(!app.S.showTrend);
$('trendBtn').click();flush();assert(app.S.showTrend);assert.equal($('trendBtn').textContent,'추세선 숨기기');const line=trend();assert(line);assert.equal(line.points.length,2);
const side=428;assert(line.points[0].x<44+side*app.S.plot.stats.minX);assert.equal(line.points[1].x,44+side);assert(line.points[1].x>44+side*app.S.plot.stats.maxX);
$('trendBtn').click();flush();assert(!app.S.showTrend);assert.equal(points().length,5);assert(!trend());assert.equal($('trendBtn').textContent,'추세선 그리기');assert(!$('graphNote').textContent.includes('기울기 m'));$('trendBtn').click();flush();assert(app.S.showTrend);
const snapshot=JSON.stringify(app.S.plot.rows);app.setTheta(60);flush();assert.equal(JSON.stringify(app.S.plot.rows),snapshot);assert.equal(app.S.observations.length,5);
$('recordBtn').click();flush();assert.equal(app.S.observations.length,6);assert.equal(app.S.plot.rows.length,6);assert.equal(points().length,6);assert(!app.S.showTrend);assert(!trend());assert(!$('trendBtn').disabled);
$('trendBtn').click();flush();assert(app.S.showTrend);assert(trend());assert.equal(app.S.plot.rows.length,6);$('clearBtn').click();flush();assert.equal(app.S.observations.length,0);assert.equal(app.S.plot,null);assert.equal(points().length,0);assert(!trend());assert($('trendBtn').disabled);
const makeRows=angles=>angles.map(theta=>{const f=model(1,1.5,theta),sinI=Number(f.sinI.toFixed(5)),sinR=Number(f.sinR.toFixed(5));return {theta,rDeg:Number(f.rDeg.toFixed(2)),sinI,sinR,ratio:Number((sinI/sinR).toFixed(4))}});
const normal=makeRows([10,20,30,40,50]);assert(app.analyzeRecords(normal).consistent);assert.equal(app.analyzeRecords(normal.slice(0,4)),null);assert.equal(app.analyzeRecords(Array(5).fill(normal[0])),null);
assert.equal(app.analyzeRecords([...normal.slice(0,4),{...normal[4],sinR:NaN}]),null);
const reversed=app.analyzeRecords([...normal].reverse());assert(Math.abs(reversed.mean-app.analyzeRecords(normal).mean)<1e-12);
const narrow=makeRows([10,10.1,10.2,10.3,10.4]);assert(app.analyzeRecords(narrow).span<1);
app.S.observations=narrow;assert(app.toggleTrend());flush();assert($('key2').innerHTML.includes('범위가 좁'));
const outlier=normal.map(p=>({...p}));outlier[2].sinR=Number((outlier[2].sinR*.7).toFixed(5));outlier[2].ratio=Number((outlier[2].sinI/outlier[2].sinR).toFixed(4));assert(!app.analyzeRecords(outlier).consistent);
app.S.observations=outlier;app.S.showTrend=false;assert(app.toggleTrend());flush();assert($('key1').innerHTML.includes('일정하다고 단정할 수 없습니다'));assert($('graphNote').textContent.includes('굴절률 추정은 보류'));assert(!$('graphNote').textContent.includes('n시료'));
const offset=normal.map((p,i)=>{const sinI=(i+1)/10,sinR=.1+.5*sinI;return {...p,sinI,sinR,ratio:sinI/sinR}}),offsetFit=app.analyzeRecords(offset);assert(Math.abs(offsetFit.intercept-.1)<1e-12);assert(Math.abs(offsetFit.slope-.5)<1e-12);
const offsetLine=app.trendSegment(offsetFit,1,1.5);assert.equal(offsetLine.start.x,0);assert(Math.abs(offsetLine.start.y-.1)<1e-12);assert.equal(offsetLine.end.x,1);assert(Math.abs(offsetLine.end.y-.6)<1e-12);
const criticalLine=app.trendSegment({slope:1.5,intercept:0},1.5,1);assert.equal(criticalLine.start.x,0);assert.equal(criticalLine.start.y,0);assert.equal(criticalLine.end.x,2/3);assert.equal(criticalLine.end.y,1);
const lowerClip=app.trendSegment({slope:.5,intercept:-.1},1,1.5);assert(Math.abs(lowerClip.start.x-.2)<1e-12);assert.equal(lowerClip.start.y,0);assert.equal(lowerClip.end.x,1);
assert.equal(app.trendSegment({slope:0,intercept:2},1,1.5),null);assert.equal(app.trendSegment({slope:NaN,intercept:0},1,1.5),null);
for(const sample of ['water','glass','diamond']){
 button('s',sample).click();button('d','out').click();flush();assert.equal(app.S.observations.length,0);assert.equal(app.S.plot,null);
 $('criticalBtn').click();flush();const n=sample==='water'?1.33:sample==='glass'?1.5:2.41,tc=Math.asin(1/n)*180/Math.PI;
 assert.equal($('vRef').textContent,'90.0');assert.equal($('vTh').textContent,tc.toFixed(1));assert.equal($('vC').textContent,tc.toFixed(1));assert($('lbC').innerHTML.includes('약'));assert.equal(app.S.observations.length,0);assert(!$('recordBtn').disabled);
 $('recordBtn').click();flush();assert.equal(app.S.observations.length,1);assert.equal(app.S.observations[0].sinR,1);assert.equal(points().length,1);assert($('trendBtn').disabled);assert($('observations').innerHTML.includes(`<td>${tc.toFixed(1)}</td><td>90.0</td>`));
 const rounded=Number(tc.toFixed(1));app.setTheta(rounded);flush();assert.equal($('vRef').textContent==='없음',rounded>tc);
 $('beyondBtn').click();flush();assert.equal($('vRef').textContent,'없음');assert($('recordBtn').disabled);assert.equal($('recordBtn').textContent,'굴절각 없음');assert.equal($('recordStatus').attrs['data-state'],'tir');assert($('recordStatus').textContent.includes('점')&&$('recordStatus').textContent.includes('불가'));
 const count=app.S.observations.length;$('recordBtn').click();flush();assert.equal(app.S.observations.length,count);assert.equal(app.recordCurrent(),false);flush();
 app.setTheta(0);flush();$('recordBtn').click();flush();assert.equal(app.S.observations.length,count);assert($('ratioValue').textContent.includes('0/0'));assert.equal($('vRef').textContent,'0.0');assert($('recordBtn').disabled);assert.equal($('recordBtn').textContent,'사인비 없음');assert($('recordStatus').textContent.includes('굴절각도 0°'));
 app.setTheta(.1);flush();assert(!$('recordBtn').disabled);assert.equal($('recordBtn').textContent,'＋ 기록하기');assert.equal($('recordStatus').attrs['data-state'],'ready');assert(!$('recordStatus').textContent.includes('전반사:'));
 button('d','in').click();flush();assert.equal(app.S.observations.length,0);assert($('criticalBtn').disabled&&$('beyondBtn').disabled);assert.equal($('vC').textContent,'없음');
 $('thRange').value='89.9';$('thRange').emit('input');flush();assert.notEqual($('vRef').textContent,'없음');
 assert.equal(Number($('reflectPercent').textContent.replace('%',''))+Number($('transmitPercent').textContent.replace('%','')),100);
}
// Actual graph strokes extend beyond the records, but never enter the TIR domain.
for(const [sample,n] of [['water',1.33],['glass',1.5],['diamond',2.41]])for(const dir of ['in','out']){
 button('s',sample).click();button('d',dir).click();$('clearBtn').click();flush();
 const tc=Math.asin(1/n)*180/Math.PI,angles=dir==='in'?[10,20,30,40,50]:[.1,.25,.4,.55,.7].map(q=>q*tc);
 for(const angle of angles){app.setTheta(angle);flush();$('recordBtn').click();flush();}
 assert.equal(points().length,5);assert(!trend());assert(!shading());assert(!$('graphNote').textContent.includes('기울기 m'));$('trendBtn').click();flush();const t=trend();assert(t);assert.equal(points().length,5);
 const shown=$('graphNote').textContent.match(/기울기 m ≈ ([\d.]+).*n시료 ≈ (1\/m|m) ≈ ([\d.]+)/);assert(shown);assert.equal(shown[2],dir==='out'?'m':'1/m');assert($('graphNote').textContent.includes('모형: m=n₁/n₂'));
 const shownM=Number(shown[1]),shownN=Number(shown[3]);assert(Math.abs(shownM-(dir==='out'?n:1/n))<1e-4);assert.equal(shownN,Number((dir==='out'?shownM:1/shownM).toFixed(2)));assert.equal(shownN,n);
 const xy=t.points.map(p=>({x:(p.x-44)/428,y:1-(p.y-30)/428})),cap=dir==='out'?1/n:1;
 for(const p of xy){assert(p.x>=-1e-12&&p.x<=cap+1e-12);assert(p.y>=-1e-12&&p.y<=1+1e-12);}
 assert(xy[0].x<app.S.plot.stats.minX);assert(xy[1].x>app.S.plot.stats.maxX);assert(Math.abs(xy[0].x)<1e-4);assert(Math.abs(xy[0].y)<1e-4);
 assert(Math.abs(xy[1].x-cap)<1e-4);assert(Math.abs(xy[1].y-(dir==='out'?1:1/n))<1e-4);
 if(dir==='out'){
  const area=shading();assert(area);assert(Math.abs(area.args[0]-(44+428/n))<1e-9);assert.equal(area.args[1],30);assert(Math.abs(area.args[2]-428*(1-1/n))<1e-9);assert.equal(area.args[3],428);
  assert($('graphNote').textContent.includes('빗금'));assert($('plotLegend').textContent.includes('전반사'));
  $('trendBtn').click();flush();assert(!shading());assert.equal(points().length,5);$('trendBtn').click();flush();assert(shading());
 }else{assert(!shading());assert(!$('plotLegend').textContent.includes('전반사'));}
 const plotted=JSON.stringify(app.S.plot.rows),stroke=JSON.stringify(t.points);
 if(dir==='out'){$('criticalBtn').click();flush();assert.equal($('vRef').textContent,'90.0');$('beyondBtn').click();flush();$('recordBtn').click();flush();assert.equal($('vRef').textContent,'없음');}
 else{app.setTheta(89.9);flush();}
 assert.equal(JSON.stringify(app.S.plot.rows),plotted);assert.equal(JSON.stringify(trend().points),stroke);assert.equal(points().length,5);
 if(dir==='out'){
  app.setTheta(.85*tc);flush();assert(!$('recordBtn').disabled);$('recordBtn').click();flush();assert.equal(points().length,6);assert(!trend());assert(!shading());$('trendBtn').click();flush();assert(shading());assert.equal(points().length,6);
  $('clearBtn').click();flush();assert(!shading());assert.equal(points().length,0);
 }
}
button('s','glass').click();button('d','in').click();flush();app.setTheta(.1);flush();$('recordBtn').click();flush();const last=app.S.observations.at(-1);assert.equal($('ratioValue').textContent,'≈ '+last.ratio.toFixed(4));assert.equal(last.ratio,Number((last.sinI/last.sinR).toFixed(4)));
const before=app.S.theta;app.setTheta(NaN);flush();assert.equal(app.S.theta,before);
$('recordBtn').click();flush();assert(app.S.error);app.setTheta(.2);flush();assert(!app.S.error);assert(!$('recordStatus').textContent.includes('이미'));
const ui=html.replace(/<!--[\s\S]*?-->|<style>[\s\S]*?<\/style>|<script\b[^>]*>[\s\S]*?<\/script>/g,'');assert(ui.includes('기록하기'));assert(ui.includes('추세선 그리기'));assert(!ui.includes('그래프 그리기'));assert(ui.includes('빛의 세기 (보조'));assert(!/localStorage|sessionStorage|indexedDB|https?:\/\//i.test(html));
console.log('PASS 매 기록 즉시 점 1~6개·표 값과 점 좌표 일치·각도만 조작하면 점 유지·5개부터 선택 추세선·새 기록 즉시 점 추가/추세선 재선택·초기화·중복/0/TIR 거부');
console.log('PASS 세 시료·양방향 추세선 전체 굴절 구간 연장·임계각 경계에서 종료·전반사 구간 제외·기록하지 않은 점 생성 없음·자유 절편/음수/범위 밖 잘라내기');
console.log('PASS 추세선 뒤 전반사 오른쪽 영역 음영·빗금·경계 위치·숨김/새 기록/조건 전환 초기화·굴절각 없음 기록 비활성·임계각90° 기록 가능·0°와 구분·재진입 복구');
console.log('PASS 추세선 선택 뒤에만 기울기·굴절률 안내·세 시료 양방향 m=n₁/n₂ 및 공기 기준 n시료=1/m 또는 m·표시값 재계산 일치·상충 자료 추정 보류');
console.log('PASS 가짜 부족·중복·NaN·좁은 범위·상충 자료·순서 변경, 0.1° 비 일관성, 입사각·굴절각·임계각/표 1dp 표시·정확 경계 유지');
console.log('ALL PASS — 수동 기록 즉시 점 추가·선택 추세선·사인비·임계각');
