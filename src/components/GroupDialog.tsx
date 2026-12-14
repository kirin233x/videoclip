import { useEffect, useRef, useState } from "react";
import { Layers, X } from "lucide-react";
import { useStore } from "../store";

/** 给一个或多个视频设置分组 */
export default function GroupDialog({ ids, onClose }: { ids: string[]; onClose: () => void }) {
  const s = useStore();
  const vids = s.lib.videos.filter((v) => ids.includes(v.id));
  const current = new Set(vids.map((v) => (v.group ?? "").trim()));
  const [value, setValue] = useState(current.size === 1 ? [...current][0] : "");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.select();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const apply = (g: string) => {
    s.setVideoGroup(ids, g);
    onClose();
  };

  return (
    <div className="modal-mask" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-label="设置分组">
        <div className="modal-head">
          <div className="modal-icon">
            <Layers size={17} />
          </div>
          <div>
            <b>设置分组</b>
            <span>{vids.length > 1 ? `${vids.length} 个视频` : vids[0]?.name}</span>
          </div>
          <button className="icon-btn sm" onClick={onClose} title="关闭">
            <X size={16} />
          </button>
        </div>
        <p className="modal-tip">同一组的视频在「记录汇总 → 分组对比」里合在一起统计，例如「优化前」「优化后」「v2.3」。</p>
        <input
          ref={inputRef}
          className="input"
          placeholder="输入分组名"
          value={value}
          maxLength={30}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              apply(value);
            }
          }}
        />
        {s.groups.length > 0 && (
          <div className="label-chips modal-chips">
            {s.groups.map((g) => (
              <button key={g} className={`label-chip ${g === value.trim() ? "on" : ""}`} onClick={() => apply(g)}>
                <Layers size={12} />
                {g}
              </button>
            ))}
          </div>
        )}
        <div className="modal-actions">
          {[...current].some(Boolean) && (
            <button className="btn btn-ghost" onClick={() => apply("")}>
              移出分组
            </button>
          )}
          <span style={{ flex: 1 }} />
          <button className="btn" onClick={onClose}>
            取消
          </button>
          <button className="btn btn-primary" disabled={!value.trim()} onClick={() => apply(value)}>
            确定
          </button>
        </div>
      </div>
    </div>
  );
}
