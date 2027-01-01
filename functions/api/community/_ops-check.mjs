// 하루 두 번 깃허브 작업(kakao-ops.yml)이 찾아낸 고장에, 여기서만 알 수 있는 넥슨 키 상태를 더해 카카오로 알려요.
import {KakaoError,sendAlerts} from "./_kakao-ops.mjs";
import {unpricedIssues} from "../_ingame.mjs";

const PROBE = "https://open.api.nexon.com/fconline/v1/id?nickname=" + encodeURIComponent("피파고수");
const HOURS = 12;
const MAX_ISSUES = 6;
const MAX_TEXT = 185;      // 머리말까지 카카오 한 통 200자

const today = () => new Date(Date.now()+32400000).toISOString().slice(0,10);

export function dailyNote(body) {
  const note = body?.note;
  return typeof note === "string" && note.length <= 60 && !/[\r\n]/.test(note) ? note.trim() : "";
}

export function readIssues(body) {
  const rows = body?.issues;
  if (!Array.isArray(rows) || rows.length > MAX_ISSUES || !rows.every(row =>
    typeof row?.key === "string" && /^[a-z0-9:._-]{3,80}$/i.test(row.key) &&
    typeof row.text === "string" && row.text.length > 0 && row.text.length <= MAX_TEXT)) {
    throw new KakaoError("점검 결과 형식이 올바르지 않습니다.",400);
  }
  return rows.map(({key,text}) => ({key,text}));
}

const LIMIT = {code:"limit",text:"넥슨이 하루에 허락한 요청 횟수를 다 썼어요.\n전적 진단이 안 되는 방문자가 있어요. 시세와 글은 그대로 보여요.\n하루 단위라 내일은 다시 돼요. 자주 오면 넥슨에 서비스 단계 키를 신청해 주세요."};
const KEY = {code:"key",text:"넥슨이 사이트의 인증키를 거절했어요.\n전적 진단이 지금 안 돼요. 시세와 글은 그대로 보여요.\n넥슨 오픈API 누리집에 로그인해서 키가 살아 있는지 확인해 주세요."};

/** 최근 12시간의 진단 기록(ops_counts)으로 판단해요. 수상할 때만 넥슨에 한 번 물어봐서 평소 요청은 늘지 않아요. */
export async function nexonIssue(db, env) {
  let rows;
  try {
    rows = (await db.prepare("SELECT outcome,SUM(n) AS n FROM ops_counts WHERE channel='api' AND feature='nexon' AND hour>? GROUP BY outcome")
      .bind(Math.floor(Date.now()/3600000)-HOURS).all()).results;
  } catch {
    return null;           // 기록이 아직 없는 새 데이터베이스
  }
  const {ok = 0, limited = 0, error = 0, invalid = 0} = Object.fromEntries(rows.map(row => [row.outcome,row.n]));
  const failed = limited+error+invalid;
  const found = issue => ({key:"nexon-"+issue.code+":"+today(),text:issue.text});
  // 429는 초당 제한일 때도 와요. 많이 쌓였으면 한 번 물어보고, 지금도 막혀 있을 때만 하루 횟수를 다 썼다고 말해요.
  const crowded = limited >= 10 && limited >= .2*(ok+failed), dead = !ok && failed >= 5;
  if (!crowded && !dead) return null;
  try {
    const response = await fetch(PROBE,{headers:{"x-nxopen-api-key":env.NEXON_API_KEY || ""},redirect:"manual",signal:AbortSignal.timeout(8000)});
    if (response.status === 429) return found(LIMIT);
    const error = (await response.json().catch(() => null))?.error;
    if (error?.name === "OPENAPI00005" || /api\s*key/i.test(error?.message || "") || response.status === 401 || response.status === 403) return found(KEY);
  } catch {}
  return null;             // 넥슨 점검이거나 이용자가 닉네임을 잘못 적은 경우
}

export async function runOpsCheck(db, env, body) {
  const issues = readIssues(body);
  const nexon = await nexonIssue(db,env);
  return sendAlerts(db,env,[...issues,...(nexon ? [nexon] : []),...await unpricedIssues(db)]);
}
