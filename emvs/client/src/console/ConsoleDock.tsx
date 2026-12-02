import { useCallback, useEffect, useRef, useState } from "react";
import { currentCodes, subscribeCodes, type ShownCode } from "./shownCodes";
import { IdentityPanel } from "./panels/IdentityPanel";
import { FillPanel } from "./panels/FillPanel";
import { PresetPanel } from "./panels/PresetPanel";
import type { ConsoleRole, ConsoleState, ConsoleStatus } from "@emvs/shared";
import "./console.css";

const COLLAPSED = 72;
const positionKey = "emvs.console.position";

const TABS = [
  { key: "identity", label: "身分" },
  { key: "page", label: "本頁" },
  { key: "data", label: "資料" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

type Point = { x: number; y: number };

function clamp(x: number, y: number, width: number, height: number): Point {
  const maxX = Math.max(8, window.innerWidth - width - 8);
  const maxY = Math.max(8, window.innerHeight - height - 8);
  return {
    x: Math.min(Math.max(8, x), maxX),
    y: Math.min(Math.max(8, y), maxY),
  };
}

function initialPosition(): Point {
  const raw = window.sessionStorage.getItem(positionKey);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Point;
      if (Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) {
        return clamp(parsed.x, parsed.y, COLLAPSED, COLLAPSED);
      }
    } catch {
      // A damaged saved position falls back to the lower left.
    }
  }
  return clamp(24, window.innerHeight - COLLAPSED - 24, COLLAPSED, COLLAPSED);
}

/**
 * 製作組操作台的三個分區，見 TL-01。
 * 分區一「身分」由本檔掛上，分區二「本頁」與分區三「資料」目前只是位置。
 */
export function ConsoleDock() {
  const [open, setOpen] = useState(false);
  const [connected, setConnected] = useState(false);
  const [codes, setCodes] = useState<ShownCode[]>(currentCodes);
  const [state, setState] = useState<ConsoleState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabKey>("identity");
  const [position, setPosition] = useState<Point>(initialPosition);
  const dock = useRef<HTMLElement>(null);

  const loadState = useCallback(async (): Promise<void> => {
    try {
      const response = await fetch("/api/v1/console/state");
      if (!response.ok) throw new Error(String(response.status));
      setState((await response.json()) as ConsoleState);
      setLoadError(null);
    } catch {
      setLoadError("未能讀取身分資料");
    }
  }, []);

  useEffect(() => {
    let stopped = false;
    async function refresh(): Promise<void> {
      try {
        const response = await fetch("/api/v1/console/status");
        const body = (await response.json()) as ConsoleStatus;
        if (!stopped) setConnected(response.ok && body.connected);
      } catch {
        if (!stopped) setConnected(false);
      }
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), 3000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadState();
  }, [open, loadState]);

  useEffect(() => {
    return subscribeCodes(() => {
      setCodes(currentCodes());
      setOpen(true);
    });
  }, []);

  useEffect(() => {
    const element = dock.current;
    if (!element) return;
    setPosition((current) => clamp(current.x, current.y, element.offsetWidth, element.offsetHeight));
  }, [open]);

  useEffect(() => {
    window.sessionStorage.setItem(positionKey, JSON.stringify(position));
  }, [position]);

  function onPointerDown(event: React.PointerEvent<HTMLElement>): void {
    if (event.button !== 0) return;
    const start = {
      x: position.x,
      y: position.y,
      px: event.clientX,
      py: event.clientY,
      moved: false,
    };
    const onMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - start.px;
      const dy = moveEvent.clientY - start.py;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) start.moved = true;
      const element = dock.current;
      setPosition(
        clamp(
          start.x + dx,
          start.y + dy,
          element?.offsetWidth ?? COLLAPSED,
          element?.offsetHeight ?? COLLAPSED,
        ),
      );
    };
    const onUp = (upEvent: PointerEvent) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      if (start.moved) return;
      const target = upEvent.target as HTMLElement | null;
      if (target?.closest("[data-load]")) return;
      if (!open) setOpen(true);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  async function switchRole(role: ConsoleRole): Promise<void> {
    await fetch("/api/v1/console/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role, confirm: true }),
    });
    window.location.assign("/");
  }

  const status = connected ? "已連上本機系統" : "未能連上本機系統";
  const dot = <span className={connected ? "dot dot-ok" : "dot"} aria-hidden="true" />;
  const verdict = state
    ? state.canVote.ok
      ? state.canVote.reasonZh
      : `現在不能投票：${state.canVote.reasonZh}`
    : (loadError ?? "正在讀取身分…");

  return (
    <aside
      ref={dock}
      className={open ? "console-note" : "console-note console-square"}
      style={{ left: position.x, top: position.y }}
      onPointerDown={onPointerDown}
    >
      {open ? (
        <>
          <div className="console-top">
            <span>操作台</span>
            <button type="button" onClick={() => setOpen(false)}>
              收起
            </button>
          </div>
          <p className="console-status">
            {dot}
            {status}
          </p>
          {codes.map((item) => (
            <p key={item.channel} className="console-code" data-verification={item.channel}>
              {item.channel === "phone" ? "手提電話驗證碼" : "電郵驗證碼"} {item.code}
            </p>
          ))}

          <div className="console-tabs" role="tablist" aria-label="操作台分區">
            {TABS.map((item) => (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={tab === item.key}
                className={tab === item.key ? "console-tab is-current" : "console-tab"}
                onClick={() => setTab(item.key)}
              >
                {item.label}
              </button>
            ))}
          </div>

          <p className={state && !state.canVote.ok ? "console-verdict is-blocked" : "console-verdict"}>
            {verdict}
          </p>

          {tab === "identity" ? (
            <IdentityPanel
              state={state}
              loadError={loadError}
              onRefresh={loadState}
              onSwitchRole={(role) => void switchRole(role)}
            />
          ) : tab === "page" ? (
            <FillPanel />
          ) : (
            <PresetPanel />
          )}
        </>
      ) : (
        <button type="button" className="console-square-button">
          {dot}
          操作台
        </button>
      )}
    </aside>
  );
}
