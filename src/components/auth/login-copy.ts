/**
 * 登录页中英文文案（简体中文 / English (UK)）。
 *
 * 只服务登录页及其子视图（登录 / 注册 / 验证码 / 找回密码 / 演示账号 / 左栏文案），
 * 与站点其它页面的中文无关。服务端返回的固定中文报错在 localizeServerMessage()
 * 里按已知句式做一次映射，未知错误在英文模式下给通用英文提示并保留原文兜底。
 */

export type LoginLang = "zh" | "en";

const zh = {
  page: {
    brand: "左文右题",
    brandSub: "CET Reading Practice",
    desc: "阅读让我们理解语言，也让我们理解世界。从一篇篇真题出发，在词句中积累，在思考中沉淀，让每一次练习都有迹可循。",
    tags: ["两栏独立滚动", "生词自动复习", "词书自建", "私密笔记"],
  },
  lang: {
    label: "切换语言",
    zh: "简体中文",
    en: "English (UK)",
  },
  tabs: { login: "登录", otp: "验证码" },
  switch: {
    noAccount: "还没有账号？",
    toRegister: "立即注册",
    haveAccount: "已有账号？",
    toLogin: "去登录",
    tabAria: "登录方式",
  },
  headline: {
    login: "继续你的刷题进度",
    register: "创建一个账号",
    otp: "用验证码登录",
  },
  subline: {
    login: "登录后会同步作答、生词与笔记",
    register: "邮箱验证码 + 密码，30 秒搞定",
    otp: "手机或邮箱收码即可，新用户自动创建账号",
  },
  field: {
    nickname: "昵称",
    email: "邮箱",
    emailOrPhone: "邮箱 / 手机号",
    password: "密码",
    code: "验证码",
    phone: "手机号",
    resetEmail: "注册邮箱",
  },
  ph: {
    nickname: "小明",
    email: "you@example.com",
    emailOrPhone: "you@example.com 或 11 位手机号",
    password: "至少 6 位",
    code: "6 位验证码",
    phone: "11 位手机号",
    resetEmail: "注册时用的邮箱",
    code6: "6 位数字",
    newPassword: "输入新密码",
    confirmPassword: "和上面保持一致",
    smsCode: "短信验证码",
  },
  action: {
    login: "登录",
    register: "注册并登录",
    otpLogin: "验证码登录",
    working: "处理中…",
    sendCode: "发送验证码",
    sending: "发送中…",
    getCode: "获取验证码",
    resendIn: (s: number) => `${s}s 后重发`,
    resendInWords: (s: number) => `${s} 秒后重发`,
    countdown: (s: number) => `${s}s`,
    save: "保存中…",
  },
  meta: {
    rememberMe: "记住我",
    forgot: "忘记密码？",
    showPwd: "显示密码",
    hidePwd: "隐藏密码",
  },
  otp: {
    channelPhone: "手机号",
    channelEmail: "邮箱",
    sentExisting: "验证码已发送，输入后直接登录。",
    sentNew: "验证码已发送，验证通过后将自动创建账号。",
  },
  reg: {
    devCodeTitle: "当前环境没接邮件服务，验证码直接显示：",
    devCodeFill: "点此填入",
    sentTo: (email: string, min: number) => `验证码已发到 ${email}，${min} 分钟内有效。`,
    needEmailFirst: "先填邮箱，再点「发送验证码」",
    needCode: "先点「发送验证码」，把邮箱收到的 6 位验证码填进来",
    codeDigits: (n: number) => `验证码是 6 位数字，还差 ${n} 位`,
    pwdShort: "密码至少 6 位",
  },
  errors: {
    generic: "操作失败，请稍后重试",
    loginFail:
      "邮箱或密码不对。改过密码就用新密码；忘了密码点下面的「忘记密码？」，用注册邮箱收个验证码就能重设。",
    registerAutoLoginFail: "注册成功但自动登录失败，请手动登录一次",
    resetAutoLoginFail: "新密码没通过登录校验（可能是网络或会话签发那一步出了问题），密码本身已经改好了",
    codeSendFail: "验证码发送失败，请稍后重试",
    invalidEmail: "请输入正确的邮箱地址",
    invalidPhone: "请输入正确的 11 位手机号",
    needCode: "请输入收到的验证码",
    needChallenge: "请先获取验证码",
    cloudUnavailable: "当前环境未启用云服务，验证码登录暂不可用，请使用邮箱密码登录。",
    cloudSessionFail: "云会话获取失败，请重新获取验证码",
    otpVerifyFail: "验证码不正确或已过期",
    otpSignInFail: "云端身份已确认，但本站会话签发失败（本地账号写入或会话签发异常）。",
    probeFail: (detail: string) => `验证通过，但云端身份校验未通过（诊断：${detail}）。`,
  },
  demo: {
    title: "Demo",
    autoFill: "点账号链接，自动填入并登录",
    student: "学生视角",
    admin: "管理员视角",
    studentHint: "已有一份作答、生词和签到记录",
    adminHint: "登录后直接进入用户数据看板",
    entering: "登录中…",
    note: "演示账号是公用的，请勿存放私人内容；自己的数据请用上面的表单注册。",
    aria: "演示账号",
    failStudent: (detail: string) =>
      `演示账号这次没进去（${detail}）。用上面的表单注册一个新账号，功能完全一样。`,
    failAdmin: (detail: string) =>
      `管理员账号这次没进去（${detail}）。若线上刚改过口令，按 .env 里的 ADMIN_BOOTSTRAP_PASSWORD 为准，或先用学生视角体验。`,
  },
  reset: {
    back: "← 返回登录",
    title: "重置密码",
    doneTitle: "密码已改好",
    subPhone: "忘了旧密码也没关系：收一条短信验证码，直接换新的。没绑手机号就用邮箱。",
    subEmail: "忘了旧密码也没关系：收一条验证码，直接换新的。手机号和邮箱两条路都能用。",
    subDone: "用新密码进门，作答、生词和笔记都还在原来那个账号里。",
    newPwd: "新密码",
    confirm: "再输一次",
    pwdHint: "密码至少 8 位，要同时有字母和数字。重置只改密码，昵称、作答记录和生词本都不动。",
    resetting: "正在重置…",
    resetBtn: "重置密码并登录",
    signingIn: "正在登录…",
    enterNew: "用新密码进入 →",
    sentTo: (email: string, min: number) => `验证码已发到 ${email}，${min} 分钟内有效。`,
    devTitle: "当前环境没接邮件服务，验证码直接显示：",
    devFill: "点此填入",
    noteAfter:
      "重置后，别的设备上已经登录的浏览器要等 30 天会话自然过期才会退出。如果账号像是被别人用过，改完密码顺手在「我的」看一眼昵称和邮箱。",
    autoLoginFail: (detail: string) =>
      `密码已经改好了，但自动登录没成功（${detail}）。返回登录页用新密码登录即可。`,
    retryLoginFail: (detail: string) =>
      `密码已经改好了，只是这次登录没成功（${detail}）。也可以返回登录页手动登录。`,
    sendFail: "验证码发送失败，请稍后重试",
    resetFail: "重置失败，请稍后重试",
    needCode: "先填邮箱收到的 6 位验证码",
    pwdMismatch: "两次输入的新密码不一样，检查一下",
    channel: { phone: "手机号", email: "邮箱" },
    channelAria: "找回方式",
  },
  phone: {
    title: "重置密码",
    done: "密码已改好",
    donePageSub: "回到登录页，用这个手机号 + 新密码就能进；也可以直接收验证码登录。",
    doneInlineSub: "这个浏览器还登着，不用重新登录；别的设备下次登录要用新密码。",
    back: "返回登录",
    backPlain: "返回登录",
    ok: "知道了",
    labelPhone: "绑定手机号",
    labelSmsCode: "短信验证码",
    newPwd: "新密码",
    confirm: "再输一次",
    phPhone: "11 位手机号",
    phSmsCode: "收到的那几位数字",
    phSmsCodeShort: "短信验证码",
    phNewPwd: "输入新密码",
    phConfirm: "和上面保持一致",
    hintPage: "密码至少 8 位，要同时有字母和数字。重置只改密码，昵称、作答记录和生词本都不动。",
    hintInline: "密码至少 8 位，要同时有字母和数字。改完旧密码立即失效，作答记录和生词都不动。",
    resetting: "正在重置…",
    resetBtn: "重置密码并登录",
    getCode: "获取验证码",
    sendCode: "发送验证码",
    sending: "发送中…",
    resendIn: (s: number) => `${s}s 后重发`,
    countdown: (s: number) => `${s}s`,
    sentNote: (s: number) => `短信已发出，没收到就等 ${s}s 后重发；号码停用了就改用邮箱。`,
    invalidPhone: "请输入正确的 11 位手机号",
    needChallenge: "先点「获取验证码」，收到短信后再填",
    needCode: "先填短信里的验证码",
    pwdMismatch: "两次输入的新密码不一样，检查一下",
    cloudUnavailable: "当前环境未启用云服务，短信发不出去，请改用邮箱找回。",
    cloudSessionFail: "云端会话获取失败，请重新获取验证码",
    verifyFail: "验证码不正确或已过期",
    sendFail: "验证码发送失败，请稍后重试",
    resetFail: "重置失败，请稍后重试",
    noPhone:
      "这个账号还没绑手机号，短信发不出去。先绑一个常用号码，之后忘密码用短信或邮箱都能自己找回。",
    bindPhone: "去绑定手机号",
    cancel: "取消",
    autoLoginFail: (detail: string) =>
      `密码已经改好了，只是自动登录没成功（${detail}）。返回登录页用手机号 + 新密码进入即可。`,
  },
};

