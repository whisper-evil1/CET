#!/usr/bin/env node
/**
 * 生产启动器（平台入口）。
 *
 * 为什么需要它：
 *   平台网关在服务启动后只等 30 秒，端口没响应就直接回
 *   {"code":504,"msg":"service on port 3000 not ready after 30000ms"}。
 *   而 Next.js 必须先 `next build` 才有 `.next` 可跑，这个工程构建要 25～30 秒，
 *   一旦冷启动就把 30 秒窗口吃满，分享出去的链接对访客就是 504。
 *
 * 做法：
 *   1. 进程一起来就 listen 在 $PORT 上，网关立刻认为服务已就绪；
 *   2. 安装依赖、生成 Prisma Client、构建与 Next 启动全部放到后台，
 *      Next 跑在内网端口（$PORT + 1000），外部只能访问到本进程；
 *   3. 就绪前，访客看到的是一张中文启动页（每 3 秒自动刷新），而不是 JSON 报错；
 *   4. 就绪后所有请求原样转发，流式响应（AI 答疑的 SSE）直接 pipe，不缓冲；
 *   5. `.next` 产物在就跳过构建，二次重启直接起，秒开。
 *
 * 为什么连安装也放这里：
 *   发布平台单条命令上限 300 秒（超过就 400 + Command execution timed out）。
 *   冷沙箱装 Next 15 + React 19 + Prisma + Linux 版 SWC 原生包要 4～6 分钟，
 *   写在 install 阶段必然超时；挪到本进程后台后，这个上限就不再是约束。
 *   对应地，发布参数里的 installCmd 只需一条秒回的空命令。
 *
 * 注意：这里不能用 `npm run build && npm start` 那种写法，
 * 因为 `&&` 保证的是「先构建完才绑端口」，正好是 504 的成因。
 */
const http = require("node:http");
const net = require("node:net");
const os = require("node:os");
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

const PORT = Number(process.env.PORT || 3000);
/** Next 跑在内网端口，不直接对外 */
const APP_PORT = PORT + 1000;
const HOST = "127.0.0.1";

/**
 * 构建指纹与产物目录：与 `npm run build` 共用同一份实现。
 * 各写一套算法迟早会漂移，一漂移就变成「每次都重建」或「发旧包」。
 */
const { sourceHash, writeStamp, readStamp, readNonce, distDir, dropCache } = require(
  "./scripts/build-stamp.cjs"
);

const DIST = distDir();
const BUILD_ID_FILE = path.join(DIST, "BUILD_ID");

/**
 * 把产物目录钉死给子进程，不能只在本进程里算。
 *
 * next.config.ts 的 distDir 读 `NEXT_DIST_DIR`，读不到就退回 `.next`。
 * 容器里 `.env` 不随源码上传，这个变量没人设，于是 next build 写 `.next`、
 * 而这里检查 `prod-artifacts`，两边永远对不上——每次冷启动都判「产物缺失」，
 * 现场编译 30～60 秒。实测冷启动慢的主因就是这个，不是编译本身慢。
 * build 与 start 都从这里继承，目录才只有一个。
 */
process.env.NEXT_DIST_DIR = DIST;

/**
 * 是否还需要构建。
 *
 * 判据是「产物在 + 指纹对得上」，两个条件缺一不可：
 *   只判存在 —— 沙箱会保留上一次的产物，新代码上传后照样跑旧包，
 *              表象就是「发布成功但线上还是旧版」（本工程踩过两次）。
 *   只判指纹 —— 产物可能被清掉，指纹文件也随之消失，得靠存在性兜住。
 *
 * 产物随源码一起发布时，指纹由 `npm run build` 写入，容器里读到就一致，
 * 于是冷启动直接 `next start`，访客不必等那 30 秒编译。
 */
function needsBuild(stamp) {
  if (!fs.existsSync(BUILD_ID_FILE)) return true;
  const saved = readStamp();
  return !saved || saved !== stamp;
}

let phase = "boot"; // boot | installing | building | starting | ready | error
let errMsg = "";
/** 后台命令（安装 / 构建）的输出尾巴，供 /__boot 远程取证 */
let errLog = "";
/**
 * 启动过程的时间线，供 /__boot 远程读取。
 *
 * 容器里没有别的日志入口，控制台输出只会写进平台侧，用户看不到。
 * 冷启动慢的时候，没有这条时间线就只能靠猜是「装依赖」「解压产物」
 * 还是「等端口」——三种原因的处置完全不同。
 */
const bootLog = [];
let startedAt = Date.now();
let child = null;

function log(...args) {
  const line = `[boot ${((Date.now() - startedAt) / 1000).toFixed(1)}s] ${args.join(" ")}`;
  console.log(line);
  bootLog.push(line);
  if (bootLog.length > 200) bootLog.shift();
}

/** 等内网端口能连上 */
function waitForApp(timeoutMs = 240000) {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + timeoutMs;
    const tick = () => {
      const sock = net.connect({ port: APP_PORT, host: HOST });
      sock.once("connect", () => {
        sock.destroy();
        resolve();
      });
      sock.once("error", () => {
        sock.destroy();
        if (Date.now() > deadline) reject(new Error("Next 服务启动超时"));
        else setTimeout(tick, 250);
      });
    };
    tick();
  });
}

/**
 * 跑一条命令，透传输出。
 * timeoutMs 缺省不设上限：安装在后台跑，被 300 秒窗口截断过一次，不能再有暗限。
 * capture 为真时把输出尾巴存进 errLog，由 /__boot 暴露出去——
 * 远程容器里没有别的日志入口，构建失败只能靠这条通道自证。
 */
function run(cmd, args, label, opts = {}) {
  return new Promise((resolve, reject) => {
    const capture = Boolean(opts.capture);
    const p = spawn(cmd, args, {
      stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
      env: opts.env || process.env,
    });
    if (capture) {
      const take = (chunk, out) => {
        out.write(chunk);
        errLog = (errLog + chunk.toString()).slice(-6000);
      };
      p.stdout.on("data", (c) => take(c, process.stdout));
      p.stderr.on("data", (c) => take(c, process.stderr));
    }
    let timer = null;
    if (opts.timeoutMs) {
      timer = setTimeout(() => {
        try {
          p.kill("SIGKILL");
        } catch {}
        reject(new Error(`${label} 超过 ${Math.round(opts.timeoutMs / 1000)} 秒未完成`));
      }, opts.timeoutMs);
    }
    p.on("error", (e) => {
      if (timer) clearTimeout(timer);
      reject(e);
    });
    p.on("exit", (code, signal) => {
      if (timer) clearTimeout(timer);
      // code 为 null 说明是被信号干掉的（架构不符 / 动态库缺失常表现为 SIGSEGV），
      // 只报"退出码 null"没法排查，把信号一起带上
      code === 0
        ? resolve()
        : reject(new Error(`${label} 退出码 ${code}${signal ? `（信号 ${signal}）` : ""}`));
    });
  });
}

const NEXT_BIN = path.join("node_modules", "next", "dist", "bin", "next");

/** npm 可执行名：Windows 上必须带 .cmd，否则 spawn 直接 ENOENT */
const NPM = process.platform === "win32" ? "npm.cmd" : "npm";

function has(...seg) {
  return fs.existsSync(path.join(...seg));
}

/**
 * 构建期环境。
 *
 * `.env` 被 .gitignore 排除，部署沙箱并不保证带得上（见 .env 内注释），
 * 而 NEXT_PUBLIC_* 只在构建期内联、DATABASE_URL 决定 Prisma 连哪个文件库。
 * 所以这里对**公开且无密**的两项做兜底；AUTH_SECRET 这类密钥不在此写死，
 * 缺了它线上应立刻暴露问题，而不是被一个默认值悄悄掩盖。
 */
