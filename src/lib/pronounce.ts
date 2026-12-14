/**
 * 单词 / 句子发音。
 *
 * 为什么不能只依赖 Web Speech API：
 * 在不少安卓内置浏览器里（百度、迅雷、部分厂商 WebView），要么根本没有
 * speechSynthesis 对象，要么对象在但没有可用的语音引擎 —— 调 speak() 既不抛错也不出声，
 * 用户看到的现象就是「点了播放没反应」。原实现遇到这种情况直接 return，连提示都没有。
 *
 * 所以顺序反过来：
 *   1. 先播音频文件（只要内核能播 <audio> 就能响，与语音引擎无关）
 *   2. 音频取不到，再退回 speechSynthesis
 *   3. 两边都不行，返回 failed，由调用方给出可见提示
 */

export type SpeakChannel = "audio" | "tts" | "failed";

/** 口音：美式 / 英式，只影响有道音源，备源与语音合成都按美式走 */
export type Accent = "us" | "uk";

/**
 * 背单词 / 刷词等「看一眼就要听清」的场景默认语速。
 *
 * 原来这些入口写死 0.9，TTS 引擎本身又偏慢，连起来听就是「拖长腔」；
 * 1.15 是有道真人音源不变调、TTS 也不糊的上限附近的值。
 * 辨音类游戏（听音选义）故意保留更慢的 0.85，不共用这个常量。
 */
export const VOCAB_RATE = 1.15;

/** 单个音频源的最长等待；超时视为该源失败，换下一个。
 *  原来 6s：两个源都卡住时，一句鼓励要占住人声队列 12 秒，
 *  后面的单词读音全被堵住，听起来就是「切了词但没声」。2.4s 足够覆盖慢网。 */
const SOURCE_TIMEOUT_MS = 2400;
/** 语音合成的兜底超时（极少数内核 onend 不触发） */
const TTS_TIMEOUT_MS = 5000;

let currentAudio: HTMLAudioElement | null = null;

/** 预取过的音频元素：URL → 已开始缓冲的 <audio>；同一条鼓励语反复播也能直接复用 */
const prefetchCache = new Map<string, HTMLAudioElement>();
const PREFETCH_MAX = 12;

/** 打断当前正在播放的内容（切词、关闭浮层、开始下一句时调用） */
export function stopSpeaking(): void {
  if (currentAudio) {
    try {
      currentAudio.pause();
      currentAudio.removeAttribute("src");
      currentAudio.load();
    } catch {
      /* 某些内核在 src 清空时抛错，忽略即可 */
    }
    currentAudio = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      /* 同上 */
    }
  }
}

/** 候选音频源，按可用性排序。都不是自家服务，任一失效会自动换下一个 */
function audioSources(text: string, lang: "en" | "zh", accent: Accent = "us"): string[] {
  const t = encodeURIComponent(text);
  if (lang === "zh") {
    return [`https://fanyi.baidu.com/gettts?lan=zh&text=${t}&spd=5&source=web`];
  }
  // 有道 type=1 美式、type=2 英式
  const youdaoType = accent === "us" ? 1 : 2;
  return [
    // 有道词典发音：单词音频，响应快、覆盖全
    `https://dict.youdao.com/dictvoice?audio=${t}&type=${youdaoType}`,
    // 百度翻译 TTS：备源
    `https://fanyi.baidu.com/gettts?lan=en&text=${t}&spd=3&source=web`,
  ];
}

/**
 * 播一个音频 URL，播完 resolve true；加载失败 / 播放被拒 / 超时 resolve false。
 * 不用 onended 之外的事件判定成功，避免把「刚开始播」当成「播完了」。
 *
 * @param cached 预取过的 <audio>（已拿到数据就直接用，省掉一次取流与解码）
 */
function playAudioUrl(url: string, rate: number, cached?: HTMLAudioElement): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const audio = cached && cached.readyState >= 1 ? cached : new Audio();

    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (ok) {
        currentAudio = audio;
        currentAudio.onended = () => {
          if (currentAudio === audio) currentAudio = null;
        };
      } else {
        try {
          audio.pause();
        } catch {
          /* 忽略 */
        }
      }
      resolve(ok);
    };

    // 卡在 readyState=0 时既不 error 也不 ended，必须有兜底
    const timer = setTimeout(() => finish(false), SOURCE_TIMEOUT_MS);

    audio.preload = "auto";
    /*
     * 语速要设两处：Chrome 在给 <audio> 赋 src 之后会把 playbackRate 重置回
     * defaultPlaybackRate（1），只设 playbackRate 的话第一次播放仍是原速。
     * defaultPlaybackRate 先兜住，metadata 到了再补一次，覆盖「先 play 后加载」的竞态。
     */
    audio.defaultPlaybackRate = rate;
    audio.playbackRate = rate;
    audio.onloadedmetadata = () => {
      audio.playbackRate = rate;
    };
    audio.onended = () => finish(true);
    audio.onerror = () => finish(false);

    try {
      if (audio.src !== url) {
        audio.src = url;
      } else if (audio.currentTime > 0) {
        // 复用预取元素：回到开头再播，否则第二次点会从上次结束处继续（直接判定播完）
        audio.currentTime = 0;
      }
      const played = audio.play();
      // 自动播放被拒绝（非用户手势场景）也走失败分支，交回给调用方
      if (played && typeof played.then === "function") {
        played.catch(() => finish(false));
      }
    } catch {
      finish(false);
    }
  });
}

