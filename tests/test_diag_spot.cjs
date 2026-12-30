/* 전적 진단 맨 위 "바꿀 자리 1곳": 기존 진단과 같은 결론인지, 자신 없는 말을 하지 않는지, 후보 순서가 맞는지 */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const src=read('site/assets/js/app.js');
const cut=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert.ok(i>=0&&j>i,a);return src.slice(i,j)};
const plain=v=>JSON.parse(JSON.stringify(v));

function boot(items=[],over={}){
 const box={hidden:true,innerHTML:'',dataset:{},querySelector:()=>null,querySelectorAll:()=>[]};
 const c={LIVE:false,NEW_TRAITS:new Set(),GRADE_BONUS:JSON.parse(cut('const GRADE_BONUS=',';').split('=')[1]),box,console,
  document:{getElementById:id=>id==='dSpot'?box:null,addEventListener(){}},
  loadReco:async()=>({items,traits:[],teamcolors:['첼시']}),cardData:async()=>({l:{price:Array(13).fill(1000),ovr:108,pay:25}}),squadTC:async()=>null,ix:()=>null,tcOptionsFor:()=>[],
  esc:String,sch:id=>'['+id+']',gch:g=>g+'강',fmtBP:n=>n+'BP',rtLabel:()=>'챔피언스',...over};
 c.window=c;vm.createContext(c);
 vm.runInContext([cut('const RT_GROUP=','let ratingP'),cut('const pdec=','/* 내 스쿼드 팀컬러'),cut('async function recoFor(','/* 예산 수정'),cut('function dRecentRows(','function dCardLabel('),
  cut('function dReinforce(','function dPlayerAction('),cut('function dPriority(','function dReviewStrip(')].join('\n').replace(/^const /gm,'var '),c);
 vm.runInContext(read('site/assets/js/diag-spot.js'),c);
 return c;
}
const P=(spId,pos,eval_,action,o={})=>({spId,pos,name:'선수'+spId,grade:5,eval:eval_,action,roleApps:20,apps:20,avg:6,risk:0,price:1000,...o});
const team=(...ps)=>({n:30,W:15,dm:false,enriched:true,players:ps,recentLineup:ps.map(p=>({spId:p.spId}))});
const worstOf=(c,a)=>c.dPriority(a).find(x=>c.dRecentRows([x],a.recentLineup,true).length);

