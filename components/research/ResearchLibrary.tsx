"use client";
import { useEffect, useRef, useState, type DragEvent } from "react";
import dynamic from "next/dynamic";
import {
  breadcrumbs,
  defaults,
  type Entry,
  type ResearchNode,
  type Settings,
} from "@/lib/researchLibrary";
import { request, update, message } from "./client";
import { Dialog } from "./Dialog";
import "./research.css";
import "./workbench.css";
const Notebook = dynamic(() => import("./ResearchNotebook"), { ssr: false });
const Reader = dynamic(() => import("./ResearchReader"), {
  ssr: false,
  loading: () => <p role="status">正在打开阅读桌…</p>,
});
type Editor = {
  kind: "folder" | "rename" | "move";
  id: string | null;
  value: string;
};
function warmReader(kind: ResearchNode["kind"]) {
  if (kind === "folder") return;
  void import("./ResearchReader").catch(() => {});
  const runtime =
    kind === "pdf"
      ? import("@/lib/documentClient").then((m) => m.pdfLibrary())
      : import("docx-preview");
  void runtime.catch(() => {});
}
const dragKey = "application/x-research-node";
const compare = (a: ResearchNode, b: ResearchNode) =>
  Number(b.kind === "folder") - Number(a.kind === "folder") ||
  a.name.localeCompare(b.name, "zh-CN", { numeric: true });
