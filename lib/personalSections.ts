/** A new section must declare its read-only Dot groups. Sensitive health access uses an explicit grant. */
export const personalSections = [
  {href:"/english",title:"英语阅读",note:"读文章 · 划词翻译",style:"reading",groups:["articles","lookups","explanations","dictionary","dictionaryEvents","readingDays","readingState","articleNotes","documentQuestions"]},
  {href:"/study",title:"背单词",note:"生词本 · 今日复习",style:"study",groups:["words","reviews"]},
  {href:"/research",title:"论文专区",note:"文献与批注",style:"research",groups:["papers","paperNotes"]},
  {href:"/todo",title:"待办专区",note:"清单与日程",style:"todo",groups:["tasks","completions","events","today_overview","upcoming_tasks","overdue_tasks","project_progress","habit_summary","weekly_review","workload_forecast","wishes","ideas","task_history"]},
  {href:"/health",title:"健康数据",note:"睡眠 · 活动与运动",style:"health",groups:["sleep","wellness","workouts"]},
  {href:"/journal",title:"日记专区",note:"每日随笔 · 微信日记",style:"journal",groups:["diary"]},
  {href:"/experiment",title:"实验日志",note:"实验记录 · 全文检索",style:"experiment",groups:["experiment"]},
] as const;