export type LoginCopy = typeof zh;

const en: LoginCopy = {
  page: {
    brand: "左文右题",
    brandSub: "CET Reading Practice",
    desc: "Reading helps us understand language — and the world. Start from real exam passages, grow through words and sentences, and let every practice session leave a trace.",
    tags: ["Dual-pane scrolling", "Smart vocab review", "Custom wordbooks", "Private notes"],
  },
  lang: {
    label: "Switch language",
    zh: "简体中文",
    en: "English (UK)",
  },
  tabs: { login: "Sign in", otp: "Code" },
  switch: {
    noAccount: "Don’t have an account?",
    toRegister: "Sign up",
    haveAccount: "Already have an account?",
    toLogin: "Sign in",
    tabAria: "Sign-in method",
  },
  headline: {
    login: "Continue your practice",
    register: "Create an account",
    otp: "Sign in with a code",
  },
  subline: {
    login: "Sync your answers, vocabulary and notes after signing in",
    register: "Email code + password — done in 30 seconds",
    otp: "Get a code by phone or email; new users are registered automatically",
  },
  field: {
    nickname: "Nickname",
    email: "Email",
    emailOrPhone: "Email / Phone",
    password: "Password",
    code: "Verification code",
    phone: "Phone",
    resetEmail: "Registered email",
  },
  ph: {
    nickname: "Ming",
    email: "you@example.com",
    emailOrPhone: "you@example.com or 11-digit phone",
    password: "At least 6 characters",
    code: "6-digit code",
    phone: "11-digit phone number",
    resetEmail: "Email used at sign-up",
    code6: "6 digits",
    newPassword: "Enter a new password",
    confirmPassword: "Must match the password above",
    smsCode: "SMS code",
  },
  action: {
    login: "Sign in",
    register: "Create account",
    otpLogin: "Sign in with code",
    working: "Working…",
    sendCode: "Send code",
    sending: "Sending…",
    getCode: "Get code",
    resendIn: (s: number) => `Resend in ${s}s`,
    resendInWords: (s: number) => `Resend in ${s}s`,
    countdown: (s: number) => `${s}s`,
    save: "Saving…",
  },
  meta: {
    rememberMe: "Remember me",
    forgot: "Forgot password?",
    showPwd: "Show password",
    hidePwd: "Hide password",
  },
  otp: {
    channelPhone: "Phone",
    channelEmail: "Email",
    sentExisting: "Code sent. Enter it to sign in.",
    sentNew: "Code sent. Your account will be created after verification.",
  },
  reg: {
    devCodeTitle: "Email service is not configured here — your code is shown directly:",
    devCodeFill: "Click to fill",
    sentTo: (email: string, min: number) => `Code sent to ${email}; valid for ${min} minutes.`,
    needEmailFirst: "Enter your email, then tap “Send code”",
    needCode: "Tap “Send code” first, then enter the 6-digit code from your inbox",
    codeDigits: (n: number) => `The code has 6 digits — ${n} more to go`,
    pwdShort: "Password must be at least 6 characters",
  },
  errors: {
    generic: "Something went wrong. Please try again.",
    loginFail:
      "Incorrect email or password. If you changed it, use the new one; if you forgot it, tap “Forgot password?” and reset it with a code sent to your registered email.",
    registerAutoLoginFail: "Account created, but automatic sign-in failed — please sign in manually.",
    resetAutoLoginFail:
      "Your password was changed, but automatic sign-in failed (network or session issue). Please sign in with the new password.",
    codeSendFail: "Failed to send the code. Please try again.",
    invalidEmail: "Enter a valid email address",
    invalidPhone: "Enter a valid 11-digit phone number",
    needCode: "Enter the verification code you received",
    needChallenge: "Request a verification code first",
    cloudUnavailable: "Cloud service is not enabled here. Code sign-in is unavailable — please use email and password.",
    cloudSessionFail: "Could not create the cloud session. Please request a new code.",
    otpVerifyFail: "The code is incorrect or has expired",
    otpSignInFail: "Cloud identity confirmed, but this site could not issue a session. Please try again.",
    probeFail: (detail: string) => `Code verified, but cloud identity check failed (debug: ${detail}).`,
  },
  demo: {
    title: "Demo",
    autoFill: "Click an account link to autofill and sign in",
    student: "Student view",
    admin: "Admin view",
    studentHint: "Comes with sample answers, vocabulary and check-ins",
    adminHint: "Opens the user analytics dashboard right after sign-in",
    entering: "Signing in…",
    note: "Demo accounts are shared — do not store private content here. Use the form above to register your own account.",
    aria: "Demo accounts",
    failStudent: (detail: string) =>
      `The demo account could not sign in (${detail}). Register a new account with the form above — all features work the same.`,
    failAdmin: (detail: string) =>
      `The admin account could not sign in (${detail}). Use the ADMIN_BOOTSTRAP_PASSWORD from .env if it was changed, or try the Student view first.`,
  },
  reset: {
    back: "← Back to sign in",
    title: "Reset password",
    doneTitle: "Password updated",
    subPhone: "Forgot your old password? Get an SMS code and set a new one. No phone bound? Use email.",
    subEmail: "Forgot your old password? Get a verification code and set a new one. Phone and email both work.",
    subDone: "Sign in with your new password — answers, vocabulary and notes stay in your account.",
    newPwd: "New password",
    confirm: "Confirm password",
    pwdHint: "Use at least 8 characters with both letters and numbers. Only the password changes; nickname, answers and wordbook stay untouched.",
    resetting: "Resetting…",
    resetBtn: "Reset password & sign in",
    signingIn: "Signing in…",
    enterNew: "Continue with new password →",
    sentTo: (email: string, min: number) => `Code sent to ${email}; valid for ${min} minutes.`,
    devTitle: "Email service is not configured here — your code is shown directly:",
    devFill: "Click to fill",
    noteAfter:
      "Sessions on other devices stay active until they expire naturally (up to 30 days). If you think someone else has accessed your account, check your nickname and email under “Me” after resetting.",
    autoLoginFail: (detail: string) =>
      `Your password has been updated, but automatic sign-in failed (${detail}). Return to sign in and use the new password.`,
    retryLoginFail: (detail: string) =>
      `Your password has been updated, but this sign-in attempt failed (${detail}). You can also return to sign in manually.`,
    sendFail: "Failed to send the code. Please try again.",
    resetFail: "Reset failed. Please try again.",
    needCode: "Enter the 6-digit code sent to your email",
    pwdMismatch: "The two passwords do not match",
    channel: { phone: "Phone", email: "Email" },
    channelAria: "Recovery method",
  },
  phone: {
    title: "Reset password",
    done: "Password updated",
    donePageSub: "Return to sign in with this phone number and your new password, or simply sign in with a code.",
    doneInlineSub: "This browser stays signed in; other devices will need the new password next time.",
    back: "Back to sign in",
    backPlain: "Back to sign in",
    ok: "Got it",
    labelPhone: "Phone number",
    labelSmsCode: "SMS code",
    newPwd: "New password",
    confirm: "Confirm password",
    phPhone: "11-digit phone number",
    phSmsCode: "Digits from the SMS",
    phSmsCodeShort: "SMS code",
    phNewPwd: "Enter a new password",
    phConfirm: "Must match the password above",
    hintPage: "Use at least 8 characters with both letters and numbers. Only the password changes; nickname, answers and wordbook stay untouched.",
    hintInline: "Use at least 8 characters with both letters and numbers. The old password stops working immediately; answers and vocabulary stay untouched.",
    resetting: "Resetting…",
    resetBtn: "Reset password & sign in",
    getCode: "Get code",
    sendCode: "Send code",
    sending: "Sending…",
    resendIn: (s: number) => `Resend in ${s}s`,
    countdown: (s: number) => `${s}s`,
    sentNote: (s: number) => `SMS sent. Wait ${s}s to resend if it does not arrive; use email if the number is no longer active.`,
    invalidPhone: "Enter a valid 11-digit phone number",
    needChallenge: "Tap “Get code” first, then enter the code from the SMS",
    needCode: "Enter the code from the SMS",
    pwdMismatch: "The two passwords do not match",
    cloudUnavailable: "Cloud service is not enabled here, so SMS cannot be sent. Please use email recovery.",
    cloudSessionFail: "Could not create the cloud session. Please request a new code.",
    verifyFail: "The code is incorrect or has expired",
    sendFail: "Failed to send the code. Please try again.",
    resetFail: "Reset failed. Please try again.",
    noPhone:
      "This account has no phone number bound, so SMS cannot be sent. Bind a number first — you can then recover your password by SMS or email.",
    bindPhone: "Bind a phone number",
    cancel: "Cancel",
    autoLoginFail: (detail: string) =>
      `Your password has been updated, but automatic sign-in failed (${detail}). Return to sign in with your phone number and new password.`,
  },
};

