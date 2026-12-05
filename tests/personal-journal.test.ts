import test from "node:test";
import assert from "node:assert/strict";
import {dayText,emptyDay,validJournalEdit} from "../lib/personalJournal";
import {personalSections} from "../lib/personalSections";
import {personalRoute,safeReturnPath} from "../lib/personalRoutes";
test("online corrections survive incoming ClawBot revisions and Dot reads current text",()=>{
 const doc=emptyDay("2026-12-05");doc.blocks=[{id:"a",kind:"text",p:0,text:"original"},{id:"c",kind:"text",p:1,text:"new entry"},{id:"d",kind:"image",p:2,file:"private"}];
 doc.edits={a:"changed",former:"retained online"};doc.note="written on web";
 assert.equal(dayText(doc),"changed\nnew entry\nretained online\nwritten on web");
});
test("writing validates calendar dates and revision; both file and workspace are private",()=>{
 assert.ok(validJournalEdit(emptyDay("2024-02-29")));assert.ok(!validJournalEdit(emptyDay("2026-02-29")));
 assert.ok(!validJournalEdit({...emptyDay("2026-12-01"),revision:-1}));
 assert.equal(personalRoute("/api/personal/journal/file/test","GET"),"owner");assert.equal(safeReturnPath("/journal?day=2026-12-05"),"/journal?day=2026-12-05");
 assert.ok(personalSections.every(s=>s.groups.length));assert.ok(personalSections.find(s=>s.href==="/journal")?.groups.includes("diary"));
});
