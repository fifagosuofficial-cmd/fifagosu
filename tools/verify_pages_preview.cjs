const assert = require("node:assert/strict");
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const live = "https://fifagosu.com";
const preview = process.argv[2];
assert.match(preview, /^https:\/\/[a-z0-9-]+\.fifagosu\.pages\.dev$/);
const standard = ["/", "/market/", "/diag", "/cards", "/sim/", "/sim/enhance/",
  "/sim/pack/", "/sim/cash/", "/meta-lab/", "/squad/", "/events/", "/board/", "/mypage/", "/admin/"];

function url(origin, route) {
  const address = new URL(route, origin);
  address.searchParams.set("fg-test", "1");
  return address.href;
}

async function inspect(page, origin, route, width) {
  const response = await page.goto(url(origin, route), {waitUntil:"domcontentloaded"});
  assert(response, route);
  const result = await page.evaluate(() => ({
    width: innerWidth,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    h1: [...document.querySelectorAll("h1")].some(el => el.getClientRects().length && el.textContent.trim()),
    canonical: document.querySelector("link[rel=canonical]")?.href,
    description: document.querySelector("meta[name=description]")?.content,
    adCount: document.querySelectorAll("ins.adsbygoogle").length,
  }));
  assert.equal(result.width, width, route);
  assert.equal(result.adCount, 0, route);
  return {...result,status:response.status(),robots:response.headers()["x-robots-tag"]};
}

async function main() {
  const browser = await chromium.launch({headless:true});
  const failures = [];
  try {
    for (const width of [390,768,1440]) {
      const context = await browser.newContext({viewport:{width,height:950},serviceWorkers:"block"});
      await context.route(/googlesyndication\.com|doubleclick\.net/, route => route.abort());
      const base = await context.newPage(), candidate = await context.newPage();
      const errors = new Set();
      candidate.on("pageerror", error => errors.add(error.message));
      for (const route of standard) {
        const [before, after] = await Promise.all([inspect(base,live,route,width),inspect(candidate,preview,route,width)]);
        if (after.status!==200 || !after.h1 || !after.description || after.canonical!==before.canonical ||
            after.overflow>before.overflow+1 || !after.robots?.includes("noindex")) {
          failures.push({width,route,before,after});
        }
      }
      const cards = await candidate.goto(url(preview,"/cards"), {waitUntil:"domcontentloaded"});
      assert.equal(cards.status(),200);
      const href = await candidate.locator("#cRes a.ccard").first().getAttribute("href");
      const detail = await inspect(candidate,preview,href,width);
      if (detail.status!==200 || !detail.h1 || !detail.robots?.includes("noindex") || detail.overflow>1) {
        failures.push({width,route:href,detail});
      }
      console.log("VIEWPORT",width,"routes",standard.length+1,"page errors",JSON.stringify([...errors]));
      if (errors.size) failures.push({width,errors:[...errors]});
      await context.close();
    }

    const context = await browser.newContext({javaScriptEnabled:false,serviceWorkers:"block"});
    const page = await context.newPage();
    for (const [route,selector] of [
      ["/","#v-home [data-market-list] tr[data-card]"],
      ["/market/","#v-market [data-market-list] tr[data-card]"],
      ["/cards","#cRes .ccard"],
      ["/sim/","#effOut .eff-row"],
      ["/meta-lab/","#lab-facts"],
      ["/events/","#calendar-grid .calendar-day"],
      ["/board/","#fcPosts[data-initial-board=list]"],
      ["/sim/cash/","#cashOut .cash-row"],
      ["/sim/pack/","#smPShelf .sim-pack"],
    ]) {
      const response = await page.goto(url(preview,route),{waitUntil:"domcontentloaded"});
      const count = await page.locator(selector).count();
      console.log("NO JS",route,response.status(),count);
      if (response.status()!==200 || !count) failures.push({route,noJS:true,status:response.status(),count});
    }
    const board = await page.goto(url(preview,"/board/"),{waitUntil:"domcontentloaded"});
    if (board.status()===200) {
      const firstPost = page.locator("#fcPosts a[data-post]").first();
      if (await firstPost.count()) {
        const href = await firstPost.getAttribute("href");
        const detail = await page.goto(url(preview,href),{waitUntil:"domcontentloaded"});
        const body = await page.locator("#fcPost .fc-post-body").count();
        const canonical = await page.locator("link[rel=canonical]").getAttribute("href");
        console.log("NO JS BOARD DETAIL",detail.status(),body);
        if(detail.status()!==200 || !body || canonical!==new URL(href,live).href) {
          failures.push({route:href,noJS:true,status:detail.status(),body,canonical});
        }
      }
      const missing = await page.goto(url(preview,"/board/?id=0"),{waitUntil:"domcontentloaded"});
      if(missing.status()!==404) failures.push({route:"/board/?id=0",status:missing.status()});
    }
    await context.close();
  } finally {
    await browser.close();
  }
  if (failures.length) {
    console.error(JSON.stringify(failures,null,2));
    process.exitCode=1;
  }
}

main().catch(error => {console.error(error);process.exitCode=1;});
