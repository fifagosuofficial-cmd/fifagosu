const {execFileSync}=require('node:child_process');
const origin = 'https://fifagosu.com';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const norm = s => String(s||'').replace(/^★/,'').replace(/\s+/g,'').toLowerCase();
const requests = new Map();
async function request(path) {
  if (requests.has(path)) return requests.get(path);
  if(requests.size >= 130) return {status:0, code:'budget'};
  await sleep(600);
  let result;
  try {
    const url=origin+path+(path.includes('?')?'&':'?')+'fg-test=1';
    const raw=execFileSync('python3',['-c',`import sys,urllib.request,urllib.error,json
q=urllib.request.Request(sys.argv[1],headers={"User-Agent":"FIFAGOSU-build-validation/1.0","Cache-Control":"no-cache"})
try:
 r=urllib.request.urlopen(q,timeout=15)
except urllib.error.HTTPError as e:
 r=e
with r:
 print(json.dumps({"status":r.status,"type":r.headers.get("content-type"),"ray":r.headers.get("cf-ray"),"body":r.read().decode("utf-8","replace")}))
`,url],{encoding:'utf8',maxBuffer:16*1024*1024,timeout:20000});
    const response=JSON.parse(raw);let body={};
    try{body=JSON.parse(response.body)}catch{}
    result={...body,status:response.status};
    console.log('ENDPOINT',path,response.status,body.code||'',body.message||'',Array.isArray(body.rows)?'rows='+body.rows.length:'',response.status!==200?JSON.stringify({type:response.type,ray:response.ray,body:response.body.slice(0,240)}):'');
  } catch(e) {
    result={status:0, code:e.name}; console.log('ENDPOINT',path,0,e.name);
  }
  requests.set(path,result); return result;
}
async function main(){
  const shop=await request('/api/shop'), list=await request('/api/prob');
  if(shop.status!==200 || list.status!==200 || !shop.items?.length || !list.items?.length) throw Error('Missing public lists');
  const byName=new Map(list.items.map(x=>[norm(x.name),x]));
  async function inspect(it,depth=1,chain=[]){
    if(chain.includes(it.sn))return {ok:false,issue:'cycle '+it.sn};
    const t=await request('/api/prob?sn='+it.sn);
    if(t.status!==200||t.sn!==it.sn||!Array.isArray(t.rows)||!t.rows.length)return {ok:false,issue:'detail '+it.sn+' '+t.status+' '+(t.code||'')};
    const sum=t.rows.reduce((a,r)=>a+r.p,0);
    if(!Number.isFinite(sum)||sum<=0||t.rows.some(r=>!Number.isFinite(r.p)||r.p<0||r.p>100))return {ok:false,issue:'invalid table '+it.sn};
    const nested=[];
    if(depth<4)for(const sn of new Set(t.rows.map(r=>byName.get(norm(r.n))?.sn).filter(sn=>sn&&sn!==it.sn))){
      const x=await inspect({sn},depth+1,[...chain,it.sn]); if(!x.ok)nested.push(x.issue);
    }
    return {ok:!nested.length,issue:nested.join('; '),sum};
  }
  let complete=0, partial=0, missing=0;
  for(const s of shop.items){
    const direct=byName.get(norm(s.name));
    let items=direct?[{name:s.name,it:direct}]:[];
    if(!direct){
      const p=await request('/api/shop?pid='+s.pid);
      if(p.status!==200||!p.parts?.length){console.log('PRODUCT',s.pid,s.name,'PARTS FAILED',p.status);missing++;continue;}
      items=p.parts.map(x=>({...x,it:byName.get(norm(x.name))}));
    }
    const good=[],failed=[],unmatched=[];
    for(const x of items){
      if(!x.it){unmatched.push(x.name);continue;}
      const result=await inspect(x.it);(result.ok?good:failed).push(result.ok?String(x.it.sn):result.issue);
    }
    if(good.length&&!failed.length&&!unmatched.length)complete++;
    else if(good.length)partial++;
    else missing++;
    console.log('PRODUCT',s.pid,s.name,JSON.stringify({good,failed,unmatched}));
  }
  console.log('COVERAGE',JSON.stringify({products:shop.items.length,complete,partial,missing,requests:requests.size}));
}
main().catch(e=>{console.error(e);process.exitCode=1});
