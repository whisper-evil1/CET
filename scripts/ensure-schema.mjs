#!/usr/bin/env node
/**
 * 快速校验「运行库表结构是否已与 prisma/schema.prisma 对齐」，用来决定冷启动时
 * 能不能跳过 `prisma db push`。
 *
 * 为什么需要：
 *   db push 每次要起完整的 Prisma CLI + schema 引擎，实测 1.0～1.5 秒，是冷启动
 *   关键路径上最大的一笔开销；而 99% 的冷启动里库里结构本来就是好的。
 *   这里用已经生成好的 Prisma Client 直接查 sqlite_master / PRAGMA table_info，
 *   约 0.2 秒就能确认：
 *     1. 首次（无标记）或 schema.prisma 文本哈希 / 数据库 URL 与上次校验通过时
 *        不一致，一律先跑 db push 确认（任何 schema 改动——包括只加索引/唯一
 *        约束——都会让哈希变）；刚 push 完由启动器带 --mark 调用写回标记；
 *     2. 每个 model 对应的表都在，且每个标量字段对应的列都在（防止库文件被
 *        重建 / 回滚成旧结构而标记还在）。
 *   两条同时成立才 exit 0；否则 exit 10 让启动器去跑 db push。
 *
 * 退出码：0 = 已对齐（并写回标记）；10 = 需要 db push；其它 = 校验本身失败（按需要 push 处理）。
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { PrismaClient } from "@prisma/client";

/** --mark：刚跑完 db push，确认表/列齐全后直接写标记（不要求旧标记存在） */
const MARK_MODE = process.argv.includes("--mark");

const EXIT_ALIGNED = 0;
const EXIT_NEED_PUSH = 10;

const SCHEMA = path.join(process.cwd(), "prisma", "schema.prisma");
const MARK = path.join(process.cwd(), "node_modules", ".cache", "cet-schema-ok.json");
const SCALARS = new Set(["String", "Boolean", "Int", "BigInt", "Float", "Decimal", "DateTime", "Json", "Bytes"]);

function fail(reason) {
  process.stdout.write(reason);
  process.exit(EXIT_NEED_PUSH);
}

let schema;
try {
  schema = fs.readFileSync(SCHEMA, "utf8");
} catch (e) {
  fail(`读不到 schema.prisma：${e.message}`);
}

const url = process.env.DATABASE_URL || "";
const hash = crypto.createHash("sha256").update(schema).update("\n#").update(url).digest("hex").slice(0, 32);

function parseModels(text) {
  const models = [];
  const re = /^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm;
  let m;
  while ((m = re.exec(text))) {
    const name = m[1];
    const body = m[2];
    const mapMatch = body.match(/@@map\(\s*"([^"]+)"\s*\)/);
    const table = mapMatch ? mapMatch[1] : name;
    const cols = [];
    for (const raw of body.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith("//") || line.startsWith("@@")) continue;
      const fm = line.match(/^(\w+)\s+([A-Za-z]\w*)(\[\])?(\?)?/);
      if (!fm) continue;
      const [, field, type, list] = fm;
      if (list || !SCALARS.has(type)) continue; // 关系字段没有实体列
      const colMatch = line.match(/@map\(\s*"([^"]+)"\s*\)/);
      cols.push(colMatch ? colMatch[1] : field);
    }
    models.push({ name, table, cols });
  }
  return models;
}

const models = parseModels(schema);
if (models.length === 0) fail("schema.prisma 未解析出任何 model");

let marked = null;
try {
  marked = JSON.parse(fs.readFileSync(MARK, "utf8"));
} catch {
  marked = null;
}
const markOk = marked && marked.hash === hash && typeof marked.tables === "number";

const prisma = new PrismaClient({ datasources: { db: { url } } });
try {
  const tables = await prisma.$queryRawUnsafe(`SELECT name FROM sqlite_master WHERE type = 'table'`);
  const have = new Set(tables.map((t) => String(t.name).toLowerCase()));
  const missing = [];
  for (const model of models) {
    const table = model.table.toLowerCase();
    if (!have.has(table)) {
      missing.push(`表 ${model.table}`);
      continue;
    }
    // sqlite_master 里的表名大小写可能与 model 不完全一致，用实际名字查列
    const actual = tables.find((t) => String(t.name).toLowerCase() === table)?.name ?? model.table;
    const cols = await prisma.$queryRawUnsafe(`PRAGMA table_info("${String(actual).replace(/"/g, '""')}")`);
    const colSet = new Set(cols.map((c) => String(c.name).toLowerCase()));
    for (const col of model.cols) {
      if (!colSet.has(col.toLowerCase())) missing.push(`${model.table}.${col}`);
    }
  }
  if (missing.length > 0) fail(`缺 ${missing.slice(0, 6).join("、")}${missing.length > 6 ? ` 等 ${missing.length} 项` : ""}`);
  if (!markOk && !MARK_MODE) fail("schema 或数据库已变更，需重新确认结构");

  // 校验通过：只有这时才刷新标记，避免把半对齐的库写成「已对齐」
  try {
    fs.mkdirSync(path.dirname(MARK), { recursive: true });
    fs.writeFileSync(MARK, JSON.stringify({ hash, tables: models.length, at: new Date().toISOString() }));
  } catch {}
  await prisma.$disconnect();
  process.exit(EXIT_ALIGNED);
} catch (e) {
  try {
    await prisma.$disconnect();
  } catch {}
  if (e && /^缺 /.test(String(e.message || ""))) fail(e.message);
  // 连不上库 / 查询失败：不能证明已对齐，交给 db push 去处理
  process.stdout.write(`校验异常：${(e && e.message) || e}`);
  process.exit(EXIT_NEED_PUSH);
}
