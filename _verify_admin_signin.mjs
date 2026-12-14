/**
 * 管理员/签到四项需求的实测验收。
 *
 * 每一条都对应一句用户原话，不用「看起来对」代替断言：
 *   1. 管理员能进后台（截图里的 admin@cet.local 此前被白名单挡在 /profile）
 *   2. 管理员没有签到入口，且直连接口也签不了
 *   3. 学生签到不自动弹窗，改为顶栏红点；签完红点消失
 *   4. 学生在 /profile 不会被误跳，管理员在 /profile 会被送到 /admin/account
 */
import puppeteer from "puppeteer-core";

const BASE = "http://127.0.0.1:3000";
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
const check = (name, pass, detail) => {
  results.push({ name, pass, detail });
  console.log(`${pass ? "✓" : "✗"} ${name}${detail ? ` —— ${detail}` : ""}`);
};

/**
 * 控制台噪声白名单。
 *
 * 两条是「预期内」的，不能算缺陷：
 *   - 403：管理员那一轮主动打 /api/signin 验拦截，这条 403 正是要的结果；
 *   - 400：登录页的 /.cloud/auth/v1/signin 在本地没有云端配置，属已知漂移。
 * 其余错误仍判失败。
 */
const IGNORED_CONSOLE = [/403 \(Forbidden\)/, /400 \(\)/, /\.cloud\//];

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

/**
 * 每个场景用独立浏览器上下文（= 独立 cookie 罐）。
 *
 * 之前复用 browser.newPage() 时踩了坑：page 之间共享 cookie，
 * 管理员登录后 cookie 就一直在，下一个场景打开 /login 会被「已登录」
 * 逻辑直接跳回 /admin，于是 input[name=email] 不存在、或登录成了管理员。
 * 报出来的错会指向被测页面，实际是测试之间的状态污染。
 */
async function freshPage(viewport = { width: 1366, height: 900 }) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport(viewport);
  return { page, ctx };
}

/**
 * 登录。调用方负责给一个干净的上下文（见 freshPage）——
 * 这里不再自己清 cookie，独立上下文本来就没有会话。
 */
async function login(page, email, password) {
  await page.goto(BASE + "/login", { waitUntil: "networkidle2", timeout: 40000 });
  await sleep(500);
  await page.type('input[name="email"]', email, { delay: 5 });
  await page.type('input[name="password"]', password, { delay: 5 });
  await Promise.all([
    page.waitForNavigation({ waitUntil: "networkidle2", timeout: 30000 }).catch(() => null),
    page.evaluate(() => document.querySelector("form")?.requestSubmit()),
  ]);
  await sleep(1500);
}

// ───────── 管理员 ─────────
{
  const { page, ctx } = await freshPage();
  const errs = [];
  page.on("console", (m) => m.type() === "error" && errs.push(m.text()));

  await login(page, "admin@cet.local", "Admin123456");

  const landed = await page.evaluate(() => location.pathname);
  check("管理员登录后进入后台", landed.startsWith("/admin"), `落点 ${landed}`);

  const hasSignIn = await page.evaluate(() => {
    // 只认「签到按钮」本身，不认页面文案里出现的「签到」二字
    // （管理员账号页有一句说明文字「不需要每日签到」，那是解释，不是入口）
    return !!document.querySelector(".signin-chip");
  });
  check("管理员页面无签到入口", !hasSignIn, hasSignIn ? "仍渲染 .signin-chip" : "");

  // 直连接口也不能签
  const apiRes = await page.evaluate(async () => {
    const r = await fetch("/api/signin", { method: "POST", headers: { accept: "application/json" } });
    return { status: r.status, body: await r.text() };
  });
  const blocked = apiRes.status === 403;
  check("管理员直连签到接口被拒", blocked, `HTTP ${apiRes.status}`);

  // 管理员访问 /profile 应被送到 /admin/account
  await page.goto(BASE + "/profile", { waitUntil: "networkidle2", timeout: 30000 }).catch(() => null);
  await sleep(800);
  const afterProfile = await page.evaluate(() => location.pathname);
  check(
    "管理员访问 /profile 被转去管理员账号页",
    afterProfile === "/admin/account",
    `落点 ${afterProfile}`
  );

  // 该页不该出现学生指标
  const accountText = await page.evaluate(() => document.body.innerText || "");
  const hasZeroKpi = /已作答[\s\S]{0,20}0\s*题/.test(accountText) || /连续学习[\s\S]{0,10}0\s*天/.test(accountText);
  check("管理员账号页无全 0 学生指标", !hasZeroKpi, hasZeroKpi ? "仍出现已作答 0 题等" : "");

  check("管理员页面无控制台错误", errs.filter((e) => !IGNORED_CONSOLE.some((re) => re.test(e))).length === 0, errs.slice(0, 2).join(" | "));
  await ctx.close();
}