export const LOGIN_COPY: Record<LoginLang, LoginCopy> = { zh, en };

/** 邮箱校验失败的原因 -> 英文提示（zh 直接用 email-rules 返回的中文） */
export function emailIssueText(
  result: { ok: false; issue: string; message: string },
  lang: LoginLang,
): string {
  if (lang === "zh") return result.message;
  const map: Record<string, string> = {
    empty: "Enter your email first",
    space: "Email cannot contain spaces",
    "at-count": "Email must contain exactly one @",
    "local-empty": "Add the part before @",
    "local-chars": "Only letters, digits and . _ - + are allowed before @",
    "local-long": "The part before @ is too long",
    "domain-shape": "Add the domain after @, e.g. qq.com",
    "domain-chars": "The domain can only contain letters, digits and hyphens",
    tld: "The domain suffix looks incomplete",
    "not-allowed": "Only mainstream email providers (QQ, 163, Gmail, Outlook, iCloud, etc.) can receive codes",
  };
  return map[result.issue] ?? "Enter a valid email address";
}

/** 新密码规则失败原因 -> 英文提示（zh 直接用 password-policy 返回的中文） */
export function passwordIssueText(issue: string, lang: LoginLang): string {
  if (lang === "zh") return issue;
  if (issue.includes("先设置")) return "Set a new password first";
  if (issue.includes("最多")) return "New password is too long";
  if (issue.includes("至少")) return "New password must be at least 8 characters";
  if (issue.includes("字母")) return "New password must contain a letter";
  if (issue.includes("数字")) return "New password must contain a digit";
  return "New password does not meet the requirements";
}