/**
 * 运行时数据库位置：**项目目录之外**。
 *
 * 为什么必须搬出去（这是踩过的坑）：
 *   沙箱每次发布都会把整个项目目录重新上传一遍。只要 SQLite 文件在项目里
 *   （prisma/dev.db），发布包里的那份就会覆盖线上那份 —— 而构建过程会
 *   顺手生成一个空的 dev.db，于是「发一次版，用户数据清零一次」。
 *   2026-12-05 这次发布就是这么把线上 22 个注册用户盖掉的。
 *
 * 现在的规则：
 *   1. 运行时库固定在 $HOME/.cet-data/cet.db，跨发布保留；
 *   2. 仅当它不存在时初始化一次：优先 prisma/bootstrap.db（带示例数据），
 *      否则 prisma/seed.db（只有题库、零用户）；
 *   3. 之后永不覆盖，发布包里带什么库都影响不到线上数据；
 *   4. 要重置，显式设置 CET_DB_URL 或删掉容器里的 cet.db。
 */
function runtimeDbUrl() {
  if (process.env.CET_DB_URL) return process.env.CET_DB_URL;

  const dir = path.join(os.homedir(), ".cet-data");
  const db = path.join(dir, "cet.db");
  const boot = path.join(__dirname, "prisma", "bootstrap.db");
  const seed = path.join(__dirname, "prisma", "seed.db");

  try {
    fs.mkdirSync(dir, { recursive: true });
    if (!fs.existsSync(db)) {
      const src = fs.existsSync(boot) ? boot : seed;
      if (fs.existsSync(src)) {
        fs.copyFileSync(src, db);
        log(`运行时库初始化：${path.basename(src)} → ${db}`);
      }
    }
  } catch (error) {
    // 复制失败不阻塞启动：退化成项目内库，至少服务能跑起来
    log(`运行时库准备失败，回退到 prisma/dev.db：${error.message}`);
    return "file:./dev.db";
  }

  return `file:${db}`;
}

function buildEnv() {
  return {
    ...process.env,
    // 不再沿用 .env 里的 file:./dev.db：那个路径在项目目录内，会被发布覆盖
    DATABASE_URL: runtimeDbUrl(),
    NEXT_PUBLIC_AGENT_MODE: process.env.NEXT_PUBLIC_AGENT_MODE || "1",
  };
}

/**
 * Next 的 SWC 原生包按平台分发。
 * 本地是 @next/swc-win32-x64-msvc，沙箱是 linux，直接搬过去构建必失败，
 * 因此把「依赖是否完整」判定为「当前平台的那份在不在」。
 */
/** 依赖装完后写下的完成标记，内容取自 package-lock 指纹 */
const DEPS_MARK = ".deps-ok";

/**
 * 依赖「装过」所需要的关键包。
 *
 * 为什么要逐个点名，而不是只看 next：安装被中途掐断时，最先落地的正是 next
 * 和 SWC 原生包，typescript / tailwindcss 往往还没解出来。只看 next 会误判成
 * 「装好了」，跳过安装直接构建，然后在容器里崩。这里挑的是「构建与启动都离不开」
 * 的那几个，少一个就重装。
 */
const REQUIRED_DEPS = [
  "next",
  "react",
  "react-dom",
  "@prisma/client",
  "next-auth",
  "tailwindcss",
  "typescript",
  "zod",
  "zustand",
  "swr",
];

/** 包目录是否真的在（不看作标记，看实体） */
function depsPresent() {
  return REQUIRED_DEPS.every((d) =>
    has("node_modules", ...d.split("/"), "package.json")
  );
}

/**
 * 当前平台的 SWC 原生包在不在：本地是 win32 版，搬到 Linux 上构建必失败。
 *
 * 按前缀匹配而不是写死 x64-gnu/x64-musl：容器可能是 arm64，
 * 也可能用 musl（Alpine）。写死架构名会让判定永远为假，
 * 于是每次冷启动都白跑一遍 npm install，日志还写着「缺失」。
 */
function swcPresent() {
  if (process.platform !== "linux") return true;
  try {
    return fs
      .readdirSync(path.join("node_modules", "@next"))
      .some((n) => n.startsWith("swc-linux-"));
  } catch {
    return false;
  }
}

function lockHash() {
  const crypto = require("node:crypto");
  try {
    return crypto
      .createHash("sha1")
      .update(fs.readFileSync("package-lock.json"))
      .digest("hex")
      .slice(0, 16);
  } catch {
    return "no-lock";
  }
}

/**
 * 依赖是否完整可用。
 *
 * 三重判据，缺一不可：
 *   1. next 本体在；
 *   2. Linux 下当前平台的 SWC 原生包在——本地是 win32 版，搬过去构建必失败；
 *   3. 存在与当前 package-lock 一致的「安装完成」标记。
 *
 * 第 3 条是关键：安装被中途掐断时（发布环境 300 秒上限掐过一次），
 * node_modules 里 next 和 SWC 已经落地、typescript / tailwindcss 还没有，
 * 只判前两条会误认为「装好了」，跳过安装直接构建，然后在容器里崩。
 * 标记只在整个 npm install 正常退出后才写，残缺目录自然对不上。
 */
function depsReady() {
  if (!depsPresent()) return false;
  // 注意：这里不判 SWC。线上容器实测 node_modules/@next 下没有任何 swc-* 包，
  // 而 next start 照样跑得很好——SWC 只有 `next build` 才需要。
  // 把「能不能构建」的条件塞进「能不能启动」的判定里，结果就是每次冷启动
  // 都误判成「依赖缺失」并白跑一遍安装。SWC 的检查放在 buildOnce 开头。
  try {
    return fs.readFileSync(DEPS_MARK, "utf8").trim() === lockHash();
  } catch {
    return false;
  }
}

/**
 * Prisma Client 同样是按平台生成的。
 * 本地生成出来的是 query_engine-windows.dll.node，换到 Linux 必须重新 generate，
 * 否则运行时报「找不到当前平台的查询引擎」。
 */
function prismaReady() {
  const dir = path.join("node_modules", ".prisma", "client");
  if (!fs.existsSync(path.join(dir, "index.js"))) return false;

  /**
   * 平台判定别看「文件名里有没有 linux」—— 那是个恒失效的判据。
   *
   * 2026-12 实测：Linux 引擎落盘名是 `libquery_engine-debian-openssl-3.0.x.so.node`，
   * 里面既没有 "linux" 也没有 "linux-musl"，只有 `debian`。旧写法
   * `f.includes("linux")` 在容器里恒为 false，于是**每次冷启动**都判「未生成」，
   * 白跑一遍 `prisma generate`（实测独占 3.4 秒 / 冷启动共 4.2 秒），
   * 访客就得多看三秒「正在铺开真题卷」—— 正是这张截图里的那一屏。
   *
   * 可靠特征只有后缀：Linux 引擎是 Node 原生插件，必定以 `.so.node` 结尾；
   * Windows 是 `.dll.node`，macOS 是 `.dylib.node`。按后缀认，不按发行版名认。
   * 另注：generate 失败留下的 `*.so.node.tmp12345` 不算数，后缀不匹配，正好排除。
   */
  if (process.platform !== "linux") return true;
  try {
    return fs.readdirSync(dir).some((f) => f.endsWith(".so.node"));
  } catch {
    return false;
  }
}

/**
 * 依赖自举。
 *
 * 为什么放在启动器里而不是 install 阶段：
 *   发布环境单条命令的上限是 300 秒，而冷沙箱装 Next 15 + React 19 + Prisma
 *   外加 Linux 版 SWC 原生包，本身就要 4～6 分钟。只要安装写在 install 阶段，
 *   发布就必然以「Command execution timed out after 300000ms」收场。
 *   本进程一起来就 listen，网关立刻判定就绪，这些重活放后台，窗口限制即失效。
 */
