// 고장 알림 서버 쪽: 한 번만 보내기, 카카오 실패 알리기, 넥슨 키 판단
import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {connectKakao,deliverKakao,openKakao,sendAlerts} from "../functions/api/community/_kakao-ops.mjs";
import {dailyNote,nexonIssue,readIssues,runOpsCheck} from "../functions/api/community/_ops-check.mjs";

const env = {KAKAO_REST_KEY:"key",KAKAO_CLIENT_SECRET:"secret",KAKAO_TOKEN_KEY:"12".repeat(32),NEXON_API_KEY:"nexon"};
const issue = (key, text = "어제 시세를 다 모으지 못했어요.") => ({key,text});

function database() {
  const sql = new DatabaseSync(":memory:");
  const prepare = (query, args = []) => ({
    bind:(...next) => prepare(query,next),
    first:async () => sql.prepare(query).get(...args) ?? null,
    all:async () => ({success:true,results:sql.prepare(query).all(...args)}),
    run:async () => sql.prepare(query).run(...args)
  });
  return {sql,db:{prepare,batch:async list => Promise.all(list.map(x => x.all()))}};
}

function kakao(t, {messageOk = true, nexon} = {}) {
  const seen = {messages:[],refreshes:0,nexon:0};
  t.mock.method(globalThis,"fetch",async (url,{body} = {}) => {
    if (String(url).startsWith("https://open.api.nexon.com/")) { seen.nexon++; return nexon(); }
    if (url === "https://kauth.kakao.com/oauth/token") {
      if (new URLSearchParams(body).get("grant_type") === "refresh_token") seen.refreshes++;
      return Response.json({access_token:"access",refresh_token:"refresh",scope:"talk_message"});
    }
    if (!messageOk) return Response.json({msg:"no"},{status:401});
    seen.messages.push(JSON.parse(body.get("template_object")).text);
    return Response.json({result_code:0});
  });
  return seen;
}

async function connected(db) { await openKakao(db); await connectKakao(db,env,"code"); }
function counts(sql, rows, hoursAgo = 1) {
  sql.exec("CREATE TABLE IF NOT EXISTS ops_counts(hour INTEGER,channel TEXT,feature TEXT,outcome TEXT,n INTEGER,total_ms INTEGER,max_ms INTEGER,last_at INTEGER)");
  for (const [outcome,n] of Object.entries(rows)) sql.prepare("INSERT INTO ops_counts VALUES(?,'api','nexon',?,?,0,0,0)").run(Math.floor(Date.now()/3600000)-hoursAgo,outcome,n);
}

test("nothing is sent on a normal day, even without a Kakao connection", async t => {
  const {db} = database(), seen = kakao(t);
  assert.deepEqual(await runOpsCheck(db,env,{issues:[]}),{status:"clear",issues:[]});
  assert.equal(seen.messages.length+seen.refreshes+seen.nexon,0);
});

test("the same trouble is told once and a new one still gets through", async t => {
  const {db} = database(), seen = kakao(t);
  await connected(db);
  assert.equal((await sendAlerts(db,env,[issue("price:2027-01-21:0")])).status,"sent");
  assert.equal((await sendAlerts(db,env,[issue("price:2027-01-21:0")])).status,"already_sent");
  const both = await sendAlerts(db,env,[issue("price:2027-01-21:0"),issue("page:2027-01-23","사이트가 안 열려요.")]);
  assert.equal(both.sent,1); assert.equal(both.issues.length,2);
  assert.deepEqual(seen.messages,["⚠️ 피파고수 알림\n어제 시세를 다 모으지 못했어요.","⚠️ 피파고수 알림\n사이트가 안 열려요."]);
  assert.equal(seen.refreshes,2);
});

