"use client";
import { useEffect, useState } from "react";
import { useAccount } from "@/components/AccountProvider";
import { PillNavAction } from "@/components/PillNavAction";
import { BookLetterField } from "@/components/BookLetterField";
import s from "./Personal.module.css";
const sections = [
  ["/english","英语阅读","文章与划词翻译"], ["/study","背单词","生词本与今日复习"],
  ["/research","论文专区","文献与批注"], ["/todo","待办专区","清单与日程"], ["/health","健康数据","睡眠记录"],
];
export function PersonalHome() {
  const {logout} = useAccount();
  const [message,setMessage] = useState("");
  const [letters,setLetters] = useState(false);
  useEffect(() => {
    try { setLetters(JSON.parse(localStorage.getItem("context-reader-home-ui-v1") || "{}").letterMotionEnabled !== false); } catch {}
  }, []);
  async function lock() {
    try { await logout(); location.replace("/login"); } catch { setMessage("退出未完成，请重试。"); }
  }
  return <main className={s.page}><BookLetterField paused={!letters}/><div className={s.inner}>
    <header className={s.bar}><span className={s.wordmark}>Context Reader</span><PillNavAction className={s.pill} label="退出" onClick={lock}/></header>
    <section className={s.index}><h1>我的空间</h1><nav aria-label="个人专区">{sections.map(([href,title,note])=>
    <a className={s.row} href={href} key={href}><strong>{title}</strong><span>{note}</span><i aria-hidden="true">↗</i></a>)}</nav></section>
    <footer className={s.foot}><a href="/connections">Dots 数据连接</a>{message && <span role="alert">{message}</span>}</footer></div></main>;
}