export default function ResearchLibrary({ owner }: { owner: string }) {
  const [nodes, setNodes] = useState<ResearchNode[]>([]),
    [settings, setSettings] = useState(defaults);
  const [view, setView] = useState<"library" | "words">("library"),
    [folder, setFolder] = useState<string | null>(null),
    [paper, setPaper] = useState<string | null>(null);
  const [openIds, setOpenIds] = useState<string[]>([]);
  const [picker, setPicker] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");
  const [compact, setCompact] = useState(false);
  function remember(id: string | null) {
    if (id) setOpenIds((ids) => (ids.includes(id) ? ids : [...ids, id]));
  }
  function choosePaper() {
    setPickerQuery("");
    setPicker(true);
  }
  const [query, setQuery] = useState(""),
    [words, setWords] = useState<Entry[]>([]),
    [editor, setEditor] = useState<Editor | null>(null);
  const [prefs, setPrefs] = useState<Settings | null>(null),
    [askLines, setAskLines] = useState("");
  const [status, setStatus] = useState(""),
    [busy, setBusy] = useState(false),
    [ready, setReady] = useState(false),
    [over, setOver] = useState<string | null>(null);
  const files = useRef<HTMLInputElement>(null),
    lock = useRef(false);
  async function reload() {
    const data = await request<{ nodes: ResearchNode[]; settings: Settings }>(
      "/api/research",
    );
    setNodes(data.nodes);
    setSettings(data.settings);
    setReady(true);
  }
  useEffect(() => {
    const address = () => {
      const q = new URLSearchParams(location.search);
      remember(q.get("paper"));
      setPicker(false);
      setPaper(q.get("paper"));
      setFolder(q.get("folder"));
      setView(q.has("words") ? "words" : "library");
      setQuery("");
      setStatus("");
    };
    address();
    void reload().catch((e) => setStatus(message(e)));
    window.addEventListener("popstate", address);
    const verify = () => {
      if (document.visibilityState === "visible")
        void fetch("/api/research", { method: "HEAD", cache: "no-store" })
          .then((r) => {
            if ([401, 403].includes(r.status)) location.replace("/research");
          })
          .catch(() => {});
    };
    window.addEventListener("pageshow", verify);
    window.addEventListener("focus", verify);
    document.addEventListener("visibilitychange", verify);
    window.addEventListener("storage", verify);
    return () => {
      window.removeEventListener("popstate", address);
      window.removeEventListener("pageshow", verify);
      window.removeEventListener("focus", verify);
      document.removeEventListener("visibilitychange", verify);
      window.removeEventListener("storage", verify);
    };
  }, []);
  function navigate(
    nextFolder: string | null,
    nextPaper: string | null = null,
    nextView: "library" | "words" = "library",
  ) {
    remember(nextPaper);
    setPicker(false);
    setFolder(nextFolder);
    setPaper(nextPaper);
    setView(nextView);
    setQuery("");
    setStatus("");
    const q = new URLSearchParams();
    if (nextFolder) q.set("folder", nextFolder);
    if (nextPaper) q.set("paper", nextPaper);
    if (nextView === "words") q.set("words", "1");
    history.pushState(null, "", "/research" + (q.size ? "?" + q : ""));
    window.scrollTo(0, 0);
  }
  useEffect(() => {
    if (view !== "words" || paper) return;
    const c = new AbortController();
    request<Entry[]>("/api/research?words=1", undefined, c.signal)
      .then(setWords)
      .catch((e) => {
        if (!c.signal.aborted) setStatus(message(e));
      });
    return () => c.abort();
  }, [view, paper]);
  async function run(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setStatus("");
    try {
      await fn();
    } catch (e) {
      setStatus(message(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function upload(list: File[], parent: string | null) {
    if (!list.length) return;
    await run(async () => {
      const { prepareDocument } = await import("@/lib/documentClient");
      const failures: string[] = [];
      for (const [i, file] of list.entries()) {
        try {
          const progress = (s: string) =>
            setStatus(
              i + 1 + " / " + list.length + " · " + file.name + " · " + s,
            );
          let cover: string | undefined;
          const article = await prepareDocument(
            file,
            progress,
            true,
            (image) => {
              cover = image;
            },
            owner,
          );
          await update({
            op: "paper",
            id: crypto.randomUUID(),
            parent,
            name: article.title,
            article: {
              document: article.document,
              blocks: article.blocks,
              cover,
            },
          });
        } catch (e) {
          failures.push(file.name + "：" + message(e));
        }
      }
      await reload();
      setStatus(
        failures.length
          ? failures.join(" · ")
          : "已导入 " + list.length + " 篇论文。",
      );
    });
  }
  function drop(parent: string | null) {
    const key = parent ?? "root";
    return {
      onDragOver: (e: DragEvent) => {
        if (e.dataTransfer.types.some((t) => t === dragKey || t === "Files")) {
          e.preventDefault();
          e.stopPropagation();
          setOver(key);
        }
      },
      onDragLeave: () => setOver(null),
      onDrop: (e: DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setOver(null);
        if (e.dataTransfer.files.length) {
          void upload(Array.from(e.dataTransfer.files), parent);
          return;
        }
        const id = e.dataTransfer.getData(dragKey);
        if (id)
          void run(async () => {
            await update({ op: "move", id, parent });
            await reload();
          });
      },
      "data-over": over === key,
    };
  }
  const current = nodes.find((n) => n.id === paper),
    folders = nodes
      .filter((n) => n.kind === "folder")
      .sort((a, b) =>
        breadcrumbs(nodes, a.id)
          .map((n) => n.name)
          .join("/")
          .localeCompare(
            breadcrumbs(nodes, b.id)
              .map((n) => n.name)
              .join("/"),
            "zh-CN",
            { numeric: true },
          ),
      ),
    trail = breadcrumbs(nodes, folder);
  const filtered = nodes
    .filter((n) =>
      query
        ? n.name.toLocaleLowerCase().includes(query.toLocaleLowerCase())
        : n.parent === folder,
    )
    .sort(compare);
  const showSettings = () => {
    setPrefs({ ...settings });
    setAskLines(settings.questions.join("\n"));
  };
  const settingsDialog = prefs && (
    <Dialog title="阅读设置" close={() => setPrefs(null)}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            const next = {
              ...prefs,
              questions: askLines
                .split("\n")
                .map((s) => s.trim())
                .filter(Boolean),
            };
            await update({ op: "settings", settings: next });
            setSettings(next);
            setPrefs(null);
          });
        }}
      >
        <label>
          按住哪个键划词翻译
          <select
            value={prefs.shortcut}
            onChange={(e) =>
              setPrefs({
                ...prefs,
                shortcut: e.target.value as Settings["shortcut"],
              })
            }
          >
            {["Control", "Alt", "Shift", "Meta"].map((k) => (
              <option key={k} value={k}>
                {
                  {
                    Control: "Ctrl",
                    Meta: "⌘ Command",
                    Alt: "Alt / Option",
                    Shift: "Shift",
                  }[k]
                }
              </option>
            ))}
          </select>
        </label>
        <label>
          宠物的快捷问题<span>每行一个，最多 12 个</span>
          <textarea
            rows={6}
            value={askLines}
            onChange={(e) => setAskLines(e.target.value)}
          />
        </label>
        <button className="rs-primary" disabled={busy}>
          保存设置
        </button>
        {status && <p role="status">{status}</p>}
      </form>
    </Dialog>
  );
  const opened = openIds.flatMap(
    (id) => nodes.find((n) => n.id === id && n.kind !== "folder") ?? [],
  );
  useEffect(() => {
    const tab=document.querySelector<HTMLElement>(".rp-tab[data-current=true]");
    tab?.scrollIntoView({block:"nearest",inline:"nearest"});
  }, [paper, nodes]);
  function closeTab(id: string) {
    const remaining = opened.filter((n) => n.id !== id);
    setOpenIds(remaining.map((n) => n.id));
    if (paper === id) {
      const next =
        remaining[
          Math.min(
            opened.findIndex((n) => n.id === id),
            remaining.length - 1,
          )
        ];
      navigate(next?.parent ?? folder, next?.id ?? null);
    }
  }
  return (
    <>
      {opened.length > 0 && (
        <nav className="rp-tabs" aria-label="打开的论文">
          <button className="rp-library" onClick={choosePaper}>
            论文库
          </button>
          <div className="rp-tab-scroll">
            {opened.map((n) => (
              <div key={n.id} className="rp-tab" data-current={n.id === paper}>
                <button
                  aria-current={n.id === paper ? "page" : undefined}
                  title={n.name}
                  onClick={() => navigate(n.parent, n.id)}
                >
                  <b data-format={n.kind}>{n.kind === "pdf" ? "P" : "W"}</b>
                  <span>{n.name}</span>
                </button>
                <button
                  aria-label={"关闭论文 " + n.name}
                  title="关闭论文"
                  onClick={() => closeTab(n.id)}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
          <button
            aria-label="打开其他论文"
            title="打开其他论文"
            onClick={choosePaper}
          >
            ＋
          </button>
          {current && (
            <button
              className="rp-collapse"
              aria-label={compact ? "展开功能区" : "收起功能区"}
              title={compact ? "展开功能区" : "收起功能区"}
              aria-expanded={!compact}
              onClick={() => setCompact((v) => !v)}
            >
              {compact ? "⌄" : "⌃"}
            </button>
          )}
        </nav>
      )}
      {opened.map((n) => (
        <div
          key={n.id}
          className="rp-document"
          data-active={paper === n.id}
          inert={paper !== n.id}
          aria-hidden={paper !== n.id}
        >
          <Reader
            owner={owner}
            node={n}
            active={paper === n.id}
            compact={compact}
            settings={settings}
            back={choosePaper}
            settingsOpen={showSettings}
            openWords={() => navigate(n.parent, null, "words")}
          />
        </div>
      ))}
      {picker && (
        <Dialog title="打开论文" close={() => setPicker(false)}>
          <input
            className="rp-search"
            type="search"
            autoFocus
            aria-label="搜索库中的论文"
            placeholder="按论文或文件夹名称搜索"
            value={pickerQuery}
            onChange={(e) => setPickerQuery(e.target.value)}
          />
          <div className="rp-choices">
            {nodes
              .filter(
                (n) =>
                  n.kind !== "folder" &&
                  [n.name, ...breadcrumbs(nodes, n.parent).map((b) => b.name)]
                    .join(" ")
                    .toLocaleLowerCase()
                    .includes(pickerQuery.trim().toLocaleLowerCase()),
              )
              .sort(compare)
              .map((n) => (
                <button
                  key={n.id}
                  onPointerEnter={() => warmReader(n.kind)}
                  onClick={() => navigate(n.parent, n.id)}
                >
                  <span className={"rs-format " + n.kind}>
                    {n.kind === "pdf" ? "PDF" : "W"}
                  </span>
                  <span>
                    {n.name}
                    <small>
                      {breadcrumbs(nodes, n.parent)
                        .map((b) => b.name)
                        .join(" / ") || "我的论文"}
                    </small>
                  </span>
                  {openIds.includes(n.id) && <small>已打开</small>}
                </button>
              ))}
          </div>
          <button onClick={() => navigate(folder)}>
            整理论文库 / 导入论文
          </button>
        </Dialog>
      )}
      {settingsDialog}
      {!(current && paper) && (
        <main className="research-app">
          <aside className="rs-rail">
            <div className="rs-brand">
              <span className="rs-mark" aria-hidden="true">
                ▥
              </span>
              科研论文库
            </div>
            <nav aria-label="论文库">
              <button
                aria-current={
                  view === "library" && !folder ? "page" : undefined
                }
                {...drop(null)}
                onClick={() => navigate(null)}
              >
                ▤　我的论文
              </button>
              <button
                aria-current={view === "words" ? "page" : undefined}
                onClick={() => navigate(null, null, "words")}
              >
                ▧　专区生词本
              </button>
            </nav>
            <div className="rs-railhead">
              文件夹
              <button
                title="新建文件夹"
                aria-label="新建文件夹"
                onClick={() =>
                  setEditor({ kind: "folder", id: null, value: "" })
                }
              >
                ＋
              </button>
            </div>
            <nav className="rs-tree" aria-label="文件夹">
              {folders.map((n) => {
                const path = breadcrumbs(nodes, n.id);
                return (
                  <button
                    key={n.id}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData(dragKey, n.id)}
                    {...drop(n.id)}
                    title={path.map((v) => v.name).join(" / ")}
                    style={{
                      paddingLeft: 12 + Math.min(path.length - 1, 5) * 10,
                    }}
                    aria-current={folder === n.id ? "page" : undefined}
                    onClick={() => navigate(n.id)}
                  >
                    <i className="rs-folder" />
                    {n.name}
                  </button>
                );
              })}
            </nav>
            <button className="rs-settings" onClick={showSettings}>
              ⚙　阅读设置
            </button>
          </aside>
          <section
            className="rs-work"
            {...(view === "library" ? drop(folder) : {})}
          >
            <header className="rs-top">
              <div className="rs-crumb">
                <button {...drop(null)} onClick={() => navigate(null)}>
                  我的空间
                </button>
                {trail.map((n) => (
                  <span key={n.id}>
                    {" "}
                    /{" "}
                    <button {...drop(n.id)} onClick={() => navigate(n.id)}>
                      {n.name}
                    </button>
                  </span>
                ))}
              </div>
              <span className="rs-avatar" title="私人空间">
                G
              </span>
            </header>
            <div className="rs-content">
              <div className="rs-title">
                <div>
                  <h1>
                    {view === "words"
                      ? "专区生词本"
                      : (trail.at(-1)?.name ?? "我的论文")}
                  </h1>
                  <p>
                    {view === "words"
                      ? "从论文原文收藏的词句"
                      : query
                        ? "搜索整个论文库"
                        : filtered.filter((n) => n.kind !== "folder").length +
                          " 篇论文　·　" +
                          filtered.filter((n) => n.kind === "folder").length +
                          " 个文件夹"}
                  </p>
                </div>
                {view === "library" && (
                  <button
                    className="rs-primary"
                    disabled={busy || !ready}
                    onClick={() => files.current?.click()}
                  >
                    ＋ 导入论文
                  </button>
                )}
              </div>
              <input
                hidden
                ref={files}
                type="file"
                accept=".pdf,.docx"
                multiple
                onChange={(e) => {
                  void upload(Array.from(e.target.files ?? []), folder);
                  e.target.value = "";
                }}
              />
              {status && (
                <p className="rs-status" role="status">
                  {status}{" "}
                  {!ready && (
                    <button
                      onClick={() =>
                        void reload().catch((e) => setStatus(message(e)))
                      }
                    >
                      重试
                    </button>
                  )}
                </p>
              )}
              {view === "library" ? (
                <>
                  <div className="rs-actions">
                    <input
                      type="search"
                      aria-label="搜索论文和文件夹"
                      placeholder="搜索论文和文件夹"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                    <button
                      disabled={busy || !ready}
                      onClick={() =>
                        setEditor({ kind: "folder", id: null, value: "" })
                      }
                    >
                      新建文件夹
                    </button>
                  </div>
                  <div className="rs-listhead">
                    <span>名称</span>
                    <span>整理</span>
                  </div>
                  {filtered.map((n) => (
                    <div
                      className="rs-row"
                      key={n.id}
                      draggable
                      onDragStart={(e) => e.dataTransfer.setData(dragKey, n.id)}
                      {...(n.kind === "folder" ? drop(n.id) : {})}
                    >
                      <button
                        className="rs-item"
                        onPointerEnter={() => warmReader(n.kind)}
                        onFocus={() => warmReader(n.kind)}
                        onClick={() =>
                          n.kind === "folder"
                            ? navigate(n.id)
                            : navigate(n.parent, n.id)
                        }
                      >
                        {n.kind === "folder" ? (
                          <i className="rs-folder" />
                        ) : (
                          <span className={"rs-format " + n.kind}>
                            {n.kind === "pdf" ? "PDF" : "W"}
                          </span>
                        )}
                        <span>
                          {n.name}
                          {query && (
                            <small>
                              {breadcrumbs(nodes, n.parent)
                                .map((x) => x.name)
                                .join(" / ") || "我的论文"}
                            </small>
                          )}
                        </span>
                      </button>
                      <div>
                        <button
                          title="重命名"
                          onClick={() =>
                            setEditor({
                              kind: "rename",
                              id: n.id,
                              value: n.name,
                            })
                          }
                        >
                          改名
                        </button>
                        <button
                          title="移动到文件夹"
                          onClick={() =>
                            setEditor({
                              kind: "move",
                              id: n.id,
                              value: n.parent ?? "",
                            })
                          }
                        >
                          移动
                        </button>
                      </div>
                    </div>
                  ))}
                  {ready && !filtered.length && (
                    <div className="rs-empty">
                      <i className="rs-folder large" />
                      <h2>{query ? "没有匹配的项目" : "把论文拖到这里"}</h2>
                      <p>
                        {query
                          ? "试试作者名、关键词或文件夹名称。"
                          : "支持 PDF、Word (.docx)，可一次导入多篇。"}
                      </p>
                    </div>
                  )}
                  {!ready && !status && <p role="status">正在读取论文库…</p>}
                </>
              ) : (
                <Notebook
                  rows={words}
                  openPaper={(id) =>
                    navigate(nodes.find((n) => n.id === id)?.parent ?? null, id)
                  }
                />
              )}
            </div>
          </section>
          {editor && (
            <Dialog
              title={
                {
                  folder: "新建文件夹",
                  rename: "重命名",
                  move: "移动到文件夹",
                }[editor.kind]
              }
              close={() => setEditor(null)}
            >
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(async () => {
                    await update(
                      editor.kind === "move"
                        ? {
                            op: "move",
                            id: editor.id,
                            parent: editor.value || null,
                          }
                        : {
                            op: editor.kind,
                            id: editor.id ?? crypto.randomUUID(),
                            name: editor.value.trim(),
                            parent: folder,
                          },
                    );
                    await reload();
                    setEditor(null);
                  });
                }}
              >
                <label>
                  {editor.kind === "move" ? "目标位置" : "名称"}
                  {editor.kind === "move" ? (
                    <select
                      value={editor.value}
                      onChange={(e) =>
                        setEditor({ ...editor, value: e.target.value })
                      }
                    >
                      <option value="">我的论文</option>
                      {folders
                        .filter(
                          (n) =>
                            !breadcrumbs(nodes, n.id).some(
                              (p) => p.id === editor.id,
                            ),
                        )
                        .map((n) => (
                          <option key={n.id} value={n.id}>
                            {breadcrumbs(nodes, n.id)
                              .map((p) => p.name)
                              .join(" / ")}
                          </option>
                        ))}
                    </select>
                  ) : (
                    <input
                      autoFocus
                      required
                      maxLength={240}
                      value={editor.value}
                      onChange={(e) =>
                        setEditor({ ...editor, value: e.target.value })
                      }
                    />
                  )}
                </label>
                <button className="rs-primary" disabled={busy}>
                  保存
                </button>
                {status && <p role="status">{status}</p>}
              </form>
            </Dialog>
          )}
        </main>
      )}
    </>
  );
}
