"use client";
import { useState, type ReactNode } from "react";
import type { ResearchNode } from "@/lib/researchLibrary";
export type Mode = "read" | "translate" | "underline" | "note";
const paths = {
  library: "M3 6h7l2 2h9v12H3z M3 6V4h7l2 2h7v2",
  page: "M5 3h11l3 3v15H5z M8 10h8 M8 13h8 M8 16h5",
  select: "m5 3 13 10-6 1-3 6z",
  translate:
    "M3 5h11 M8 2v3 M5 7c2 5 4 7 8 9 M12 6c-1 5-4 9-9 11 M13 21l4-11 4 11 M15 17h5",
  underline: "M6 3v7a5 5 0 0 0 10 0V3 M4 20h15",
  note: "M3 4h17v11h-8l-5 5v-5H3z M7 8h9 M7 11h6",
  notes: "M6 3h13v17H6z M3 7h5 M3 12h5 M3 17h5 M10 8h6 M10 12h6",
  rail: "M2 4h20v16H2z M9 4v16 M4.5 8H7 M4.5 12H7",
  book: "M3 4c4-1 6 0 9 2 3-2 6-3 9-2v15c-3-1-6 0-9 2-3-2-6-3-9-2z M12 6v15",
  settings:
    "M3 6h7m4 0h7 M3 12h12m4 0h2 M3 18h2m4 0h12 M10 3v6 M15 9v6 M6 15v6",
  chat: "M3 4h18v12H10l-5 4v-4H3z M7 9h1 M11 9h1 M15 9h1",
  download: "M12 2v12m-5-5 5 5 5-5 M4 15v5h16v-5",
  expand: "M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5",
};
type Icon = keyof typeof paths;
function Symbol({ name }: { name: Icon }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.55"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
function Tool({
  icon,
  label,
  pressed,
  run,
}: {
  icon: Icon;
  label: string;
  pressed?: boolean;
  run: () => void;
}) {
  return (
    <button
      className={"wp-tool wp-icon-" + icon}
      aria-pressed={pressed}
      onClick={run}
    >
      <Symbol name={icon} />
      <span>{label}</span>
    </button>
  );
}
function Group({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="wp-group">
      <div>{children}</div>
      <small>{name}</small>
    </div>
  );
}
export function ResearchRibbon({
  node,
  mode,
  change,
  rail,
  toggleRail,
  back,
  settings,
  words,
  notes,
  chat,
  focus,
  toggleFocus,
  source,
}: {
  node: ResearchNode;
  mode: Mode;
  change: (m: Mode) => void;
  rail: boolean;
  toggleRail: () => void;
  back: () => void;
  settings: () => void;
  words: () => void;
  notes: () => void;
  chat: () => void;
  focus: boolean;
  toggleFocus: () => void;
  source?: ResearchNode["document"];
}) {
  const [tab, setTab] = useState("开始");
  const basic = tab === "开始",
    review = tab === "批注",
    view = tab === "视图",
    file = tab === "文件";
  return (
    <header className="wp-head">
      <div className="wp-tabs">
        <button onClick={back} className="wp-home" aria-label="返回论文库">
          <Symbol name="library" />
          论文库
        </button>
        <div className="wp-document">
          <b data-kind={node.kind}>{node.kind === "pdf" ? "P" : "W"}</b>
          <h1 title={node.name}>{node.name}</h1>
          <button onClick={back} aria-label="关闭论文">
            ×
          </button>
        </div>
      </div>
      <nav className="wp-menu" aria-label="文档功能区">
        {["文件", "开始", "批注", "视图"].map((t) => (
          <button key={t} aria-pressed={t === tab} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
        <button className="wp-ai-menu" onClick={chat}>
          <Symbol name="chat" />
          论文 AI
        </button>
        <button className="wp-focus" onClick={toggleFocus}>
          {focus ? "展开功能区" : "收起功能区"}
        </button>
      </nav>
      {!focus && (
        <div className="wp-ribbon">
          {(file || basic) && (
            <Group name="文件">
              <Tool icon="library" label="论文库" run={back} />
              {source && (
                <a
                  className="wp-tool"
                  href={`/api/research/files/${source.id}?format=${source.format}`}
                  download={source.name}
                >
                  <Symbol name="download" />
                  <span>下载原件</span>
                </a>
              )}
            </Group>
          )}
          {basic && (
            <Group name="阅读">
              <Tool
                icon="select"
                label="选择文本"
                pressed={mode === "read"}
                run={() => change("read")}
              />
              <Tool
                icon="translate"
                label="划词翻译"
                pressed={mode === "translate"}
                run={() => change("translate")}
              />
              <Tool icon="book" label="生词本" run={words} />
            </Group>
          )}
          {(basic || review) && (
            <Group name="批注">
              <Tool
                icon="underline"
                label="下划线"
                pressed={mode === "underline"}
                run={() => change("underline")}
              />
              <Tool
                icon="note"
                label="文字批注"
                pressed={mode === "note"}
                run={() => change("note")}
              />
              <Tool icon="notes" label="全部批注" run={notes} />
            </Group>
          )}
          {(basic || view) && (
            <Group name="视图">
              <Tool
                icon="rail"
                label="页面导航"
                pressed={rail}
                run={toggleRail}
              />
              <Tool icon="settings" label="阅读设置" run={settings} />
            </Group>
          )}
          {file && (
            <Group name="资料">
              <Tool icon="book" label="专区生词本" run={words} />
              <Tool icon="settings" label="阅读设置" run={settings} />
            </Group>
          )}
          {(view || review) && (
            <Group name="阅读">
              <Tool
                icon="select"
                label="普通阅读"
                pressed={mode === "read"}
                run={() => change("read")}
              />
              <Tool icon="chat" label="论文问答" run={chat} />
            </Group>
          )}
        </div>
      )}
    </header>
  );
}