test('the spot is always the player that the report calls 우선 보강, also on equal scores',()=>{
 const c=boot(),a=team(P(1,'RB',52,'교체 검토',{risk:1,apps:25}),P(2,'LB',52,'교체 검토',{risk:4,apps:12}),P(3,'ST',66,'개선 필요'),P(4,'GK',80,'기용 추천'));
 const worst=worstOf(c,a);assert.equal(worst.spId,2);
 assert.equal(c.dReviewPriority(a)[0].spId,worst.spId);
 c.FGDiagSpot.render({},a,worst);
 assert.equal(c.box.dataset.state,'replace');assert.match(c.box.innerHTML,/선수2/);assert.doesNotMatch(c.box.innerHTML,/선수1</);
});
test('no replacement is announced when nobody qualifies, and 10 games are needed to say so',()=>{
 const c=boot(),ok=team(P(1,'RB',72,'유지'),P(2,'LB',81,'기용 추천'));
 c.FGDiagSpot.render({},ok,undefined);assert.equal(c.box.dataset.state,'ok');assert.match(c.box.innerHTML,/급하게 바꿀 자리는 없어요/);
 const low=team(P(1,'RB',62,'개선 필요'),P(2,'LB',81,'기용 추천'));
 c.FGDiagSpot.render({},low,undefined);assert.equal(c.box.dataset.state,'ok');assert.match(c.box.innerHTML,/가장 낮은 자리.*선수1.*후보 보기/s);
 const few=team(...[1,2,3].map(i=>P(i,'CB',50,'개선 필요',{roleApps:4,apps:4})));
 assert.equal(c.dEnoughGames(few),false);
 c.FGDiagSpot.render({},few,worstOf(c,few));assert.equal(c.box.dataset.state,'early');assert.match(c.box.innerHTML,/아직 판단하기 일러요/);assert.doesNotMatch(c.box.innerHTML,/선수1/);assert.match(c.box.innerHTML,/10경기 넘게/);
 const unknown=team(...[1,2,3].map(i=>P(i,'CB',null,'평가 보류')));
 c.FGDiagSpot.render({},unknown,undefined);assert.equal(c.box.dataset.state,'early');assert.match(c.box.innerHTML,/비교할 기록이 아직 부족해요/);
});
test('waiting, sample data and broken data never leave a wrong card behind',()=>{
 const c=boot(),a=team(P(1,'RB',50,'교체 검토'));
 c.FGDiagSpot.render({},{...a,enriched:false},a.players[0]);assert.equal(c.box.dataset.state,'wait');assert.equal(c.box.hidden,false);
 c.FGDiagSpot.render({sample:true},a,a.players[0]);assert.equal(c.box.hidden,true);assert.equal(c.box.innerHTML,'');
 c.FGDiagSpot.render({},{enriched:true},null);assert.equal(c.box.hidden,true);
 c.FGDiagSpot.render({},a,a.players[0]);assert.match(c.box.innerHTML,/후보를 불러오지 못했어요/);
});
test('the reason quotes the ranker rating only with 100 or more samples',()=>{
 const r=boot().FGDiagSpot.reason,name=()=>'챔피언스',ref=n=>({avg:6.37,n,basis:'≤900'});
 assert.deepEqual(plain(r({avg:5.9,eval:55,apps:20,roleApps:14,rtRef:ref(400)},'풀백',name)),{what:'평점',mine:'5.90',than:'챔피언스 풀백 평균(6.37)',gap:'0.47 낮아요',n:20});
 const items=[{k:'block',label:'블록',mine:0,ref:.02,score:0},{k:'tackle',label:'태클 성공률',mine:.31,ref:.48,score:48},{k:'pass',label:'패스 성공률',mine:.9,ref:.8,score:84}];
 const x={avg:5.9,eval:55,apps:20,roleApps:14,rtRef:ref(52),evalBasis:'최근 상대 포지션 표본',why:{items}};
 assert.deepEqual(plain(r(x,'풀백',name)),{what:'태클 성공률',mine:'31%',than:'만난 상대 풀백 평균 48%',gap:'',n:14});
 assert.equal(r({avg:6.5,eval:55,rtRef:ref(400)},'풀백',name).what,'종합');
});
/* 1100 = 시세 코드(100×10¹) 1,000 BP */
const row=(id,o={})=>[id,'카드'+id,o.ovr||110,Array.from({length:13},()=>1100),180,75,0,[],25,0,[],...(o.quiet||o.side?[o.quiet||0]:[]),...(o.side?[o.side]:[])];
test('candidates: rarely traded last, wrong side and players already in the lineup left out',async()=>{
 const items=[row(11000001,{ovr:120,quiet:8191}),row(12000002),row(13000003,{ovr:125,side:2}),row(14000004,{ovr:125}),row(15000005,{quiet:1<<12}),row(16000006,{side:1})];
 const x=P(9000009,'RB',50,'교체 검토'),c=boot(items);
 c.dCur={a:{players:[x],recentLineup:[{spId:9000009},{spId:99000004}]}};
 const R=await c.recoFor(x,{});
 assert.deepEqual(plain(R.list.map(v=>[v.id,v.grade,!!v.quiet])),[[12000002,13,false],[16000006,13,false],[15000005,12,false],[11000001,13,true]]);
 x.recos=R;
 const a={...team(x),recentLineup:[{spId:x.spId}]};
 c.FGDiagSpot.render({},a,x);
 assert.equal((c.box.innerHTML.match(/data-spot-card/g)||[]).length,3);
 assert.match(c.box.innerHTML,/data-mc="12000002:13"/);
 assert.equal((await c.recoFor({...x,pos:'LB'},{})).list.some(v=>v.id===16000006),false);
});
test('OVR gain counts the enhancement grade, and a card that would be weaker is left out',async()=>{
 const x=P(9000009,'CB',50,'교체 검토',{grade:8}),items=[row(12000002,{ovr:112}),row(13000003,{ovr:109}),row(14000004,{ovr:112})];
 items[0][3]=Array(13).fill(0);items[0][3][4]=1100;   // 5강만 살 수 있는 카드: 1강 기준 +4지만 실제로는 -5
 const c=boot(items);c.dCur={a:{players:[x],recentLineup:[{spId:x.spId}]}};
 x.recos=await c.recoFor(x,{});
 const by=Object.fromEntries(x.recos.list.map(v=>[v.id,v]));
 assert.equal(by[14000004].gain,4+27-15);assert.equal(by[12000002].gain,4+6-15);assert.equal(x.recos.list.at(-1).id,12000002);
 const shown=c.FGDiagSpot.picks(x);assert.ok(shown.length&&shown.every(v=>!(v.gain<0)));
 assert.ok(shown[0].why.includes('OVR +'+shown[0].gain));assert.equal(shown[0].id,x.recos.list[0].id);
 const weak={price:1000,recos:{list:[{id:1,price:900,gain:-2,why:[]}]}};assert.equal(c.FGDiagSpot.picks(weak).length,1);
});
test('an empty list names the team colour that limited the search',()=>{
 const c=boot(),x=P(1,'RB',50,'교체 검토',{recos:{list:[],need:{name:'첼시'}}}),a=team(x);
 c.FGDiagSpot.render({},a,x);assert.match(c.box.innerHTML,/첼시 팀컬러를 유지하면서 더 나은 후보를 찾지 못했어요/);
 x.recos={list:[],need:null};c.FGDiagSpot.render({},a,x);assert.match(c.box.innerHTML,/비슷한 가격대에서 더 나은 후보를 찾지 못했어요/);
});
test('price gap is written against my card and skipped when my price is unknown',()=>{
 const s=boot().FGDiagSpot,recos={list:[{id:1,price:1500,gain:2,why:['강화 포함 OVR +2','몸무게 74kg (가벼움)','시세 -10%','8강 추천']},{id:2,price:900},{id:3,price:1000},{id:4,price:1}]};
 assert.deepEqual(plain(s.picks({price:1000,recos}).map(c=>[s.diffText(c.diff),c.why])),[['+500BP',['OVR +2']],['-100BP',[]],['같은 가격',[]]]);
 assert.equal(s.picks({price:null,recos})[0].diff,null);assert.equal(s.diffText(null),'');
 assert.equal(s.picks({price:1000}).length,0);
});
test('the diagnosis page loads the card before app.js and only there',()=>{
 const html=read('site/templates/index.html'),i=html.indexOf('assets/js/diag-spot.js');
 assert.ok(i>0&&i<html.indexOf('assets/js/app.js'));
 assert.match(html,/\{% if view=='diag'[^%]*%\}<script src="\{\{ root \}\}assets\/js\/diag-spot\.js/);
 assert.match(html,/\{% if view=='diag'[^%]*%\} *<link rel="stylesheet" href="\{\{ root \}\}assets\/css\/diag-spot\.css/);
});