test("a Kakao failure is reported back and tried again next time", async t => {
  const {sql,db} = database();
  kakao(t); await connected(db); t.mock.restoreAll();
  kakao(t,{messageOk:false});
  const failed = await sendAlerts(db,env,[issue("price:1:0")]);
  assert.equal(failed.status,"failed"); assert.equal(failed.issues.length,1);
  assert.equal(sql.prepare("SELECT COUNT(*) n FROM ops_alerts").get().n,0);
  assert.equal(sql.prepare("SELECT lease FROM kakao_ops").get().lease,null);
  t.mock.restoreAll(); const seen = kakao(t);
  assert.equal((await sendAlerts(db,env,[issue("price:1:0")])).status,"sent"); assert.equal(seen.messages.length,1);
});

test("without a connected account the caller hears about it", async t => {
  const {db} = database(); kakao(t);
  const result = await sendAlerts(db,env,[issue("price:1:0")]);
  assert.equal(result.status,"failed"); assert.match(result.message,/연결/);
});

test("Nexon trouble is judged from our own records, with one probe only when suspicious", async t => {
  const bad = () => Response.json({error:{name:"OPENAPI00005",message:"Please input valid API KEY"}},{status:400});
  const typo = () => Response.json({error:{name:"OPENAPI00004",message:"Please input valid parameter"}},{status:400});
  const cases = [
    [{ok:111,invalid:9},bad,null,0],            // 평소
    [{invalid:3},bad,null,0],                   // 기록이 너무 적음
    [{ok:40,limited:20},() => Response.json({}, {status:429}),/^nexon-limit:/,1], // 지금도 막혀 있음 → 한도
    [{ok:40,limited:20},typo,null,1],           // 429가 많았지만 지금은 됨 → 초당 제한이었던 것
    [{ok:400,limited:12},bad,null,0],           // 드문 429
    [{invalid:8},bad,/^nexon-key:/,1],
    [{error:8},() => Response.json({}, {status:403}),/^nexon-key:/,1],
    [{limited:6},() => Response.json({}, {status:429}),/^nexon-limit:/,1],
    [{invalid:8},typo,null,1],                  // 닉네임 오타만 있던 날
    [{error:8},() => Response.json({error:{name:"OPENAPI00011"}},{status:503}),null,1], // 넥슨 점검
    [{error:8},() => { throw Error("down"); },null,1]
  ];
  for (const [rows,nexon,key,probes] of cases) {
    const {sql,db} = database(), seen = kakao(t,{nexon});
    counts(sql,rows); counts(sql,{ok:999},20);  // 12시간보다 오래된 기록은 보지 않아요
    const found = await nexonIssue(db,env);
    if (key) { assert.match(found.key,key); assert.ok(found.text.length <= 185); } else assert.equal(found,null,JSON.stringify(rows));
    assert.equal(seen.nexon,probes,JSON.stringify(rows));
    t.mock.restoreAll();
  }
  assert.equal(await nexonIssue(database().db,env),null);
});

test("malformed reports are refused", () => {
  for (const body of [null,{},{issues:"x"},{issues:[{key:"a b",text:"x"}]},{issues:[issue("ok-key","")]},{issues:[issue("ok-key","가".repeat(186))]},{issues:Array(7).fill(issue("ok-key"))}])
    assert.throws(() => readIssues(body),{status:400});
  assert.equal(dailyNote({note:"사이트 점검: 이상 없음"}),"사이트 점검: 이상 없음");
  for (const body of [null,{},{note:1},{note:"a\nb"},{note:"가".repeat(61)}]) assert.equal(dailyNote(body),"");
});

test("the daily report carries the check result, and a silent account keeps its token fresh", async t => {
  const {sql,db} = database(), seen = kakao(t);
  await connected(db);
  assert.equal((await deliverKakao(db,env)).status,"disabled");
  assert.equal(seen.refreshes,1); assert.equal(seen.messages.length,0);
  sql.exec("CREATE TABLE members(created INTEGER)");
  sql.prepare("UPDATE kakao_ops SET settings=?").run(JSON.stringify({daily:false,members:true,feedback:false,errors:false}));
  assert.equal((await deliverKakao(db,env,false,"사이트 점검: 이상 없음 · 시세 1월 23일")).status,"sent");
  assert.match(seen.messages[0],/신규 회원 0건\n\n사이트 점검: 이상 없음 · 시세 1월 23일$/);
  assert.ok(seen.messages[0].length <= 200);
});