/** 挑一个该语言的系统音色；挑不到就交给系统默认，不阻断发声 */
function pickVoice(synth: SpeechSynthesis, lang: "en" | "zh"): SpeechSynthesisVoice | null {
  let voices: SpeechSynthesisVoice[] = [];
  try {
    voices = synth.getVoices();
  } catch {
    return null;
  }
  if (voices.length === 0) return null;
  const want = lang === "zh" ? "zh" : "en";
  const matchLang = (v: SpeechSynthesisVoice) =>
    v.lang.replace("_", "-").toLowerCase().startsWith(want);
  // 优先本地音色：云端音色在弱网下起手极慢，短句鼓励等不起
  return voices.find((v) => matchLang(v) && v.localService) ?? voices.find(matchLang) ?? null;
}

/** 用语音合成朗读，resolve 表示是否真的念完了 */
function speakViaTts(text: string, lang: "en" | "zh", rate: number): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      resolve(false);
      return;
    }
    const synth = window.speechSynthesis;
    let settled = false;
    let timer: number | undefined;
    let startTimer: number | undefined;

    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      if (startTimer !== undefined) clearTimeout(startTimer);
      resolve(ok);
    };

    /*
     * Chrome / Edge 的已知坑：cancel() 与 speak() 在同一 tick 里调用，
     * 刚排队的那句话会被连带取消 —— 既不 onstart 也不 onerror，完全静音。
     * 隔 60ms 再 speak（同时让上一句的取消先生效）才能稳定出声。
     */
    try {
      synth.cancel();
    } catch {
      /* 忽略 */
    }

    window.setTimeout(() => {
      if (settled) return;
      try {
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = lang === "zh" ? "zh-CN" : "en-US";
        utter.rate = rate;
        utter.volume = 1;
        const voice = pickVoice(synth, lang);
        if (voice) utter.voice = voice;

        let started = false;
        utter.onstart = () => {
          started = true;
          if (startTimer !== undefined) clearTimeout(startTimer);
        };
        utter.onend = () => finish(true);
        utter.onerror = () => finish(false);

        /*
         * 1.6s 还没开口，基本可以肯定这句被系统吞了（安卓 WebView 常见）。
         * 立刻返回失败，把队列让给下一个单词，而不是干等 5 秒。
         */
        startTimer = window.setTimeout(() => {
          if (!started) finish(false);
        }, 1600);
        // 开口之后到结尾之间 onend 偶尔不触发：到点按「已开口」算成功
        timer = window.setTimeout(() => finish(started), TTS_TIMEOUT_MS);

        synth.speak(utter);
      } catch {
        finish(false);
      }
    }, 60);
  });
}

/**
 * 预取一段语音的音频文件（只下载 + 解码，不出声）。
 *
 * 用于「答对鼓励语」和「下一个单词」：这两处都要求在点击的同一瞬间出声，
 * 现场去取流会慢半秒到一秒。挂载后先预取，点击时直接播缓存里的元素。
 */
export function prefetchSpeech(text: string, lang: "en" | "zh" = "en", accent: Accent = "us"): void {
  if (typeof window === "undefined" || typeof window.Audio !== "function") return;
  const content = text.trim();
  if (!content) return;
  const url = audioSources(content, lang, accent)[0];
  if (!url || prefetchCache.has(url)) return;
  try {
    const audio = new Audio();
    audio.preload = "auto";
    audio.src = url;
    audio.load();
    prefetchCache.set(url, audio);
    if (prefetchCache.size > PREFETCH_MAX) {
      const oldest = prefetchCache.keys().next().value;
      if (oldest) prefetchCache.delete(oldest);
    }
  } catch {
    /* 预取失败不影响正常播放：speakText 会现场再取一次 */
  }
}

/**
 * 朗读一段文本，播完（或失败）后 resolve。
 *
 * @param text 要读的内容
 * @param lang en 读英文、zh 读中文
 * @param rate 语速，1 为正常
 * @param accent 口音，仅英文有道音源生效
 */
export async function speakText(
  text: string,
  lang: "en" | "zh" = "en",
  rate = 1,
  accent: Accent = "us",
): Promise<SpeakChannel> {
  const content = text.trim();
  if (!content) return "failed";

  stopSpeaking();

  for (const url of audioSources(content, lang, accent)) {
    if (await playAudioUrl(url, rate, prefetchCache.get(url))) return "audio";
  }

  if (await speakViaTts(content, lang, rate)) return "tts";

  return "failed";
}

/** 当前环境是否具备任何一种发声能力（用于按钮文案与降级提示） */
export function canPronounce(): boolean {
  if (typeof window === "undefined") return false;
  const hasAudio = typeof window.Audio === "function";
  const hasTts = "speechSynthesis" in window;
  return hasAudio || hasTts;
}