async function provision(env) {
  let installed = false;
  if (!depsReady() && depsPresent()) {
    /**
     * 包实体齐全、只是「安装完成」标记不在。
     *
     * 标记文件不进仓库，沙箱复用时会被清掉，于是冷启动必然走到这里。
     * 原来的处理是再跑一次 npm install——实测 0.5 秒就回来（走缓存），
     * 但日志会写成「依赖缺失、约 4～6 分钟」，与实际耗时对不上，
     * 排查冷启动慢的时候会把人引向错误方向。这里直接补标记，不做无意义的重装。
     */
    try {
      fs.writeFileSync(DEPS_MARK, lockHash());
    } catch (e) {
      log("补写安装标记失败:", e.message);
    }
    log("依赖完整，补写安装标记后跳过安装");
  } else if (!depsReady()) {
    phase = "installing";
    log("依赖缺失或不完整，开始 npm install（约 4～6 分钟）");
    // fetch 旋钮不是调优，是防止某个包（ffmpeg-static 要从 GitHub Releases 取
    // 80MB 二进制）挂死在不回包的连接上：给了重试次数和单次超时，
    // 卡住会明确失败并留下错误，而不是无限期地"看起来在装"。
    await run(
      NPM,
      [
        "install",
        "--no-audit",
        "--no-fund",
        "--fetch-retries=2",
        "--fetch-timeout=180000",
      ],
      "npm install",
      {
        env,
        timeoutMs: 1500000,
        capture: true,
      }
    );
    installed = true;
    try {
      fs.writeFileSync(DEPS_MARK, lockHash());
    } catch (e) {
      log("写入安装标记失败:", e.message);
    }
    log("依赖安装完成");
  } else {
    log("依赖已就绪");
  }

  if (!prismaReady()) {
    phase = "installing";
    log("生成 Prisma Client（当前平台）");
    await run(NPM, ["exec", "--", "prisma", "generate"], "prisma generate", {
      env,
      timeoutMs: 300000,
      capture: true,
    });
  }

  /**
   * schema 对齐：每次都跑，不再只在"库文件不存在"时跑。
   *
   * 容器里的 dev.db 是历史遗留（.gitignore 排除了 prisma/*.db，不会随源码上传），
   * 它的表结构可能是几轮之前的版本。新增 Creation 表之后，旧库缺表，
   * 保存作品就会 P2021 报错，而 withApi 只回一句「服务器开小差了」，
   * 完全看不出是「表不存在」。
   *
   * db push 是幂等的：结构一致时几百毫秒返回，不会动数据。
   * 真遇到破坏性变更而失败，也只记日志不阻塞启动——服务先能跑。
   */
  phase = "installing";
  try {
    await run(NPM, ["exec", "--", "prisma", "db", "push", "--skip-generate"], "prisma db push", {
      env,
      timeoutMs: 300000,
      capture: true,
    });
    log("数据库结构已对齐");

    /**
     * 一次性数据救援：若运行库被清空（用户 ≤1 且零作答），用 prisma/bootstrap.db 补回。
     * 只在首次执行，之后写标记，不会在用户主动清空数据时反复覆盖。
     * 背景见 scripts/restore-bootstrap.mjs 顶部注释。
     */
    try {
      // 脚本自己会 console.log，capture 会把结论带进 /__boot 的 logTail
      await run(process.execPath, ["scripts/restore-bootstrap.mjs"], "restore bootstrap", {
        env,
        timeoutMs: 120000,
        capture: true,
      });
    } catch (e) {
      log("初始数据检查跳过:", e.message);
    }

    /**
     * 管理员补建：线上库是容器自己的持久库，本地 admin:create 建的账号传不上来，
     * 白名单里有邮箱、库里却没有这行，登录就被拒。这里按 .env 的
     * ADMIN_BOOTSTRAP_EMAIL / ADMIN_BOOTSTRAP_PASSWORD 补一行，已存在则完全不动。
     * 失败只记日志：后台进不去不影响站点本身能用。
     */
    try {
      await run(process.execPath, ["scripts/ensure-admin.mjs"], "ensure admin", {
        // 必须显式传 env：ensure-admin 自己会读 .env，而 .env 的 DATABASE_URL
        // 指向项目内的 dev.db，不覆盖的话管理员会被建到那个空库里去
        env,
        timeoutMs: 60000,
        capture: true,
      });
    } catch (e) {
      log("管理员账号补建失败（不阻塞启动）:", e.message);
    }

  } catch (e) {
    log("数据库结构同步失败（不阻塞启动）:", e.message);
  }

  /**
   * 增量补题库：把 bootstrap.db 里有、运行库里没有的试卷补进去。
   *
   * 为什么放在 db push 的 try 之外（这一步是刻意的）：
   *   db push、restore-bootstrap、补库原来挤在同一个 try 里，任何一步抛错都会
   *   连带跳过后面所有步骤，日志却只有一行「不阻塞启动」。2026-12 在 Windows
   *   上就撞到过：`spawn EINVAL` 让 db push 失败，补库因此**一行日志都没打**
   *   就被跳过，看起来像「补库跑了但没活可干」。补库只依赖运行库文件本身
   *   （表结构由 bootstrap 带来，与 db push 是否有变更无关），没有理由受它牵连。
   *
   * 与 restore-bootstrap 分工不同，两者不能互相替代：
   *   restore-bootstrap 处理「库被清空」，判据是用户数低于基准，做法是整库替换；
   *   这里处理「库还在、但题库停在旧版本」，做法是**只补试卷、绝不动用户表**。
   *
   * 为什么必须有这一步：runtimeDbUrl() 只在运行库不存在时才从 bootstrap 复制一次，
   * 之后永不覆盖（防「发一次版用户数据清零一次」）。副作用是后续往 bootstrap.db
   * 新增的试卷永远进不到线上 —— 线上曾长期停在只有 2 套示例卷。
   *
   * 幂等：脚本按试卷 id 判断，已存在的整卷跳过，每次启动跑一遍也只补缺的那部分。
   * 失败只记日志：题库补不上不该挡住站点启动。
   */
  try {
    await run(process.execPath, ["scripts/backfill-papers.mjs"], "backfill papers", {
      env,
      timeoutMs: 180000,
      capture: true,
    });
  } catch (e) {
    log("题库补全跳过:", e.message);
  }

  /**
   * 历史登录日回填：LoginDay 表是「首页日程卡 · 连续登录天数」这一版才加的，
   * 线上存量用户在表里没有任何历史行；不回填的话他们第一次打开首页只被记上「今天」，
   * 一律显示「连续 1 天」，真实来过的历史全被抹掉。
   *
   * 这里在每次启动时按真实历史记录（注册日/签到/作答/每日一练/评论/生词/复习/收藏/创作）
   * 把缺的登录日补进 LoginDay：幂等（已有行不删不改，补过的再跑 0 行），用户量级下毫秒级。
   * 放在 db push 的 try 之外、独立 try/catch：表没建成或脚本失败都不阻塞启动；
   * 首页取数时 getLoginStreak 还有一层按用户的按需回填补救。
   */
  try {
    await run(process.execPath, ["scripts/backfill-login-days.mjs"], "backfill login days", {
      env,
      timeoutMs: 120000,
      capture: true,
    });
  } catch (e) {
    log("登录日补记跳过:", e.message);
  }

  return installed;
}

async function startNext(env) {
  phase = "starting";
  child = spawn(process.execPath, [NEXT_BIN, "start", "-p", String(APP_PORT), "-H", HOST], {
    stdio: "inherit",
    env: { ...env, PORT: String(APP_PORT) },
  });
  child.on("exit", (code) => {
    if (phase === "ready") {
      phase = "error";
      errMsg = `Next 进程退出（退出码 ${code}），正在重启`;
      log(errMsg);
      setTimeout(() => {
        phase = "starting";
        bootstrap();
      }, 2000);
    }
  });
  await waitForApp();
}

/**
 * ffmpeg 路径。视频探测、字幕烧录、封装导出全依赖 ffmpeg-static 的二进制；
 * 它由 postinstall 从 GitHub Releases 下载（约 80MB），沙箱网络差时会静默失败，
 * 包目录还在、可执行文件却没有——表现就是「上传视频报错」「导出视频失败」，
 * 而错误文案和文件本身无关，很难联想到是二进制缺失。
 * 注意：文件存在不等于能跑，能不能执行由 probeFfmpeg() 判定。
 */
function ffmpegBinPath() {
  return resolveFfmpegBin();
}

/**
 * 挑一个真正能用的 ffmpeg。
 *
 * 线上实测：ffmpeg-static 的 postinstall 在沙箱里常常下不全，留下一个
 * **0 字节但权限 755** 的文件。它「能执行」——退出码 0、没有任何输出、
 * 也不产出任何文件，于是探测、抽帧、封装全都静默失败，
 * 上层再把空 stderr 归因成「不是有效的视频文件」，把人引向反复换文件。
 * 而容器镜像里往往自带可用的 /usr/local/bin/ffmpeg，根本不用等那 80MB。
 */
