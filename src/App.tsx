import { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, ChevronRight, Crosshair, FilePlus2, Film, FolderOpen, Layers, Monitor, Moon, Sun, TableProperties, Trash2, X } from "lucide-react";
import { onFileDrop, pickVideos, revealFile, Theme, VideoEntry } from "./api";
import GroupDialog from "./components/GroupDialog";
import { Menu, MenuItem, ToastProvider } from "./components/ui";
import { StoreProvider, useStore } from "./store";
import MeasurePage from "./pages/Measure";
import RecordsPage from "./pages/Records";
import { fmtSec, isMac, UNGROUPED } from "./utils";

function useSystemDark() {
  const [dark, setDark] = useState(() => window.matchMedia("(prefers-color-scheme: dark)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const fn = () => setDark(mq.matches);
    mq.addEventListener("change", fn);
    return () => mq.removeEventListener("change", fn);
  }, []);
  return dark;
}

function Sidebar() {
  const s = useStore();
  const counts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const r of s.lib.records) m[r.videoId] = (m[r.videoId] ?? 0) + 1;
    return m;
  }, [s.lib.records]);
  const theme = s.settings.theme ?? "auto";
  const themes: { v: Theme; icon: JSX.Element; title: string }[] = [
    { v: "auto", icon: <Monitor size={14} />, title: "跟随系统" },
    { v: "light", icon: <Sun size={14} />, title: "浅色" },
    { v: "dark", icon: <Moon size={14} />, title: "深色" },
  ];

  // 多选（Ctrl/⌘ 点击、Shift 连选）和分组
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const anchorId = useRef<string | null>(null);
  const [ctx, setCtx] = useState<{ anchor: HTMLElement; ids: string[] } | null>(null);
  const [groupFor, setGroupFor] = useState<string[] | null>(null);
  const [folded, setFolded] = useState<Set<string>>(new Set());
  const toggleFold = (g: string) =>
    setFolded((f) => {
      const n = new Set(f);
      if (n.has(g)) n.delete(g);
      else n.add(g);
      return n;
    });

  const sections = useMemo(() => {
    if (!s.groups.length) return [{ name: null as string | null, videos: s.videoOrder }];
    const out: { name: string | null; videos: VideoEntry[] }[] = [];
    for (const v of s.videoOrder) {
      const g = (v.group ?? "").trim() || UNGROUPED;
      if (out[out.length - 1]?.name !== g) out.push({ name: g, videos: [] });
      out[out.length - 1].videos.push(v);
    }
    return out;
  }, [s.groups, s.videoOrder]);

  const clickVideo = (v: VideoEntry, e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey) {
      setPicked((p) => {
        const n = new Set(p.size ? p : s.selectedId ? [s.selectedId] : []);
        if (n.has(v.id)) n.delete(v.id);
        else n.add(v.id);
        return n;
      });
      anchorId.current = v.id;
      return;
    }
    if (e.shiftKey) {
      const order = s.videoOrder.map((x) => x.id);
      const a = order.indexOf(anchorId.current ?? s.selectedId ?? v.id);
      const b = order.indexOf(v.id);
      setPicked(new Set(order.slice(Math.min(a, b), Math.max(a, b) + 1)));
      return;
    }
    anchorId.current = v.id;
    setPicked(new Set());
    s.select(v.id);
    s.setRoute("measure");
  };

  const ctxItems = (ids: string[]): MenuItem[] => {
    const one = ids.length === 1 ? s.lib.videos.find((x) => x.id === ids[0]) : null;
    const items: MenuItem[] = [{ label: ids.length > 1 ? `设置 ${ids.length} 个视频的分组…` : "设置分组…", icon: <Layers size={15} />, onClick: () => setGroupFor(ids) }];
    for (const g of s.groups.slice(0, 6)) {
      items.push({ label: `移到「${g}」`, icon: <span style={{ width: 15 }} />, onClick: () => (s.setVideoGroup(ids, g), setPicked(new Set())) });
    }
    if (ids.some((id) => s.lib.videos.find((x) => x.id === id)?.group)) {
      items.push({ label: "移出分组", icon: <span style={{ width: 15 }} />, onClick: () => (s.setVideoGroup(ids, ""), setPicked(new Set())) });
    }
    items.push("sep");
    if (one) items.push({ label: isMac ? "在访达中显示" : "在资源管理器中显示", icon: <FolderOpen size={15} />, onClick: () => revealFile(one.path) });
    items.push({
      label: ids.length > 1 ? `从列表移除 ${ids.length} 个视频` : "从列表移除",
      icon: <Trash2 size={15} />,
      danger: true,
      onClick: () => {
        ids.forEach((id) => s.removeVideo(id));
        setPicked(new Set());
      },
    });
    return items;
  };

  return (
    <aside className="sidebar">
      <div className="drag-region" data-tauri-drag-region />
      <div className="brand" data-tauri-drag-region>
        <div className="brand-logo">
          <img src="/logo.svg" alt="" draggable={false} />
        </div>
        <div>
          <div className="brand-name">VideoClip</div>
          <div className="brand-sub">启动录屏 · 逐帧测耗时</div>
        </div>
      </div>

      <nav className="nav">
        <button className={`nav-item ${s.route === "measure" ? "active" : ""}`} onClick={() => s.setRoute("measure")}>
          <Crosshair size={17} />
          逐帧测量
        </button>
        <button className={`nav-item ${s.route === "records" ? "active" : ""}`} onClick={() => s.setRoute("records")}>
          <TableProperties size={17} />
          记录汇总
          {s.lib.records.length > 0 && <span className="badge">{s.lib.records.length}</span>}
        </button>
      </nav>

      <div className="sidebar-section">
        <span>视频</span>
        <span className="sidebar-count">{s.lib.videos.length || ""}</span>
      </div>
      {picked.size > 1 && (
        <div className="sidebar-hint">
          已选 {picked.size} 个视频
          <button onClick={() => setGroupFor([...picked])}>设置分组</button>
          <button onClick={() => setPicked(new Set())}>取消</button>
        </div>
      )}
      <div className="video-list">
        {s.lib.videos.length === 0 && <div className="video-list-empty">还没有视频，拖进窗口或点下面的按钮导入</div>}
        {sections.map((sec) => (
          <div key={sec.name ?? ""}>
            {sec.name !== null && (
              <button className="group-head" onClick={() => toggleFold(sec.name!)} title="展开 / 收起">
                <ChevronRight size={13} className={`chev ${folded.has(sec.name) ? "" : "open"}`} />
                {sec.name === UNGROUPED ? <span>{UNGROUPED}</span> : <><Layers size={12} /><span>{sec.name}</span></>}
                <span className="group-count">{sec.videos.length}</span>
              </button>
            )}
            {!(sec.name !== null && folded.has(sec.name)) &&
              sec.videos.map((v) => (
                <VideoItem
                  key={v.id}
                  v={v}
                  count={counts[v.id] ?? 0}
                  picked={picked.size > 1 && picked.has(v.id)}
                  onClick={(e) => clickVideo(v, e)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    if (!picked.has(v.id)) setPicked(new Set([v.id]));
                    const ids = picked.has(v.id) && picked.size > 1 ? [...picked] : [v.id];
                    const x = e.clientX;
                    const y = e.clientY;
                    const anchor = { getBoundingClientRect: () => ({ right: x + 190, bottom: y - 6, left: x, top: y }) } as unknown as HTMLElement;
                    setCtx({ anchor, ids });
                  }}
                />
              ))}
          </div>
        ))}
      </div>
      {ctx && <Menu anchor={ctx.anchor} onClose={() => setCtx(null)} items={ctxItems(ctx.ids)} />}
      {groupFor && (
        <GroupDialog
          ids={groupFor}
          onClose={() => {
            setGroupFor(null);
            setPicked(new Set());
          }}
        />
      )}

      <div className="sidebar-footer">
        <button className="btn btn-soft btn-block" onClick={async () => s.importPaths(await pickVideos())}>
          <FilePlus2 size={16} />
          导入视频
        </button>
        <div className="seg" role="radiogroup" aria-label="主题">
          {themes.map((t) => (
            <button
              key={t.v}
              className={theme === t.v ? "on" : ""}
              title={t.title}
              onClick={() => s.saveSettings({ theme: t.v })}
            >
              {t.icon}
            </button>
          ))}
        </div>
      </div>
    </aside>
  );
}

