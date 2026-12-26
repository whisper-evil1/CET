import type { Metadata } from "next";
import { LegalSection, LegalShell } from "@/components/legal-page";

export const metadata: Metadata = {
  title: "用户协议 · 阅栈 AI",
  description: "阅栈 AI 四六级英语学习平台的服务条款与使用规范。",
};

const TOC = [
  { id: "accept", label: "1. 协议的接受" },
  { id: "account", label: "2. 账号与安全" },
  { id: "content", label: "3. 内容与知识产权" },
  { id: "usage", label: "4. 使用规范" },
  { id: "ai", label: "5. AI 功能的特殊约定" },
  { id: "plans", label: "6. 免费版、会员版与校园版" },
  { id: "liability", label: "7. 免责声明与责任限制" },
  { id: "terminate", label: "8. 变更、中止与终止" },
  { id: "law", label: "9. 法律适用与争议解决" },
];

export default function TermsPage() {
  return (
    <LegalShell title="用户协议" updated="2026 年 12 月 26 日" toc={TOC}>
      <LegalSection id="accept" title="1. 协议的接受">
        <p>
          本协议是你与「阅栈 AI」运营方之间关于使用本平台服务的约定。注册、登录或使用
          任一功能即视为你已阅读、理解并同意本协议及《隐私政策》。若你不同意，请停止使用。
        </p>
      </LegalSection>

      <LegalSection id="account" title="2. 账号与安全">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>你应对账号下的活动负责，并妥善保管密码；因你自身原因导致的账号损失由你承担。</li>
          <li>一个邮箱/手机号对应一个账号。不得恶意注册、批量注册或转让账号。</li>
          <li>发现账号被盗用，请立即通过站内反馈联系我们冻结账号。</li>
        </ul>
      </LegalSection>

      <LegalSection id="content" title="3. 内容与知识产权">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            平台内的真题、解析、界面、代码、商标等知识产权归运营方或合法权利人所有；
            未经许可不得复制、爬取、转售或用于训练其他模型。
          </li>
          <li>
            你在平台发布的笔记、评论、创作内容归你所有；你授予我们在提供服务范围内
            存储、展示与处理该内容的许可。
          </li>
          <li>你发布的内容不得侵犯他人合法权益；我们有权对违规内容做删除处理。</li>
        </ul>
      </LegalSection>

      <LegalSection id="usage" title="4. 使用规范">
        <p>你同意不从事以下行为：</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>利用自动化脚本刷题、刷分、刷排行或绕过配额与频次限制；</li>
          <li>攻击、逆向、干扰平台服务，或尝试获取他人数据；</li>
          <li>发布违法、有害、歧视、骚扰性内容；</li>
          <li>将 AI 生成内容冒充官方考试成绩或用于作弊等不正当用途。</li>
        </ul>
        <p>违反规范的，我们有权视情节采取警告、限制功能、冻结或注销账号等措施。</p>
      </LegalSection>

      <LegalSection id="ai" title="5. AI 功能的特殊约定">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            AI 答疑、解析、翻译等输出由模型生成，可能存在错误或偏差，仅供学习参考；
            考试政策、报名时间等时效信息请以官方渠道为准。
          </li>
          <li>不得利用 AI 功能生成违法违规内容或从事学术不端行为。</li>
          <li>
            我们对提示注入、系统提示泄露等做安全防护；试图绕过防护的行为违反本协议。
          </li>
          <li>AI 调用受每日配额与公平使用政策约束（见第 6 条）。</li>
        </ul>
      </LegalSection>

      <LegalSection id="plans" title="6. 免费版、会员版与校园版">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>核心学习功能（真题练习、错题本、词库、学习计划）始终免费。</li>
          <li>
            会员版通过提高 AI 类功能的每日配额提供增值服务；具体配额与价格以
            <a href="/plans" className="text-accent underline underline-offset-2">「版本与定价」</a>
            页公示为准。
          </li>
          <li>校园版由学校或机构统一采购，席位与期限以合同约定为准。</li>
          <li>
            付费服务在未使用且未违反本协议的前提下，依法享有退款权益；具体退款规则
            在购买页公示。
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="liability" title="7. 免责声明与责任限制">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>服务按「现状」提供；我们不保证服务不中断、无错误。</li>
          <li>
            因网络故障、第三方服务中断、不可抗力导致的服务受损，我们在法律允许范围内免责。
          </li>
          <li>
            你因使用 AI 输出、备考决策产生的后果由你自行承担；我们的赔偿责任以你
            近 12 个月就该服务实际支付的费用为上限（法律另有强制规定的除外）。
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="terminate" title="8. 变更、中止与终止">
        <p>
          我们可能更新协议内容，重大变更会在站内公告。你可随时停止使用并注销账号；
          对严重违反本协议的账号，我们有权中止或终止服务且不退还已产生费用。
        </p>
      </LegalSection>

      <LegalSection id="law" title="9. 法律适用与争议解决">
        <p>
          本协议适用中华人民共和国法律（不包括冲突法规则）。因本协议产生的争议，
          双方应先友好协商；协商不成的，提交运营方所在地有管辖权的人民法院诉讼解决。
        </p>
      </LegalSection>
    </LegalShell>
  );
}