let resolvedFfmpegBin = null;

function ffmpegCandidatePaths() {
  const name = process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg";
  return [
    process.env.FFMPEG_BIN,
    "/usr/local/bin/ffmpeg",
    "/usr/bin/ffmpeg",
    "/opt/homebrew/bin/ffmpeg",
    "/snap/bin/ffmpeg",
    path.resolve("node_modules", "ffmpeg-static", name),
  ].filter(Boolean);
}

/** 文件存在 ≠ 能用：小于 1MB 的一律视为残缺（真 ffmpeg 至少几十 MB） */
function isUsableBinary(p) {
  try {
    if (!fs.existsSync(p)) return false;
    const st = fs.statSync(p);
    return st.isFile() && st.size > 1024 * 1024;
  } catch {
    return false;
  }
}

function resolveFfmpegBin() {
  if (resolvedFfmpegBin && isUsableBinary(resolvedFfmpegBin)) return resolvedFfmpegBin;
  for (const candidate of ffmpegCandidatePaths()) {
    if (isUsableBinary(candidate)) {
      resolvedFfmpegBin = candidate;
      return candidate;
    }
  }
  // 一个都不可用：返回 static 路径，让 ensureFfmpeg 走「缺失 → 下载」流程
  const name = process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg";
  return path.resolve("node_modules", "ffmpeg-static", name);
}

/** 文件在 ≠ 能跑：tar/缓存解包常丢执行位，或架构/依赖不匹配 */
let ffmpegInfo = { ok: null, msg: "未检测" };

async function probeFfmpeg() {
  const bin = resolveFfmpegBin();
  if (!fs.existsSync(bin)) {
    ffmpegInfo = { ok: false, msg: "二进制不存在" };
    return false;
  }
  // 必须看 stdout 里有没有版本号：退出码 0 不代表它干了活——
  // 0 字节的「可执行文件」同样返回 0，只会让判断一路错下去。
  const r = await execCapture(bin, ["-hide_banner", "-version"], 20000);
  const said = /ffmpeg version/i.test(r.stdout || "");
  if (r.code === 0 && said) {
    ffmpegInfo = { ok: true, msg: "可执行", bin: bin, version: (r.stdout || "").split(" ").slice(0, 3).join(" ") };
    return true;
  }
  const why = r.spawnError
    ? r.spawnError
    : `退出码 ${r.code}，输出 ${said ? "" : "里没有版本号"}`;
  ffmpegInfo = { ok: false, msg: String(why).slice(0, 160), bin: bin };
  return false;
}

/**
 * 深度自检：`-version` 只证明二进制能启动，证明不了它能解文件。
 *
 * 线上实际踩到的坑是 `-version` 通过、`-i 视频` 立刻失败，错误再到上层被
 * 归因成「不是有效的视频文件」，把用户引向反复换文件。容器里看不到日志，
 * 所以这里跑一条完全自包含的链路（lavfi 造一段视频 → 再读回），
 * 把每一步的退出码、信号和原始 stderr 挂在 /__boot 上，不登服务器就能判因。
 */
let ffmpegDeep = null;

function execCapture(cmd, args, timeoutMs = 30000) {
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let settled = false;
    const finish = (payload) => {
      if (settled) return;
      settled = true;
      resolve(payload);
    };
    let p;
    try {
      // cwd 与 Next 进程一致，避免相对路径解析出两个不同的二进制
      p = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"], cwd: process.cwd() });
    } catch (e) {
      return finish({ code: null, signal: null, stdout: "", stderr: "", spawnError: String((e && e.message) || e) });
    }
    const timer = setTimeout(() => {
      try { p.kill("SIGKILL"); } catch {}
    }, timeoutMs);
    p.stdout.on("data", (d) => { if (stdout.length < 200000) stdout += d.toString(); });
    p.stderr.on("data", (d) => { if (stderr.length < 200000) stderr += d.toString(); });
    p.on("error", (e) => {
      clearTimeout(timer);
      finish({ code: null, signal: null, stdout, stderr, spawnError: String((e && e.message) || e) });
    });
    p.on("close", (code, signal) => {
      clearTimeout(timer);
      finish({
        code: code,
        signal: signal,
        stderrLen: stderr.length,
        stderr: stderr.replace(/\s+/g, " ").trim().slice(-700),
        stdoutLen: stdout.length,
        stdout: stdout.replace(/\s+/g, " ").trim().slice(0, 300),
      });
    });
  });
}

async function deepProbeFfmpeg() {
  const os = require("node:os");
  const bin = ffmpegBinPath();
  const tmpFile = path.join(os.tmpdir(), `cet-selftest-${Date.now()}.mp4`);
  const steps = [];
  try {
    // 先认清这个文件到底是什么：能执行但什么都不做，最常见的原因是
    // 下载到的其实不是二进制（半截文件 / 压缩包 / HTML 错误页），
    // 靠「有没有文件」「退不退出 0」都判断不出来，只能看大小和魔数。
    try {
      const st = fs.statSync(bin);
      steps.push({
        step: "stat",
        size: st.size,
        mode: (st.mode & 0o777).toString(8),
        isFile: st.isFile(),
      });
      const fd = fs.openSync(bin, "r");
      const head = Buffer.alloc(16);
      fs.readSync(fd, head, 0, 16, 0);
      fs.closeSync(fd);
      steps.push({
        step: "magic",
        hex: head.toString("hex"),
        text: head.toString("latin1").replace(/[^\x20-\x7e]/g, "."),
      });
    } catch (e) {
      steps.push({ step: "stat", error: String((e && e.message) || e) });
    }

    steps.push({ step: "version", ...(await execCapture(bin, ["-hide_banner", "-version"])) });

    steps.push({
      step: "gen",
      ...(await execCapture(bin, [
        "-hide_banner", "-loglevel", "error", "-y",
        "-f", "lavfi", "-i", "testsrc=duration=1:size=64x64:rate=5",
        "-pix_fmt", "yuv420p", tmpFile,
      ])),
      exists: fs.existsSync(tmpFile),
    });
    steps.push({ step: "read", ...(await execCapture(bin, ["-hide_banner", "-nostdin", "-i", tmpFile])) });
    // 关键对照：视频探测走的是 node 的 execFile，它和 spawn 在 stderr 归属上
    // 不完全一样（退出码 0 时 stderr 只出现在回调参数里）。用同一 API 复现一次。
    const probe = await execCapture(process.execPath, ["-e", `
      const { execFile } = require("node:child_process");
      const bin = ${JSON.stringify(bin)};
      const file = ${JSON.stringify(tmpFile)};
      execFile(bin, ["-hide_banner", "-nostdin", "-i", file], (e, so, se) => {
        const stderr = se || (e && e.stderr) || "";
        console.log(JSON.stringify({
          exitCode: e ? e.code : 0,
          killed: Boolean(e && e.killed),
          hasError: Boolean(e),
          stderrLen: stderr.length,
          hasDuration: /Duration:/.test(stderr),
          head: stderr.replace(/\\s+/g, " ").trim().slice(0, 160),
        }));
      });
    `], 40000);
    steps.push({ step: "node-execFile", ...probe });

    // 容器若自带 ffmpeg，就没必要被这个坏掉的二进制拖住
    steps.push({
      step: "system",
      usrBin: fs.existsSync("/usr/bin/ffmpeg"),
      usrLocal: fs.existsSync("/usr/local/bin/ffmpeg"),
    });
    steps.push({
      step: "which",
      ...(await execCapture("sh", ["-c", "command -v ffmpeg || echo none; ffmpeg -version 2>&1 | head -2"])),
    });
    // 能解码 ≠ 能编码：精简构建常常去掉 libx264，烧字幕导出会直接失败
    steps.push({
      step: "encoders",
      ...(await execCapture("sh", [
        "-c",
        "ffmpeg -hide_banner -encoders 2>/dev/null | grep -E '^ [VAS]\\.*' | grep -E ' (libx264|libopenh264|mpeg4|aac|libmp3lame|mp2) ' | head -8",
      ])),
    });
  } catch (e) {
    steps.push({ step: "error", error: String((e && e.message) || e) });
  } finally {
    try { fs.unlinkSync(tmpFile); } catch {}
  }
  return { bin: bin, tmpdir: os.tmpdir(), steps: steps };
}

