import type { Metadata } from "next";
import { LegalSection, LegalShell } from "@/components/legal-page";

export const metadata: Metadata = {
  title: "隐私政策 · 阅栈 AI",
  description: "阅栈 AI 四六级学习平台如何收集、使用、存储与保护你的个人信息。",
};

const TOC = [
  { id: "scope", label: "1. 适用范围" },
  { id: "collect", label: "2. 我们收集哪些信息" },
  { id: "use", label: "3. 信息如何使用" },
  { id: "ai", label: "4. AI 功能与数据处理" },
  { id: "share", label: "5. 信息共享与委托处理" },
  { id: "store", label: "6. 存储与安全" },
  { id: "rights", label: "7. 你的权利" },
  { id: "minor", label: "8. 未成年人保护" },
  { id: "update", label: "9. 政策更新与联系" },
];

export default function PrivacyPage() {
  return (
    <LegalShell title="隐私政策" updated="2026 年 12 月 26 日" toc={TOC}>
      <LegalSection id="scope" title="1. 适用范围">
        <p>
          本政策适用于「阅栈 AI」四六级英语学习平台（以下简称「本平台」）提供的网页、
          移动端与小程序服务。使用本平台即表示你已阅读并理解本政策；若你不同意，
          请停止使用并可申请注销账号。
        </p>
      </LegalSection>

      <LegalSection id="collect" title="2. 我们收集哪些信息">
        <p>为实现注册登录与学习功能，我们仅收集以下必要信息：</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <b>账号信息</b>：邮箱或手机号、昵称、加密存储的密码哈希（我们不存储明文密码）。
          </li>
          <li>
            <b>学习数据</b>：作答记录、正确与否、错题本、生词本与复习记录、学习计划、
            打卡与登录日（用于连续天数与学习提醒）。
          </li>
          <li>
            <b>设备与日志</b>：访问时间、页面路由、请求状态码，用于故障排查与安全防护；
            不收集你的精确位置、通讯录、相册（拍照搜题仅在你主动选择图片时处理该图片）。
          </li>
          <li>
            <b>班级数据</b>（如你加入班级）：班级成员关系与学情汇总，仅对你本人、
            所在班级教师与校方管理员可见。
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="use" title="3. 信息如何使用">
        <p>我们使用上述信息用于：</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>提供判题、解析、错题归档、词库复习、学情报表等核心学习功能；</li>
          <li>生成你的个性化学习计划与复习提醒；</li>
          <li>统计班级与平台整体学情（以汇总、去标识化的形式呈现）；</li>
          <li>保障账号安全、防范滥用（如频次限制、异常调用审计）。</li>
        </ul>
        <p>我们<b>不会</b>将你的学习数据用于定向广告，也<b>不会</b>向第三方出售个人信息。</p>
      </LegalSection>

      <LegalSection id="ai" title="4. AI 功能与数据处理">
        <p>
          本平台的 AI 答疑、题目解析、拍照搜题等功能会调用大模型服务（当前为智谱开放平台）。
          为生成回答，我们会将<b>必要的上下文</b>（你的提问、相关题目与解析片段、
          经你授权的学情摘要）发送给模型服务商处理。
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>发送内容不包含你的密码、手机号等账号凭证。</li>
          <li>AI 调用会记录审计日志（模型、耗时、token 用量、结果状态、安全标记），
            用于质量改进与滥用排查；审计日志不含完整对话原文。</li>
          <li>我们对提示注入与输出泄露做防护：外部资料以不可信内容围栏处理，
            系统提示与内部数据不会被模型有意输出。</li>
        </ul>
      </LegalSection>

      <LegalSection id="share" title="5. 信息共享与委托处理">
        <p>除以下情形外，我们不与第三方共享你的个人信息：</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <b>模型服务商</b>：为实现 AI 功能所必需（见第 4 条），受其隐私政策约束；
          </li>
          <li>
            <b>云服务与存储</b>：账号、数据存储在受托的云服务环境中，仅按我们的指令处理；
          </li>
          <li>
            <b>法律法规要求</b>：或为保护用户与公众安全所必需的情形。
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="store" title="6. 存储与安全">
        <p>
          数据默认存储于中国境内的服务器/数据库。密码以加哈希形式存储；
          传输层使用 HTTPS。我们采取访问控制、操作审计、AI 调用审计等措施防止
          未经授权的访问、泄露或篡改。发生安全事件时，我们将按法律要求告知你。
        </p>
      </LegalSection>

      <LegalSection id="rights" title="7. 你的权利">
        <p>你有权：</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>查阅、更正你的账号与学习数据（可在「我的」中自助操作）；</li>
          <li>导出你的作答与错题记录；</li>
          <li>注销账号：注销后我们将删除或匿名化你的个人信息（法律要求保留的除外）；</li>
          <li>撤回授权：关闭摄像头/相册权限不影响其他功能使用。</li>
        </ul>
        <p>行使上述权利可通过「我的 → 联系我们」或本页末尾的联系方式提出。</p>
      </LegalSection>

      <LegalSection id="minor" title="8. 未成年人保护">
        <p>
          本平台主要面向高校学生。若你是未满 14 周岁的未成年人，请在监护人指导下使用；
          我们在知悉后将按法律要求对相关数据做更严格的保护处理。
        </p>
      </LegalSection>

      <LegalSection id="update" title="9. 政策更新与联系">
        <p>
          政策如有重大变更，我们会在站内显著位置公告。继续使用即表示接受更新后的政策。
          对本政策有任何疑问，可通过站内「我的 → 反馈」或发送邮件至
          <b> privacy@readstack.example</b> 与我们联系。
        </p>
      </LegalSection>
    </LegalShell>
  );
}
