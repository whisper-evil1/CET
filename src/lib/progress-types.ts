/**
 * 进度总线的事件类型（拆出来避免 progress-client 被 "use client" 限制导入方）。
 * 纯类型文件，不产生运行时代码。
 */
export type ProgressKind = "boot" | "route" | "wake" | "task";

export interface ProgressStartDetail {
  action: "start";
  token: number;
  kind: ProgressKind;
  label?: string;
  expectedMs?: number;
}

export interface ProgressFinishDetail {
  action: "finish";
  token?: number;
  kind?: ProgressKind;
  ok?: boolean;
  /** 进度组件内部自动收场（唤醒就绪 / 入场播完 / 会话超时）时置 true */
  auto?: boolean;
}

export type ProgressDetail = ProgressStartDetail | ProgressFinishDetail;