function VideoItem(props: {
  v: VideoEntry;
  count: number;
  picked: boolean;
  onClick: (e: React.MouseEvent) => void;
  onContextMenu: (e: React.MouseEvent) => void;
}) {
  const s = useStore();
  const { v } = props;
  const p = s.probes[v.id];
  const active = v.id === s.selectedId && s.route === "measure";
  return (
    <div
      className={`video-item ${active ? "active" : ""} ${props.picked ? "picked" : ""}`}
      onClick={props.onClick}
      onContextMenu={props.onContextMenu}
      title={v.path + "\n右键：设置分组；Ctrl/⌘ 或 Shift 点击可多选"}
    >
      <div className={`video-thumb ${p?.status === "error" ? "error" : ""}`}>
        {p?.status === "error" ? <AlertCircle size={15} /> : <Film size={15} />}
      </div>
      <div className="video-text">
        <div className="video-name">{v.name}</div>
        <div className="video-sub">
          {p?.status === "ready" && p.info ? (
            <>
              {fmtSec(p.info.duration)} · {Math.round(p.info.avgFps)} fps · {p.info.codecName}
            </>
          ) : p?.status === "error" ? (
            <span className="err">无法读取</span>
          ) : (
            "读取中…"
          )}
        </div>
      </div>
      {props.count ? <span className="video-count">{props.count}</span> : null}
      <button
        className="video-remove"
        title="从列表移除（不会删除文件）"
        onClick={(e) => {
          e.stopPropagation();
          s.removeVideo(v.id);
        }}
      >
        <X size={13} />
      </button>
    </div>
  );
}

function Shell() {
  const s = useStore();
  const [dropping, setDropping] = useState(false);
  const systemDark = useSystemDark();
  const theme = s.settings.theme ?? "auto";
  const dark = theme === "dark" || (theme === "auto" && systemDark);

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);

  const { importPaths } = s;
  useEffect(() => {
    let off: (() => void) | undefined;
    onFileDrop({ over: setDropping, drop: (paths) => importPaths(paths) }).then((f) => (off = f));
    return () => off?.();
  }, [importPaths]);

  return (
    <div className="app">
      <Sidebar />
      <main className="main">
        <div className="main-drag" data-tauri-drag-region />
        {s.loaded && (s.route === "measure" ? <MeasurePage /> : <RecordsPage />)}
      </main>
      {dropping && (
        <div className="drop-overlay">
          <div className="drop-card">
            <FilePlus2 size={34} />
            <b>松开导入视频</b>
            <span>支持一次拖入多个文件</span>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <StoreProvider>
        <Shell />
      </StoreProvider>
    </ToastProvider>
  );
}
