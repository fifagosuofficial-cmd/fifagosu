const assert = require("node:assert/strict");
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const live = "https://fifagosu.com";
const preview = process.argv[2];
assert.match(preview, /^https:\/\/[a-z0-9-]+\.fifagosu\.pages\.dev$/);
const standard = ["/", "/market/", "/diag", "/cards", "/sim/", "/sim/enhance/",
  "/sim/pack/", "/sim/cash/", "/meta-lab/", "/squad/", "/managers/", "/events/", "/board/", "/mypage/", "/admin/"];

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


async function crawlPublicHtml(origin, failures) {
  const agent = "FIFAGOSU-Public-Audit/1.0 bot";
  const request = (url, userAgent = agent) => fetch(url, {
    headers: {"User-Agent": userAgent}, signal: AbortSignal.timeout(20000)
  });
  const resources = await Promise.all(["/sitemap.xml", "/robots.txt", "/ads.txt"].map(path => request(new URL(path, origin))));
  for (const response of resources) assert.equal(response.status, 200, response.url);
  const [xml, robots, ads] = await Promise.all(resources.map(response => response.text()));
  assert(robots.includes("Sitemap: " + live + "/sitemap.xml"));
  assert.match(ads, /^google\.com, pub-\d+, DIRECT, f08c47fec0942fa0/m);
  const sitemap = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => new URL(match[1]));
  assert(sitemap.length > 0 && sitemap.every(url => url.origin === live));
  const paths = new Set(sitemap.map(url => url.pathname));
  const links = new Set();
  const totals = {sitemap: paths.size, linked: 0, notices: 0};
  async function visit(path, inSitemap) {
    try {
      const response = await request(new URL(path, origin));
      const html = await response.text();
      if (response.status !== 200 || !response.headers.get("content-type")?.includes("text/html")) {
        failures.push({origin,path,status:response.status,inSitemap});
        return;
      }
      const notice = /id="(?:notice|fcPreviewHint)"|preview\/data\.js/.test(html);
      if (notice) totals.notices++;
      if (inSitemap) {
        const canonical = html.match(/<link rel="canonical" href="([^"]+)"/i)?.[1];
        const title = /<title>[^<]+<\/title>/i.test(html);
        const h1 = /<h1(?:\s|>)/i.test(html);
        const description = /<meta name="description" content="[^"]+"/i.test(html);
        const noindex = /<meta name="robots" content="[^"]*noindex/i.test(html);
        if (canonical !== live + path || !title || !h1 || !description || noindex) {
          failures.push({origin,path,canonical,title,h1,description,noindex});
        }
        // JS template strings are not anchors. Cloudflare's protected mail fragments
        // are decoded in a browser and are not independently navigable pages.
        const markup = html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, "")
          .replace(/<!--[\s\S]*?-->/g, "");
        for (const match of markup.matchAll(/<a\b[^>]*\bhref="([^"]+)"/gi)) {
          try {
            const url = new URL(match[1], new URL(path, live));
            if (url.pathname === "/cdn-cgi/l/email-protection" && (!url.hash || /^#[a-f0-9]+$/i.test(url.hash))) continue;
            if (url.origin === live && !url.search && !paths.has(url.pathname)) links.add(url.pathname);
          } catch { /* Ignore non-URL links. */ }
        }
      }
    } catch (error) {
      failures.push({origin,path,error: error.message});
    }
  }
  async function run(items, inSitemap) {
    const queue = [...items];
    await Promise.all(Array.from({length: 5}, async () => {
      while (queue.length) await visit(queue.shift(), inSitemap);
    }));
  }
  await run(paths, true);
  totals.linked = links.size;
  await run(links, false);
  const probes = [
    ["browser", "Mozilla/5.0"],
    ["Googlebot UA", "Googlebot/2.1 (+http://www.google.com/bot.html)"],
    ["AdSense UA", "Mediapartners-Google"]
  ];
  for (const [label, userAgent] of probes) {
    for (const path of ["/", "/diag", "/sim/pack/", "/sim/cash/"]) {
      const response = await request(new URL(path, origin), userAgent);
      const html = await response.text();
      console.log("UA", origin, label, path, response.status);
      if (response.status !== 200 || !/<h1(?:\s|>)/i.test(html)) failures.push({origin,path,label,status:response.status});
    }
  }
  if (origin === preview && totals.notices) failures.push({origin,previewNotices:totals.notices});
  console.log("PUBLIC HTML CRAWL", origin, JSON.stringify(totals));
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
        if (after.status!==200 || !after.h1 || !after.description || after.canonical!==(route.startsWith("/sim/") ? live+"/sim/" : before.canonical) ||
            after.overflow>before.overflow+1 || !after.robots?.includes("noindex")) {
          failures.push({width,route,before,after});
        }
      }
      if (width === 390) {
        for (const origin of [live, preview]) {
          const page = origin === live ? base : candidate;
          const response = await page.goto(url(origin, "/contact"), {waitUntil:"load"});
          assert.equal(response.status(), 200);
          await page.locator('a[href^="mailto:"]').first().waitFor({state:"visible"});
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
      ["/guide/grade","#gGrade tbody tr"],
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
  if (process.env.GITHUB_REF_NAME === "fix/search-quality-20261221") {
    await crawlPublicHtml(live, failures);
    await crawlPublicHtml(preview, failures);
  }
  if (process.env.GITHUB_REF_NAME === "fix/adsense-final-review-20261218") {
    const observations = [];
    await crawlPublicHtml(live, observations);
    await crawlPublicHtml(preview, observations);
    console.log("PUBLIC HTML CRAWL OBSERVATIONS", JSON.stringify(observations));
  }
  if (failures.length) {
    console.error(JSON.stringify(failures,null,2));
    process.exitCode=1;
  }
}

main().catch(error => {console.error(error);process.exitCode=1;});