/** 尽力补装/修复 ffmpeg；失败只记日志，不影响站点运行 */
async function ensureFfmpeg(env) {
  // 系统里已有能用的就直接用：容器自带 /usr/local/bin/ffmpeg 是常态，
  // 没必要为那个 80MB 的下载卡住视频功能
  if (await probeFfmpeg()) {
    log("ffmpeg 可用:", ffmpegInfo.bin, "|", ffmpegInfo.version || "");
    return;
  }

  const staticBin = path.resolve(
    "node_modules",
    "ffmpeg-static",
    process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg"
  );

  if (fs.existsSync(staticBin)) {
    const size = (() => {
      try { return fs.statSync(staticBin).size; } catch { return -1; }
    })();
    if (size > 1024 * 1024) {
      // 大小正常却没跑通，最常见是执行位丢了，补上再试
      try { fs.chmodSync(staticBin, 0o755); } catch {}
      resolvedFfmpegBin = null;
      if (await probeFfmpeg()) {
        log("补执行位后 ffmpeg 已可用");
        return;
      }
    } else {
      // 0 字节/半截文件补权限救不回来：它照样返回退出码 0，只是什么都不做
      log(`ffmpeg 二进制残缺（${size} 字节），删除后重装`);
    }
    try { fs.rmSync(staticBin, { force: true }); } catch {}
    resolvedFfmpegBin = null;
  }

  log("尝试下载 ffmpeg 二进制（约 80MB，可能较慢）");
  try {
    await run(
      process.execPath,
      [path.join("node_modules", "ffmpeg-static", "install.js")],
      "ffmpeg 下载",
      { env, timeoutMs: 600000, capture: true }
    );
  } catch (e) {
    log("ffmpeg 下载失败（视频功能不可用）:", e.message);
  }

  resolvedFfmpegBin = null;
  if (await probeFfmpeg()) {
    log("ffmpeg 已就位:", ffmpegInfo.bin);
  } else {
    log("ffmpeg 仍不可用:", ffmpegInfo.msg);
  }
}

/** 构建一次，成功后把指纹写进产物目录，下次启动据此判断是否复用 */
async function buildOnce(env, stamp, reason) {
  phase = "building";
  log(reason);
  /**
   * 只有构建才需要 SWC 原生包。
   *
   * 线上容器实测 `node_modules/@next` 下没有任何 swc-* 目录，而 next start
   * 一直正常——SWC 是编译器，只在构建时被调用。所以「缺 SWC」不该阻止启动，
   * 只该在真要构建时补装。混在一起判的后果是：每次冷启动都误判依赖缺失。
   */
  if (!swcPresent()) {
    log("构建前缺少当前平台的 SWC 原生包，先安装依赖");
    await run(
      NPM,
      ["install", "--no-audit", "--no-fund", "--fetch-retries=2", "--fetch-timeout=180000"],
      "npm install",
      { env, timeoutMs: 1500000, capture: true }
    );
  }
  await run(process.execPath, [NEXT_BIN, "build"], "next build", {
    env,
    timeoutMs: 900000,
    capture: true,
  });
  try {
    writeStamp(stamp);
  } catch (e) {
    log("写入构建指纹失败（不影响运行）:", e.message);
  }
  // 容器里不需要增量缓存，留着只占磁盘
  try {
    dropCache();
  } catch {}
  log("构建完成");
}

/**
 * 随包产物：构建结果打成的单个压缩包。
 *
 * 为什么是压缩包而不是直接带目录：
 *   部署只上传 git 跟踪的普通文件，且会主动跳过"构建产物"形态的目录
 *   （实测 prod-artifacts 491 个文件已入库、未被 gitignore，容器里仍然拿不到）。
 *   换成单个文件之后就不再受目录级排除影响，3MB 一次传完，
 *   容器解压 1～2 秒即可 `next start`，省掉 30～55 秒现场编译。
 */
const BUNDLE = "app-bundle.tar.gz";

/**
 * 从随包产物恢复。返回 true 表示产物可用。
 * 解压失败不抛错——退回现场构建，功能不受影响，只是慢一点。
 */
async function restoreBundle(env, stamp) {
  // 已有产物且就是这份源码编的，直接用
  if (fs.existsSync(BUILD_ID_FILE) && readStamp() === stamp) return true;
  if (!fs.existsSync(BUNDLE)) return false;

  phase = "installing";
  log(`产物缺失或已过期，从 ${BUNDLE} 解压`);
  // 先清干净再解：旧产物里 bundle 没有的残留文件会和新的混在一起，
  // Next 读 manifest 时可能出现两份路由表，表现为随机 404。
  try {
    fs.rmSync(DIST, { recursive: true, force: true });
  } catch {}
  try {
    // --no-same-owner：包是在 Windows 上打的，里头记着 uid/gid 197609 之类，
    // Linux 解压时 chown 必然失败。虽然文件照样解开，但 tar 会以退出码 2 收场，
    // 把「成功」误判成「失败」。加上它就不再去改属主。
    await run("tar", ["-xzf", BUNDLE, "--no-same-owner", "-C", "."], "解压产物", {
      env,
      timeoutMs: 180000,
      capture: true,
    });
  } catch (e) {
    // 退出码非零不等于没解出来（权限类警告很常见），以产物是否落地为准
    log("解压返回非零，按产物落地情况判断:", e.message);
  }
  const ok = fs.existsSync(BUILD_ID_FILE);
  log(ok ? "产物已恢复" : "解压后仍无产物，改为现场构建");
  // 解出来的必须对得上源码，对不上就当没恢复——
  // 宁可多编一次，也不能拿旧产物顶新源码（那会变成「发布成功但线上还是旧版」）
  if (ok && readStamp() !== stamp) {
    log("随包产物与当前源码不一致，忽略");
    return false;
  }
  return ok;
}

async function bootstrap() {
  const env = buildEnv();
  /**
   * 优先用随源码上传的版本戳，而不是现场重算哈希。
   *
   * 现场重算看着更「真」，但它把构建机与运行机的所有环境差异都算了进去：
   * 换行符（仓库 LF / Windows 工作区 CRLF）、上传时被排除的文件、
   * 编码差异……任意一项不同，同一份源码就会算出两个指纹，
   * 于是随包产物永远判「不一致」，每次冷启动都要白编 50 秒。
   * 版本戳由本地构建时写入、随源码一起上传，两边读到的是同一个字符串。
   * 读不到（老环境）才退回现场计算。
   */
  const stamp = readNonce() || sourceHash();
  try {
    const freshDeps = await provision(env);

    if (freshDeps) {
      // 刚重装过依赖，旧产物一定来自别的平台，留着只会让构建读到
      // Windows 的编译缓存，直接删干净重来。
      try {
        fs.rmSync(DIST, { recursive: true, force: true });
      } catch {}
    }

    // 先用随包产物顶上，能解出来就不编译
    await restoreBundle(env, stamp);

    if (needsBuild(stamp)) {
      await buildOnce(
        env,
        stamp,
        freshDeps
          ? `依赖刚重装，丢弃旧产物并重新构建（指纹 ${stamp}）`
          : `源码与产物不一致，重新构建（指纹 ${stamp}）`
      );
    } else {
      log(`产物与源码一致（指纹 ${stamp}），跳过构建直接启动`);
    }

    try {
      await startNext(env);
    } catch (e) {
      // 产物在、指纹也对，却起不来：多半是别的平台编译的产物在本机跑不动，
      // 先删掉再重建，不能让坏的产物一直挡路。
      log("首次启动失败，丢弃产物并重建:", e.message);
      try {
        fs.rmSync(DIST, { recursive: true, force: true });
      } catch {}
      await buildOnce(env, stamp, "重建产物");
      await startNext(env);
    }

    phase = "ready";
    log(`服务就绪，外部端口 ${PORT} → 内部端口 ${APP_PORT}，总耗时 ${((Date.now() - startedAt) / 1000).toFixed(1)}s`);
    // 先对外服务，再补 ffmpeg：它只影响视频功能，不该挡住全站
    void ensureFfmpeg(env)
      .catch((e) => log("ffmpeg 准备异常:", (e && e.message) || e))
      .finally(() => {
        deepProbeFfmpeg()
          .then((r) => {
            ffmpegDeep = r;
            log("ffmpeg 深度自检完成");
          })
          .catch((e) => {
            ffmpegDeep = { error: String((e && e.message) || e) };
          });
      });
  } catch (e) {
    errMsg = e && e.message ? e.message : String(e);
    log("启动失败:", errMsg);

    // 可用性兜底：装依赖或构建失败时，只要还留着一份能跑的旧产物，
    // 就先把它起起来对外服务。跑旧版本远好过让访客直面错误页——
    // 分享链接是已经发出去的，不能因为一次发布失败就变砖。
    if (fs.existsSync(BUILD_ID_FILE)) {
      log("尝试以现有旧产物启动");
      try {
        await startNext(env);
        phase = "ready";
        errMsg = `${errMsg}（已用旧产物启动，功能可能落后于源码）`;
        log("已用旧产物启动");
        return;
      } catch (e2) {
        log("旧产物也无法启动:", e2.message);
        phase = "error";
      }
    }
  }
}