/**
 * 把服务端常见固定中文错误翻成英文；zh 或未命中的文案原样返回。
 * 只映射登录/注册/重置流程会遇到的那几句，不做整站翻译。
 */
export function localizeServerMessage(message: string, lang: LoginLang): string {
  if (lang === "zh" || !message) return message;
  const rules: [RegExp, (...m: string[]) => string][] = [
    [/^这个邮箱已经注册过了/, () => "This email is already registered — sign in instead."],
    [/^这个邮箱还没注册过/, () => "No account exists for this email yet — create one first."],
    [/^这个邮箱下没有账号/, () => "No account exists for this email. Check the address you registered with."],
    [/^验证码刚发过，(\d+) 秒后可以重发/, (s) => `A code was just sent — resend in ${s}s.`],
    [/^发送太频繁了/, () => "Too many requests — please try again in a minute."],
    [/^操作太频繁了/, () => "Too many attempts — please try again in a minute."],
    [/^还没获取验证码/, () => "Request a verification code first."],
    [/^验证码已过期/, () => "The code has expired (valid for 5 minutes). Request a new one."],
    [/^验证码不对，还能再试 (\d+) 次/, (n) => `Incorrect code — ${n} attempts left.`],
    [/^错误次数过多/, () => "Too many failed attempts. Request a new code."],
    [/^请填写邮箱收到的 6 位验证码/, () => "Enter the 6-digit code sent to your email."],
    [/^验证码是 6 位数字/, () => "The verification code must be 6 digits."],
    [/^注册需要邮箱验证码/, () => "Email verification is required for sign-up. Tap “Send code” first."],
    [/^先填一下邮箱$/, () => "Enter your email first."],
    [/^先设置一个新密码$/, () => "Set a new password first."],
    [/^服务正在启动/, () => "The service is starting up. Please try again in a moment."],
    [/^服务器开小差了/, () => "The server hit a snag. Please try again shortly."],
  ];
  for (const [re, fn] of rules) {
    const m = message.match(re);
    if (m) return fn(...m.slice(1));
  }
  return message;
}
