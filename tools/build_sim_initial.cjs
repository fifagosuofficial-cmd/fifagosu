/* Build default enhancement rankings from the same browser code, without a browser or new paid service.
 * Only reads the existing public cache summary endpoint; no warming, mutation or new official-material requests.
 */
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const sim=fs.readFileSync(path.join(root,'site/assets/js/sim.js'),'utf8');
const app=fs.readFileSync(path.join(root,'site/assets/js/app.js'),'utf8');
function section(source,start,end){
 const a=source.indexOf(start),b=source.indexOf(end,a+start.length);
 if(a<0||b<=a)throw Error('Shared calculator source changed: '+start);
 return source.slice(a,b);
}
function constant(name){
 const m=app.match(new RegExp('const '+name+'=(\\[[^;]+\\]);'));
 if(!m)throw Error('Missing shared '+name);
 return JSON.parse(m[1]);
}
function engine(pool,seasons){
 const names=new Map(seasons.map(s=>[Number(s.seasonId),String(s.className||'').split(' (')[0]]));
 const H=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
 const ctx=vm.createContext({SUCC:constant('GRADE_SUCCESS'),GRADE_BONUS:constant('GRADE_BONUS'),MAX:13,
  H,bigImg:id=>'<img src="https://fco.dn.nexoncdn.co.kr/live/externalAssets/common/playersActionHigh/p'+Number(id)+'.png" alt="" loading="lazy">',
  bigBadge:sid=>'<span class="ssn ssn-special">'+H(names.get(sid)||'시즌 '+sid)+'</span>',
  pool});
 vm.runInContext(section(sim,'const tier=g','/* ================= 판매 조건'),ctx);
 vm.runInContext(section(sim,'function calculateEffRows(','function effRows(){'),ctx);
 vm.runInContext(section(sim,'function effWithMaterial(','let effCtx='),ctx);
 vm.runInContext(section(sim,'const effMissingQuote=','function effActive('),ctx);
 vm.runInContext(section(sim,'const currentOvr=','function openMaterialPlan('),ctx);
 vm.runInContext(section(sim,'function effRow(','function effRender(){'),ctx);
 return ctx;
}
function generate(pool,seasons,cache,now,date){
 if(!Array.isArray(pool)||!pool.length||!Array.isArray(cache.items)||!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error('Invalid public snapshot');
 const ctx=engine(pool,seasons);ctx.cache=cache;ctx.now=now;
 const output={date,generated:now};
 for(const mode of ['win','top']){
  ctx.mode=mode;
  const res=vm.runInContext('initialEffRanking(pool,cache,now,mode)',ctx);
  if(!res.top.length)continue;
  const expires=Math.min(...res.top.map(r=>r.plan.checkedAt+86400));
  const html='<div class="eff-col"><h3>'+(mode==='win'?'인생강화 TOP':'회수율 TOP 30')+' <small>'+(mode==='win'?'종합지수 높은 순':'투자금 대비 회수 비율 순')+' · 계산 완료 '+res.top.length+'건'+(res.partial?' · 부분 결과':'')+'</small></h3>'+
    res.top.map((r,i)=>ctx.effRow(r,i,mode==='win'?'win':undefined)).join('')+'</div>';
  output[mode]={html,expires,total:res.total,count:res.top.length,candidates:res.candidates,partial:res.partial};
 }
 return output;
}
async function main(){
 const [dataDir,out]=process.argv.slice(2);if(!dataDir||!out)throw Error('Usage: node tools/build_sim_initial.cjs data /tmp/sim-initial.json');
 const data=JSON.parse(fs.readFileSync(path.join(dataDir,'market/pool.json'),'utf8'));
 const seasons=JSON.parse(fs.readFileSync(path.join(dataDir,'meta/seasonid.json'),'utf8'));
 const response=await fetch('https://fifagosu.com/api/boost?cached=1&summary=1&v=5&policy=3',{signal:AbortSignal.timeout(15000),headers:{'User-Agent':'FIFAGOSU-build-validation/1.0','Accept':'application/json'}});
 if(!response.ok)throw Error('Public cache summary HTTP '+response.status);
 const cache=await response.json(),now=Math.floor(Date.now()/1000);
 const snapshot=generate(data.items,seasons,cache,now,data.date);
 fs.writeFileSync(out,JSON.stringify(snapshot));
 console.log('SIM SNAPSHOT',data.date,'cache conditions',cache.items.length,'win',snapshot.win?.count||0,'return',snapshot.top?.count||0);
}
module.exports={generate};
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1});