// ───────── 学生 ─────────
{
  const { page, ctx } = await freshPage();
  await login(page, "demo@cet.local", "demo1234");

  // 1) 进站后不应自动弹出签到弹窗
  await page.goto(BASE + "/", { waitUntil: "networkidle2", timeout: 30000 }).catch(() => null);
  await sleep(2200); // 原来 900ms 后弹，这里等 2.2s 足够更长
  const dialogShown = await page.evaluate(() => !!document.querySelector(".signin-mask"));
  check("学生进站不再自动弹签到", !dialogShown, dialogShown ? "弹窗仍然出现" : "");

  // 2) 未签到时顶栏应有提醒态
  const remind = await page.evaluate(() => {
    const chip = document.querySelector(".signin-chip");
    if (!chip) return { found: false };
    return {
      found: true,
      isRemind: chip.classList.contains("is-remind"),
      label: chip.getAttribute("aria-label"),
      text: chip.textContent?.trim(),
    };
  });
  check(
    "学生顶栏有签到提醒（红点态）",
    remind.found && remind.isRemind,
    JSON.stringify(remind)
  );

  // 3) 点开弹窗 → 签到 → 提醒消失
  if (remind.found) {
    await page.evaluate(() => document.querySelector(".signin-chip")?.click());
    await sleep(600);
    const beforeSign = await page.evaluate(() => document.body.innerText.includes("今日签到"));
    if (beforeSign) {
      // 点签到按钮
      const clicked = await page.evaluate(() => {
        const btns = [...document.querySelectorAll(".signin-primary")];
        if (!btns.length) return false;
        btns[0].click();
        return true;
      });
      await sleep(1800);
      const after = await page.evaluate(() => {
        const chip = document.querySelector(".signin-chip");
        return {
          isRemind: chip?.classList.contains("is-remind"),
          label: chip?.getAttribute("aria-label"),
          celebrate: !!document.querySelector(".signin-celebrate"),
        };
      });
      check(
        "签到成功后红点消失",
        clicked && after.isRemind === false,
        JSON.stringify(after)
      );
      await page.evaluate(() => {
        const c = document.querySelector(".signin-close");
        if (c) c.click();
      });
      await sleep(400);
    } else {
      check("签到弹窗可打开", false, "点开后未出现「今日签到」文案（可能今天已签）");
    }
  }

  // 4) 学生留在 /profile，不被误跳
  await page.goto(BASE + "/profile", { waitUntil: "networkidle2", timeout: 30000 }).catch(() => null);
  await sleep(900);
  const studentProfile = await page.evaluate(() => location.pathname);
  check("学生访问 /profile 正常停留", studentProfile === "/profile", `落点 ${studentProfile}`);
  await ctx.close();
}

// ───────── 管理后台学生列表 ─────────
{
  const { page, ctx } = await freshPage({ width: 1440, height: 1000 });
  await login(page, "admin@cet.local", "Admin123456");
  await page.goto(BASE + "/admin", { waitUntil: "networkidle2", timeout: 30000 }).catch(() => null);
  await sleep(1200);

  const info = await page.evaluate(() => {
    const text = document.body.innerText || "";
    return {
      hasPwdCol: /已设密码|未设密码/.test(text),
      hasResetBtn: text.includes("重置密码"),
      hasDetailLink: [...document.querySelectorAll('a[href^="/admin/users/"]')].length,
      hasTodaySignIn: text.includes("今日签到"),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  check("列表显示密码状态", info.hasPwdCol);
  check("列表可重置密码", info.hasResetBtn);
  check("列表恢复学生详情入口", info.hasDetailLink > 0, `${info.hasDetailLink} 个`);
  check("看板新增今日签到指标", info.hasTodaySignIn);
  check("管理页 1440 无横向溢出", info.overflow === 0, `${info.overflow}px`);

  // 进一个学生详情页
  const href = await page.evaluate(() => {
    const a = document.querySelector('a[href^="/admin/users/"]');
    return a ? a.getAttribute("href") : null;
  });
  if (href) {
    await page.goto(BASE + href, { waitUntil: "networkidle2", timeout: 30000 }).catch(() => null);
    await sleep(900);
    const ok = await page.evaluate(() => ({
      path: location.pathname,
      hasAnswer: /作答|正确率/.test(document.body.innerText || ""),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }));
    check("学生详情页可打开且有学习数据", ok.hasAnswer, ok.path);
    check("学生详情页无横向溢出", ok.overflow === 0, `${ok.overflow}px`);
  }
  await ctx.close();
}

await browser.close();

const failed = results.filter((r) => !r.pass);
console.log(`\n通过 ${results.length - failed.length} / ${results.length}`);
if (failed.length) {
  console.log("未通过：");
  for (const f of failed) console.log(`  - ${f.name} ${f.detail ?? ""}`);
}
process.exit(failed.length ? 1 : 0);