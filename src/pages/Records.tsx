import { useMemo, useState } from "react";
import { Crosshair, FileSpreadsheet, Layers, Search, Tag, Trash2 } from "lucide-react";
import { api, inTauri, MeasureRecord, openFile, pickSavePath } from "../api";
import { Spinner, useToast } from "../components/ui";
import { useStore } from "../store";
import { fmt1, fmtDate, fmtInt, groupOf, isMac, labelColor, labelOf, splitMs, Stat, stats, UNGROUPED, UNNAMED } from "../utils";

function exportName() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `启动耗时_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}.xlsx`;
}

export default function RecordsPage() {
  const s = useStore();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [labelFilter, setLabelFilter] = useState<string | null>(null);
  const [videoFilter, setVideoFilter] = useState<string>("");
  const [groupFilter, setGroupFilter] = useState<string>("");
  const [view, setView] = useState<"label" | "group">(() => (s.groups.length ? "group" : "label"));
  const [baselineRaw, setBaseline] = useState<string>("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [exporting, setExporting] = useState(false);

  const videos = useMemo(() => new Map(s.videoOrder.map((v, i) => [v.id, { v, i }])), [s.videoOrder]);

  // 按视频顺序、再按记录时间排序（和导出的 Excel 一致）
  const all = useMemo(
    () =>
      s.lib.records
        .filter((r) => videos.has(r.videoId))
        .sort((a, b) => videos.get(a.videoId)!.i - videos.get(b.videoId)!.i || a.createdAt - b.createdAt),
    [s.lib.records, videos],
  );

  const labels = useMemo(() => {
    const seen: string[] = [];
    for (const r of all) {
      const l = labelOf(r.label);
      if (!seen.includes(l)) seen.push(l);
    }
    return seen;
  }, [all]);

  const filtered = useMemo(() => {
    const kw = q.trim().toLowerCase();
    return all.filter((r) => {
      if (labelFilter !== null && labelOf(r.label) !== labelFilter) return false;
      if (videoFilter && r.videoId !== videoFilter) return false;
      if (groupFilter && groupOf(videos.get(r.videoId)!.v.group) !== groupFilter) return false;
      if (!kw) return true;
      const v = videos.get(r.videoId)!.v;
      return (v.name + " " + (v.group ?? "") + " " + r.label + " " + r.note).toLowerCase().includes(kw);
    });
  }, [all, q, labelFilter, videoFilter, groupFilter, videos]);

  const isFiltered = filtered.length !== all.length;

  const summary = useMemo(() => {
    const groups = new Map<string, number[]>();
    for (const r of filtered) {
      const l = labelOf(r.label);
      if (!groups.has(l)) groups.set(l, []);
      groups.get(l)!.push(r.endMs - r.startMs);
    }
    return [...groups.entries()].map(([label, v]) => ({ label, ...stats(v)! }));
  }, [filtered]);

  // ---------------------------------------------------------- 分组对比
  const hasGroups = s.groups.length > 0;
  /** 出现在记录里的分组，按侧栏顺序，未分组最后 */
  const groupOrder = useMemo(() => {
    const used = new Set(all.map((r) => r.videoId));
    const out: string[] = [];
    for (const v of s.videoOrder) if (used.has(v.id) && !out.includes(groupOf(v.group))) out.push(groupOf(v.group));
    return out;
  }, [all, s.videoOrder]);
  const baseline = groupOrder.includes(baselineRaw) ? baselineRaw : (groupOrder.find((g) => g !== UNGROUPED) ?? "");

  const compare = useMemo(() => {
    const cell = new Map<string, { values: number[]; videos: Set<string> }>();
    const labelOrder: string[] = [];
    for (const r of filtered) {
      const l = labelOf(r.label);
      if (!labelOrder.includes(l)) labelOrder.push(l);
      const k = l + "\u0000" + groupOf(videos.get(r.videoId)!.v.group);
      if (!cell.has(k)) cell.set(k, { values: [], videos: new Set() });
      const c = cell.get(k)!;
      c.values.push(r.endMs - r.startMs);
      c.videos.add(r.videoId);
    }
    return labelOrder.map((label) => {
      const rows = groupOrder
        .map((group) => {
          const c = cell.get(label + "\u0000" + group);
          return c ? { group, videos: c.videos.size, ...(stats(c.values) as Stat) } : null;
        })
        .filter((x): x is { group: string; videos: number } & Stat => x !== null);
      const base = rows.find((r) => r.group === baseline)?.mean ?? null;
      const max = Math.max(...rows.map((r) => r.mean));
      return { label, rows, base, max };
    });
  }, [filtered, groupOrder, baseline, videos]);

  const doExport = async () => {
    if (!inTauri) {
      toast("浏览器预览不能导出，请在应用里使用", { error: true });
      return;
    }
    const path = await pickSavePath(exportName());
    if (!path) return;
    setExporting(true);
    try {
      const n = await api.exportXlsx(s.lib, isFiltered ? filtered.map((r) => r.id) : null, baseline || null, path);
      toast(`已导出 ${n} 条记录`, { action: { label: "打开", onClick: () => openFile(path).catch((e) => toast(String(e), { error: true })) } });
    } catch (e) {
      toast(String(e), { error: true });
    } finally {
      setExporting(false);
    }
  };

  const toggleSel = (id: string) =>
    setSelected((s0) => {
      const n = new Set(s0);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const allSelected = filtered.length > 0 && filtered.every((r) => selected.has(r.id));
  const selCount = filtered.filter((r) => selected.has(r.id)).length;

  return (
    <div className="page">
      <div className="page-inner">
        <div className="page-header">
          <div>
            <h1 className="page-title">记录汇总</h1>
            <div className="page-subtitle">
              共 {all.length} 条记录，来自 {new Set(all.map((r) => r.videoId)).size} 个视频
              {isFiltered && ` · 当前筛选出 ${filtered.length} 条`}
            </div>
          </div>
          <div className="header-actions">
            {selCount > 0 && (
              <button
                className="btn btn-danger"
                onClick={() => {
                  s.deleteRecords(filtered.filter((r) => selected.has(r.id)).map((r) => r.id));
                  setSelected(new Set());
                }}
              >
                <Trash2 size={15} />
                删除所选 {selCount} 条
              </button>
            )}
            <button className="btn btn-primary" disabled={!filtered.length || exporting} onClick={doExport}>
              {exporting ? <Spinner size={15} /> : <FileSpreadsheet size={16} />}
              {isFiltered ? "导出筛选结果" : "导出 Excel"}
            </button>
          </div>
        </div>

        {all.length === 0 ? (
          <div className="panel empty-records">
            <div className="state-icon">
              <Crosshair size={24} />
            </div>
            <h2>还没有记录</h2>
            <p>在「逐帧测量」里标好起点和终点，按 Enter 就会记录到这里。</p>
            <button className="btn btn-soft" onClick={() => s.setRoute("measure")}>
              去测量
            </button>
          </div>
        ) : (
          <>
            <div className="view-bar">
              <div className="seg seg-view">
                <button className={view === "label" ? "on" : ""} onClick={() => setView("label")}>
                  <Tag size={13} />
                  按标签汇总
                </button>
                <button className={view === "group" ? "on" : ""} onClick={() => setView("group")}>
                  <Layers size={13} />
                  分组对比
                </button>
              </div>
              {view === "group" && hasGroups && groupOrder.length > 1 && (
                <label className="baseline">
                  基准分组
                  <select className="select" value={baseline} onChange={(e) => setBaseline(e.target.value)}>
                    {groupOrder.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            {view === "label" ? (
              <div className="summary-grid">
                {summary.map((g) => {
                  const m = splitMs(g.mean);
                  return (
                    <button
                      key={g.label}
                      className={`summary-card ${labelFilter === g.label ? "on" : ""}`}
                      onClick={() => setLabelFilter((x) => (x === g.label ? null : g.label))}
                      title="点击只看这个标签"
                    >
                      <div className="sc-head">
                        <i style={{ background: labelColor(g.label === UNNAMED ? "" : g.label) }} />
                        <span className="sc-label">{g.label}</span>
                        <span className="sc-count">{g.count} 次</span>
                      </div>
                      <div className="sc-mean">
                        {m.int}
                        <small>{m.dec}</small>
                        <span>ms 平均</span>
                      </div>
                      <div className="sc-stats">
                        <div>
                          <span>中位数</span>
                          <b>{fmtInt(g.median)}</b>
                        </div>
                        <div>
                          <span>最小</span>
                          <b>{fmtInt(g.min)}</b>
                        </div>
                        <div>
                          <span>最大</span>
                          <b>{fmtInt(g.max)}</b>
                        </div>
                        <div>
                          <span>标准差</span>
                          <b>{fmtInt(g.stddev)}</b>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : !hasGroups ? (
              <div className="panel group-empty">
                <div className="state-icon">
                  <Layers size={22} />
                </div>
                <div>
                  <b>还没有分组</b>
                  <p>
                    在左侧视频列表里<b>右键视频 → 设置分组</b>（按住 {isMac ? "⌘" : "Ctrl"} 或 Shift 可以多选一起设置），
                    比如 10 个视频分成「优化前」「优化后」各 5 个，这里就会按分组汇总每个标签的平均、中位数等，并算出和基准分组的差值。
                  </p>
                </div>
              </div>
            ) : (
              <div className="panel table-wrap compare-wrap">
                <table className="table compare">
                  <thead>
                    <tr>
                      <th>标签 / 分组</th>
                      <th className="num">视频</th>
                      <th className="num">次数</th>
                      <th className="col-bar">平均 (ms)</th>
                      <th className="num">中位数</th>
                      <th className="num">最小</th>
                      <th className="num">最大</th>
                      <th className="num">标准差</th>
                      <th className="num">与基准差</th>
                    </tr>
                  </thead>
                  <tbody>
                    {compare.map((c) => (
                      <CompareRows key={c.label} c={c} baseline={baseline} onPickGroup={(g) => setGroupFilter((x) => (x === g ? "" : g))} groupFilter={groupFilter} />
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="filter-bar">
              <div className="search">
                <Search size={15} />
                <input placeholder="搜索视频名、标签、备注" value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
              <select className="select" value={videoFilter} onChange={(e) => setVideoFilter(e.target.value)}>
                <option value="">全部视频</option>
                {s.videoOrder
                  .filter((v) => all.some((r) => r.videoId === v.id))
                  .map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
              </select>
              {hasGroups && (
                <select className="select" value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)}>
                  <option value="">全部分组</option>
                  {groupOrder.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              )}
              <div className="label-chips">
                <button className={`label-chip ${labelFilter === null ? "on" : ""}`} onClick={() => setLabelFilter(null)}>
                  全部标签
                </button>
                {labels.map((l) => (
                  <button key={l} className={`label-chip ${labelFilter === l ? "on" : ""}`} onClick={() => setLabelFilter((x) => (x === l ? null : l))}>
                    <i style={{ background: labelColor(l === UNNAMED ? "" : l) }} />
                    {l}
                  </button>
                ))}
              </div>
            </div>

            <div className="panel table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th className="col-check">
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={() => setSelected(allSelected ? new Set() : new Set(filtered.map((r) => r.id)))}
                      />
                    </th>
                    <th>视频</th>
                    {hasGroups && <th>分组</th>}
                    <th>标签</th>
                    <th className="num">耗时 (ms)</th>
                    <th className="num">帧数</th>
                    <th className="num">起点帧</th>
                    <th className="num">终点帧</th>
                    <th>备注</th>
                    <th>记录时间</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((r) => (
                    <Row
                      key={r.id}
                      r={r}
                      videoName={videos.get(r.videoId)!.v.name}
                      group={hasGroups ? groupOf(videos.get(r.videoId)!.v.group) : null}
                      selected={selected.has(r.id)}
                      onSelect={() => toggleSel(r.id)}
                    />
                  ))}
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={hasGroups ? 11 : 10} className="table-empty">
                        没有符合条件的记录
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Row(props: { r: MeasureRecord; videoName: string; group: string | null; selected: boolean; onSelect: () => void }) {
  const s = useStore();
  const { r } = props;
  const d = r.endMs - r.startMs;
  return (
    <tr className={props.selected ? "selected" : ""}>
      <td className="col-check">
        <input type="checkbox" checked={props.selected} onChange={props.onSelect} />
      </td>
      <td className="col-video" title={props.videoName}>
        {props.videoName}
      </td>
      {props.group !== null && <td className="muted nowrap">{props.group}</td>}
      <td className="col-label">
        <i style={{ background: labelColor(r.label) }} />
        <input
          className="cell-input"
          value={r.label}
          placeholder={UNNAMED}
          onChange={(e) => s.updateRecord(r.id, { label: e.target.value })}
        />
      </td>
      <td className="num strong">{fmt1(d)}</td>
      <td className="num">{r.endFrame - r.startFrame}</td>
      <td className="num muted">{r.startFrame + 1}</td>
      <td className="num muted">{r.endFrame + 1}</td>
      <td className="col-note">
        <input className="cell-input" value={r.note} placeholder="—" onChange={(e) => s.updateRecord(r.id, { note: e.target.value })} />
      </td>
      <td className="muted nowrap">{fmtDate(r.createdAt)}</td>
      <td className="col-actions">
        <button className="icon-btn sm" title="在视频里定位" onClick={() => s.focusRecord(r)}>
          <Crosshair size={15} />
        </button>
        <button className="icon-btn sm danger" title="删除" onClick={() => s.deleteRecords([r.id])}>
          <Trash2 size={15} />
        </button>
      </td>
    </tr>
  );
}

type CompareRow = { group: string; videos: number } & Stat;

function CompareRows(props: {
  c: { label: string; rows: CompareRow[]; base: number | null; max: number };
  baseline: string;
  groupFilter: string;
  onPickGroup: (g: string) => void;
}) {
  const { c } = props;
  const color = labelColor(c.label === UNNAMED ? "" : c.label);
  return (
    <>
      <tr className="cmp-label">
        <td colSpan={9}>
          <i style={{ background: color }} />
          {c.label}
        </td>
      </tr>
      {c.rows.map((r) => {
        const isBase = r.group === props.baseline;
        const diff = c.base !== null && !isBase ? r.mean - c.base : null;
        return (
          <tr key={r.group} className={`cmp-row ${isBase ? "base" : ""} ${props.groupFilter === r.group ? "selected" : ""}`}>
            <td className="cmp-group">
              <button onClick={() => props.onPickGroup(r.group)} title="点击只看这个分组的记录">
                {r.group === UNGROUPED ? <span className="muted">{r.group}</span> : r.group}
              </button>
              {isBase && <span className="cmp-base">基准</span>}
            </td>
            <td className="num muted">{r.videos}</td>
            <td className="num muted">{r.count}</td>
            <td className="col-bar">
              <div className="cmp-bar">
                <span style={{ width: (c.max > 0 ? (r.mean / c.max) * 100 : 0) + "%", background: color }} />
                <b>{fmt1(r.mean)}</b>
              </div>
            </td>
            <td className="num">{fmt1(r.median)}</td>
            <td className="num muted">{fmt1(r.min)}</td>
            <td className="num muted">{fmt1(r.max)}</td>
            <td className="num muted">{r.count > 1 ? fmt1(r.stddev) : "—"}</td>
            <td className="num">
              {diff === null ? (
                <span className="muted">{isBase ? "—" : "无基准"}</span>
              ) : (
                <span className={`cmp-diff ${diff < 0 ? "faster" : diff > 0 ? "slower" : ""}`}>
                  {diff > 0 ? "+" : diff < 0 ? "−" : ""}
                  {fmt1(Math.abs(diff))}
                  {c.base ? <small>{(diff > 0 ? "+" : diff < 0 ? "−" : "") + Math.abs((diff / c.base) * 100).toFixed(1)}%</small> : null}
                </span>
              )}
            </td>
          </tr>
        );
      })}
    </>
  );
}