/**
 * 未就绪时给访客看的页面：不依赖任何外部资源。
 *
 * 早先这里用 `<meta http-equiv="refresh" content="3">` 整页刷新，问题有三：
 *   1. 每次刷新整页重绘，白屏闪一下，等待感被放大；
 *   2. 进度条动画从头开始，看着像卡死；
 *   3. 「已等待 N 秒」跟着页面重载归零，越看越慌。
 * 改成页面内轮询 `/__boot`：不刷新、不清零、进度按阶段单调推进，
 * 就绪后自动跳回原地址，全程只有一个页面。
 */
function holdingPage() {
  const secs = Math.floor((Date.now() - startedAt) / 1000);
  const esc = (s) =>
    String(s).replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" }[c]));

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>正在启动 · 左文右题</title>
<style>
  :root { color-scheme: light; }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    min-height: 100vh; display: flex; align-items: center; justify-content: center;
    background: #faf8f3; color: #17181a; padding: 24px;
    font-family: "Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", -apple-system, sans-serif;
  }
  .boot { width: 100%; max-width: 660px; }

  /* 胶囊窗口：像素场景装在一条细框里，像一扇横向的取景窗 */
  .window {
    position: relative; width: 100%; aspect-ratio: 640 / 260;
    border: 3px solid #d9cfbb; border-radius: 40px; overflow: hidden;
    background: #f7f2e7;
    box-shadow: inset 0 0 0 4px #fbf7ee, 0 10px 30px -18px rgba(23, 24, 26, .45);
  }
  .window svg { display: block; width: 100%; height: 100%; }

  /* 未加载部分蒙一层纸雾，已经「点亮」的左侧保持原色 */
  .veil {
    position: absolute; top: 0; right: 0; height: 100%; width: 100%;
    background: rgba(247, 242, 231, .46);
    transition: width 1s cubic-bezier(.22, .61, .36, 1);
  }
  /* 边界那道朱砂细线：读到这里的意思 */
  .edge {
    position: absolute; top: 0; height: 100%; width: 2px; left: 0;
    background: #a6392b; opacity: .8;
    transition: left 1s cubic-bezier(.22, .61, .36, 1), opacity .4s ease;
  }

  /* 右上角像素百分比牌 */
  .pct {
    position: absolute; top: 16px; right: 20px;
    padding: 3px 9px; background: #f7f2e7;
    border: 2px solid #b9ac93; box-shadow: 2px 2px 0 0 rgba(185, 172, 147, .35);
    font-family: Consolas, "Courier New", monospace;
    font-size: 13px; letter-spacing: .1em; color: #4a4640;
    font-variant-numeric: tabular-nums;
  }
  .pct b { font-weight: 700; color: #a6392b; }

  /* 像素动画：都用 steps 缓动，跳帧才像像素画，而不是平滑插值 */
  .steam, .star, .tail, .pencil, .glow { will-change: transform, opacity; }
  .steam { transform-box: fill-box; animation: steam 3.2s steps(6) infinite; }
  .steam.s2 { animation-delay: 1.05s; }
  .steam.s3 { animation-delay: 2.1s; }
  @keyframes steam {
    0% { transform: translateY(0); opacity: .62; }
    70% { opacity: .18; }
    100% { transform: translateY(-12px); opacity: 0; }
  }

  .star { animation: twinkle 2.8s steps(2, jump-none) infinite; }
  .star.t2 { animation-delay: .8s; }
  .star.t3 { animation-delay: 1.6s; }
  @keyframes twinkle { 0%, 100% { opacity: .32; } 50% { opacity: 1; } }

  .tail {
    transform-box: fill-box; transform-origin: 100% 50%;
    animation: wag 1.9s steps(3, jump-none) infinite;
  }
  @keyframes wag { 0%, 100% { transform: rotate(0deg); } 50% { transform: rotate(-14deg); } }

  .pencil { transform-box: fill-box; animation: scribble 2.1s steps(2, jump-none) infinite; }
  @keyframes scribble { 0%, 100% { transform: translate(0, 0); } 50% { transform: translate(-2px, -2px); } }

  .glow { animation: lampGlow 4.4s steps(4, jump-none) infinite; }
  @keyframes lampGlow { 0%, 100% { opacity: .42; } 50% { opacity: .2; } }

  .mark {
    margin-top: 18px; text-align: center;
    font-size: 11.5px; letter-spacing: .32em; color: #a6392b; text-indent: .32em;
  }
  .status { margin-top: 8px; text-align: center; font-size: 12.5px; color: #8a8479; }
  .status .sep { margin: 0 7px; color: #d8d2c7; }
  .status b { color: #43454a; font-weight: 600; font-variant-numeric: tabular-nums; }
  .err { margin-top: 10px; text-align: center; font-size: 11.5px; color: #a6392b; word-break: break-all; }
</style>
</head>
<body>
  <main class="boot">
    <div class="window">
      <svg viewBox="0 0 640 260" shape-rendering="crispEdges" aria-hidden="true">
        <!-- 墙面 -->
        <rect width="640" height="260" fill="#f4eee1"/>
        <rect width="640" height="160" fill="#f7f2e7"/>

        <!-- 背景书架：低饱和，退到后面去 -->
        <rect x="0" y="32" width="640" height="6" fill="#ddcfb6"/>
        <rect x="0" y="88" width="640" height="6" fill="#ddcfb6"/>
        <rect x="0" y="154" width="640" height="6" fill="#d3c4a9"/>
        <rect x="20" y="44" width="12" height="44" fill="#d8b9a8"/>
        <rect x="36" y="52" width="10" height="36" fill="#bcc9d4"/>
        <rect x="50" y="44" width="12" height="44" fill="#c4cdb8"/>
        <rect x="66" y="56" width="10" height="32" fill="#d8c39a"/>
        <rect x="330" y="48" width="12" height="40" fill="#c7b8cd"/>
        <rect x="346" y="44" width="10" height="44" fill="#d8b9a8"/>
        <rect x="360" y="56" width="12" height="32" fill="#bcc9d4"/>
        <rect x="20" y="100" width="12" height="54" fill="#bcc9d4"/>
        <rect x="36" y="108" width="10" height="46" fill="#c4cdb8"/>
        <rect x="50" y="100" width="12" height="54" fill="#d8b9a8"/>
        <rect x="330" y="104" width="12" height="50" fill="#c4cdb8"/>
        <rect x="346" y="112" width="10" height="42" fill="#d8c39a"/>
        <rect x="600" y="100" width="12" height="54" fill="#d8b9a8"/>
        <rect x="616" y="108" width="10" height="46" fill="#bcc9d4"/>

        <!-- 窗：夜与月，几点星在闪 -->
        <rect x="516" y="24" width="104" height="120" fill="#2b3a55"/>
        <rect x="540" y="40" width="16" height="16" fill="#f2e6b8"/>
        <rect x="548" y="36" width="8" height="8" fill="#f2e6b8"/>
        <rect class="star" x="568" y="56" width="6" height="6" fill="#f2e6b8"/>
        <rect class="star t2" x="592" y="40" width="6" height="6" fill="#f2e6b8"/>
        <rect class="star t3" x="524" y="104" width="6" height="6" fill="#f2e6b8"/>
        <rect class="star t2" x="584" y="96" width="6" height="6" fill="#f2e6b8"/>
        <rect x="516" y="24" width="104" height="6" fill="#c9b48f"/>
        <rect x="516" y="138" width="104" height="6" fill="#c9b48f"/>
        <rect x="516" y="24" width="6" height="120" fill="#c9b48f"/>
        <rect x="614" y="24" width="6" height="120" fill="#c9b48f"/>
        <rect x="564" y="24" width="6" height="120" fill="#c9b48f"/>
        <rect x="516" y="80" width="104" height="6" fill="#c9b48f"/>

        <!-- 桌面 -->
        <rect x="0" y="160" width="640" height="30" fill="#dfcead"/>
        <rect x="0" y="160" width="640" height="6" fill="#efe2c8"/>
        <rect x="0" y="190" width="640" height="52" fill="#cbb794"/>
        <rect x="0" y="242" width="640" height="18" fill="#f4eee1"/>

        <!-- 书堆 -->
        <rect x="32" y="144" width="88" height="16" fill="#a6392b"/>
        <rect x="32" y="144" width="8" height="16" fill="#8e3025"/>
        <rect x="40" y="128" width="80" height="16" fill="#4a6fa5"/>
        <rect x="40" y="128" width="8" height="16" fill="#3d5c8a"/>
        <rect x="36" y="112" width="72" height="16" fill="#2f6b51"/>
        <rect x="36" y="112" width="8" height="16" fill="#275a44"/>

        <!-- 猫：趴在书堆边打盹，尾巴一晃一晃 -->
        <rect x="124" y="144" width="48" height="16" fill="#c98a4b"/>
        <rect x="124" y="144" width="48" height="6" fill="#d99a5b"/>
        <rect x="168" y="132" width="20" height="20" fill="#c98a4b"/>
        <rect x="168" y="124" width="8" height="8" fill="#c98a4b"/>
        <rect x="180" y="124" width="8" height="8" fill="#c98a4b"/>
        <rect x="184" y="138" width="4" height="4" fill="#4a4640"/>
        <rect x="170" y="150" width="8" height="4" fill="#e8b179"/>
        <rect class="tail" x="110" y="148" width="14" height="6" fill="#c98a4b"/>

        <!-- 咖啡杯：热气一格一格往上飘 -->
        <rect x="200" y="136" width="24" height="24" fill="#fffdf8"/>
        <rect x="200" y="136" width="24" height="6" fill="#efe7d6"/>
        <rect x="224" y="144" width="6" height="10" fill="#fffdf8"/>
        <rect class="steam" x="204" y="124" width="6" height="6" fill="#cfc6b4"/>
        <rect class="steam s2" x="214" y="118" width="6" height="6" fill="#cfc6b4"/>
        <rect class="steam s3" x="208" y="110" width="6" height="6" fill="#cfc6b4"/>

        <!-- 摊开的试卷：朱砂划过一道 -->
        <rect x="232" y="128" width="184" height="32" fill="#fffdf8"/>
        <rect x="240" y="136" width="136" height="4" fill="#e6dfd0"/>
        <rect x="240" y="148" width="168" height="4" fill="#e6dfd0"/>
        <rect x="240" y="148" width="104" height="4" fill="#a6392b"/>

        <!-- 铅笔：微微起伏，像正被人握着写 -->
        <g class="pencil">
          <rect x="424" y="144" width="40" height="8" fill="#e0b34a"/>
          <rect x="424" y="144" width="40" height="4" fill="#efc766"/>
          <rect x="464" y="144" width="8" height="8" fill="#8a7c66"/>
          <rect x="416" y="144" width="8" height="8" fill="#a6392b"/>
        </g>

        <!-- 台灯：光在桌面上一呼一吸 -->
        <g class="glow">
          <rect x="462" y="112" width="40" height="8" fill="#e6c98b" opacity=".5"/>
          <rect x="454" y="120" width="56" height="8" fill="#e6c98b" opacity=".34"/>
          <rect x="446" y="128" width="72" height="8" fill="#e6c98b" opacity=".18"/>
        </g>
        <rect x="474" y="96" width="48" height="16" fill="#c0503f"/>
        <rect x="474" y="96" width="48" height="4" fill="#d96a56"/>
        <rect x="496" y="112" width="4" height="48" fill="#8a7c66"/>
        <rect x="482" y="160" width="32" height="8" fill="#8a7c66"/>
      </svg>

      <div class="veil" id="veil"></div>
      <div class="edge" id="edge"></div>
      <div class="pct"><b id="pct">0</b>%</div>
    </div>

    <p class="mark">左文右题</p>
    <p class="status"><span id="phase">正在把台灯拧亮</span><span class="sep">·</span><b id="secs">${secs}</b> 秒</p>
    <p class="err" id="err" hidden>${esc(errMsg)}</p>
  </main>
<script>
(function () {
  var q = location.search || "";
  var veil = document.getElementById("veil");
  var edge = document.getElementById("edge");
  var pct = document.getElementById("pct");
  var phaseEl = document.getElementById("phase");
  var secs = document.getElementById("secs");
  var errBox = document.getElementById("err");
  var ORDER = ["installing", "building", "starting"];
  var SHORT = {
    boot: "正在把台灯拧亮",
    installing: "正在铺开真题卷",
    building: "正在给铅笔削尖",
    starting: "马上翻到第一页",
    error: "灯丝晃了一下，再试一次"
  };
  var last = "boot";

  function progress(p, t) {
    if (p === "installing") return Math.min(58, 8 + 50 * (1 - Math.exp(-t / 240)));
    if (p === "building") return Math.min(93, 62 + 31 * (1 - Math.exp(-t / 50)));
    if (p === "starting") return Math.min(99, 94 + 5 * (1 - Math.exp(-t / 12)));
    return 8;
  }

  // 进度 → 雾从左往右退、朱砂线跟着走、右上角数字跳
  function show(p) {
    veil.style.width = Math.max(0, 100 - p).toFixed(2) + "%";
    edge.style.left = p.toFixed(2) + "%";
    pct.textContent = String(Math.round(p));
  }

  function paint(j) {
    var shown = j.phase === "error" ? last : j.phase;
    phaseEl.textContent = SHORT[shown] || SHORT.boot;
    show(progress(shown, j.elapsedSec || 0));
    secs.textContent = Math.round(j.elapsedSec || 0);
    if (j.error) {
      errBox.hidden = false;
      errBox.textContent = j.error;
    }
    if (ORDER.indexOf(shown) >= 0) last = shown;
  }

  function enter() {
    show(100);
    edge.style.opacity = "0";
    phaseEl.textContent = "已就绪，正在进入";
    /**
     * 打一个「刚从引导页过来」的标记。
     * 站内启动页（BootSplash）看到它就跳过本轮播放：否则冷启动时
     * 引导页的像素场景刚淡出，页面又从头播一遍同一段动画，像卡住了。
     */
    try { sessionStorage.setItem("cet:booted", String(Date.now())); } catch (e) {}
    setTimeout(function () { location.replace(location.pathname + q); }, 320);
  }

  function tick() {
    fetch("/__boot" + q, { cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (j.ready) { enter(); return; }
        paint(j);
        setTimeout(tick, 1200);
      })
      .catch(function () { setTimeout(tick, 2500); });
  }

  tick();
})();
</script>
</body>
</html>`;
}

function proxy(req, res) {
  // 转发头：连接目标由 http.request 的 host/port 决定（内网 127.0.0.1:APP_PORT），
  // 但 **应用看到的 Host 必须是访客的真实域名**。
  // 为什么不能改写 host：Auth.js（登录会话）用 x-forwarded-host + x-forwarded-proto
  // 组装回跳地址与 cookie 域。曾经在这里把 host 改成 127.0.0.1:4000，
  // 结果登录 302 的 location 变成 https://localhost:4000/...，
  // 浏览器跟去内网地址必然失败，表象就是「注册成功但永远登不上」。
  // 修正：host 原样透传，并补齐标准代理头；上游地址只写在连接参数里。
  const headers = {
    ...req.headers,
    "x-forwarded-host": req.headers["x-forwarded-host"] || req.headers.host || "",
    "x-forwarded-proto": req.headers["x-forwarded-proto"] || "https",
  };
  const up = http.request(
    { host: HOST, port: APP_PORT, method: req.method, path: req.url, headers },
    (upRes) => {
      res.writeHead(upRes.statusCode || 502, upRes.headers);
      upRes.pipe(res); // 直接 pipe，SSE / 流式响应不缓冲
    }
  );
  up.on("error", (e) => {
    if (!res.headersSent) {
      res.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
    }
    res.end(`上游服务不可用：${e.message}`);
  });
  req.pipe(up);
}

const server = http.createServer((req, res) => {
  // 供部署平台与自检使用的健康检查
  if (req.url === "/__boot") {
    res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
    res.end(
      JSON.stringify({
        phase,
        ready: phase === "ready",
        elapsedSec: Number(((Date.now() - startedAt) / 1000).toFixed(1)),
        error: errMsg || null,
        // 产物来源：distReady=false 说明产物没随包上来，本进程正在现场编译；
        // stamp 是当前源码的指纹，与 dist 里保存的对比即可判断是不是旧包。
        dist: DIST,
        // 启动器自身的版本标记。只用于远程判断「容器里跑的是哪一版启动器」——
        // 发布后改没生效时，靠它一眼分开「没上传」和「上传了但逻辑不对」，
        // 否则只能靠推断。不含业务信息，也不影响任何行为。
        bootRev: "v3-fastboot",
        // 容器里 @next 下的 swc 目录名。用于校准 swcPresent() 的判定——
        // 架构与 libc 组合不止 x64-gnu 一种，写死就会永远判缺失。
        swcDirs: (() => {
          try {
            return fs
              .readdirSync(path.join("node_modules", "@next"))
              .filter((n) => n.includes("swc"));
          } catch {
            return ["<无法读取>"];
          }
        })(),
        // 逐个列出当前缺失的关键包，用于校准 REQUIRED_DEPS 清单本身
        depsMissing: REQUIRED_DEPS.filter(
          (d) => !has("node_modules", ...d.split("/"), "package.json")
        ),
        // 启动时间线：每一步各花了多久，直接可读
        logTail: bootLog.slice(-40),
        distReady: fs.existsSync(BUILD_ID_FILE),
        // 压缩包在不在，决定容器被回收后能不能秒起；不在就只能现场编译
        bundle: fs.existsSync(BUNDLE),
        // 视频探测与字幕烧录都靠它；文件在 ≠ 能跑，这里报的是自检结果
        ffmpeg: ffmpegInfo.ok === true,
        ffmpegMsg: ffmpegInfo.msg,
        // 自包含的深度自检：造一段视频再读回，逐步留下退出码与原始 stderr。
        // 「能跑 -version」和「能读文件」是两件事，只看前者会误判。
        ffmpegDeep: ffmpegDeep,
        // ffmpeg-static 发的是 glibc 版；容器若是 Alpine(musl) 就跑不起来，
        // 这里直接报运行时 libc，省得靠猜
        libc: (() => {
          try {
            const report = process.report && process.report.getReport();
            return report && report.header && report.header.glibcVersionRuntime
              ? `glibc ${report.header.glibcVersionRuntime}`
              : "musl/unknown";
          } catch {
            return "unknown";
          }
        })(),
        stamp: readStamp(),
        detail: errLog ? errLog.slice(-1500) : null,
      })
    );
    return;
  }

  if (phase === "ready") {
    proxy(req, res);
    return;
  }

  /**
   * 接口请求（/api/*）在未就绪时返回 JSON 503，而不是引导页 HTML。
   *
   * 之前引导页是一视同仁返回给所有非 RSC 请求的：前端 apiFetch 收到
   * 200 text/html，会把它当成平台「链接不完整」拦截，触发 ShareCodeSync
   * 把用户整页拽回首页 —— 久置后点一下签到/保存，没等到结果反而被弹回首页。
   * 返回 JSON 后 apiFetch 能按正常错误处理，界面给出「服务正在唤醒，请稍候再试」，
   * 用户留在原页面，重试即可。
   */
  if (req.url === "/api" || (req.url || "").startsWith("/api/")) {
    res.writeHead(503, {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-boot-state": "waking",
      "retry-after": "1",
    });
    res.end(
      JSON.stringify({
        code: 503,
        message: "服务正在唤醒，请稍候再试",
        data: null,
      })
    );
    return;
  }

  /**
   * 站内跳转（RSC）与文档请求，在未就绪时必须分开处理。
   *
   * 背景（2026-12 复现并定位）：容器闲置被平台回收，下次请求要在原地冷启动。
   * 冷启动期间本进程对**所有**请求都返回引导页 HTML，包括站内跳转 ——
   * 而 Next 的 <Link> 点击发的是 RSC 请求（`RSC: 1` / `accept: text/x-component`，
   * 要的是分片载荷）。拿一整页 HTML 去喂它，Next 解析失败后会**退化成 MPA
   * 整页导航**（NavigationResultTag.MPA），浏览器真的去打开新地址：
   * 于是整站被引导页顶掉、地址栏已经变了，用户看到的就是截图里那屏
   * 「正在铺开真题卷 · 8%」，而且点一次跳一次，回不到原页面。
   *
   * 处理分两层：
   *   1. 主路 —— 挂起等待就绪（最多 RSC_WAIT_MS），就绪后照常转发。
   *      悬着不响比报错更好：浏览器不会主动超时，用户只是「点了一下、稍慢」，
   *      页面不跳走、不白屏、不丢当前状态，落点还是他点的那个页面。
   *      冷启动实测 4.2 秒，其中 3.4 秒是白跑的 prisma generate（已修，见
   *      prismaReady），修完后只剩解包约 0.8 秒，8 秒上限足够宽裕。
   *   2. 兜底 —— 真的等超了才回 503。带 x-boot-state: waking 让人能远程
   *      分辨「在唤醒」与「真崩了」，不让前端在错误里盲目重试。
   *
   * 只拦 GET/HEAD：POST 的 server action 带请求体，挂起会让 socket 积压；
   * 且 action 在未就绪时本就该明确失败，不该假装排队。
   */
  const isRsc =
    req.headers["rsc"] === "1" ||
    (req.headers["accept"] || "").includes("text/x-component");

  if (isRsc) {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(503, {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store",
        "x-boot-state": "waking",
        "retry-after": "1",
      });
      res.end("服务正在唤醒，请稍候");
      return;
    }

    // 客户端中途关页就别再等了，否则每个被放弃的跳转都留一个定时器。
    // 盯 res 而不是 req：req 的 close 在请求体读完时也可能触发（Node 16+），
    // 那会把「正常等着的请求」误判成已放弃，永远不转发。
    let gone = false;
    res.on("close", () => {
      if (!res.writableEnded) gone = true;
    });

    const RSC_WAIT_MS = 8000;
    const begun = Date.now();
    const timer = setInterval(() => {
      if (gone) {
        clearInterval(timer);
        return;
      }
      if (phase === "ready") {
        clearInterval(timer);
        proxy(req, res);
        return;
      }
      // error 是终局，再等也不会有结果，立刻给结论
      const elapsed = Date.now() - begun;
      if (phase === "error" || elapsed >= RSC_WAIT_MS) {
        clearInterval(timer);
        if (res.headersSent) return;
        res.writeHead(503, {
          "content-type": "text/plain; charset=utf-8",
          "cache-control": "no-store",
          "x-boot-state": phase === "error" ? "failed" : "waking",
          "retry-after": "1",
        });
        res.end("服务正在唤醒，请稍候");
      }
    }, 60);
    return;
  }

  const html = holdingPage();
  res.writeHead(200, {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store, must-revalidate",
    "content-length": Buffer.byteLength(html),
  });
  res.end(req.method === "HEAD" ? undefined : html);
});

server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;

server.listen(PORT, "0.0.0.0", () => {
  startedAt = Date.now();
  log(`已在 0.0.0.0:${PORT} 监听，构建转后台`);
  bootstrap();
});

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    try {
      if (child) child.kill(sig);
    } catch {}
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000);
  });
}
