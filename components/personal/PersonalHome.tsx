"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { useAccount } from "@/components/AccountProvider";
import { BookLetterField } from "@/components/BookLetterField";
import { PillNavAction } from "@/components/PillNavAction";
import reading from "./art/reading.webp";
import study from "./art/study.webp";
import research from "./art/research.webp";
import todo from "./art/todo.webp";
import sleep from "./art/sleep.webp";
import shared from "./Personal.module.css";
import styles from "./PersonalHome.module.css";

const sections = [
  { href: "/english", title: "英语阅读", note: "读文章 · 划词翻译", art: reading, style: styles.reading },
  { href: "/study", title: "背单词", note: "生词本 · 今日复习", art: study, style: styles.study },
  { href: "/research", title: "论文专区", note: "文献与批注", art: research, style: styles.research },
  { href: "/todo", title: "待办专区", note: "清单与日程", art: todo, style: styles.todo },
  { href: "/health", title: "健康数据", note: "睡眠记录", art: sleep, style: styles.health },
];

export function PersonalHome() {
  const { logout } = useAccount();
  const [message, setMessage] = useState("");
  const [letters, setLetters] = useState(false);

  useEffect(() => {
    try {
      const options = JSON.parse(localStorage.getItem("context-reader-home-ui-v1") || "{}");
      setLetters(options.letterMotionEnabled !== false);
    } catch {}
  }, []);

  async function lock() {
    try {
      await logout();
      location.replace("/login");
    } catch {
      setMessage("退出未完成，请重试。");
    }
  }

  return (
    <main className={`${shared.page} ${styles.home}`}>
      <BookLetterField paused={!letters} />
      <div className={styles.inner}>
        <header className={styles.bar}>
          <span className={styles.brand}>Context Reader</span>
          <PillNavAction className={styles.pill} label="退出" onClick={lock} />
        </header>
        <h1 className={styles.title}>我的空间</h1>
        <nav className={styles.tiles} aria-label="个人专区">
          {sections.map(({ href, title, note, art, style }) => (
            <a className={`${styles.tile} ${style}`} href={href} key={href}>
              <Image className={styles.art} src={art} alt="" unoptimized loading="eager" draggable={false} />
              <div className={styles.copy}>
                <strong>{title}</strong>
                <span>{note}</span>
              </div>
              <span className={styles.arrow} aria-hidden="true">↗</span>
            </a>
          ))}
        </nav>
        <footer className={styles.footer}>
          <a href="/connections">Dots 数据连接 <span aria-hidden="true">↗</span></a>
          {message && <span role="alert">{message}</span>}
        </footer>
      </div>
    </main>
  );
}
