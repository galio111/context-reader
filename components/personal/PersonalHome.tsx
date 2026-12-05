"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAccount } from "@/components/AccountProvider";
import { BookLetterField } from "@/components/BookLetterField";
import { PillNavAction } from "@/components/PillNavAction";
import shared from "./Personal.module.css";
import styles from "./PersonalHome.module.css";

import { personalSections } from "@/lib/personalSections";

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
          {personalSections.map(({ href, title, note, style }) => (
            <Link prefetch={true} className={`${styles.tile} ${styles[style]}`} href={href} key={href}>
              <span className={styles.motif} aria-hidden="true">{Array.from({length: href === "/health" ? 7 : 3}, (_, i) => <i key={i} />)}</span>
              <div className={styles.copy}>
                <strong>{title}</strong>
                <span>{note}</span>
              </div>
              <span className={styles.arrow} aria-hidden="true">↗</span>
            </Link>
          ))}
        </nav>
        <footer className={styles.footer}>
          <Link href="/connections">Dots 数据连接 <span aria-hidden="true">↗</span></Link>
          {message && <span role="alert">{message}</span>}
        </footer>
      </div>
    </main>
  );
}
