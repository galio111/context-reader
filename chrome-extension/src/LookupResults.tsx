import { ExtensionQuestion } from "./question";
import { ExplanationPanel } from "@/components/ExplanationPanel";
import { PronunciationButtons } from "@/components/PronunciationButtons";
import { LoadingStatus } from "@/components/LoadingStatus";
import type { WordContext, WordExplanation } from "@/types/reader";
import type { DictionaryResult } from "@/types/dictionary";
import { extensionSelectionMode } from "@/lib/browserExtensionSelection";
type Props = {
  context: WordContext | null;
  explanation: WordExplanation | null;
  dictionary: DictionaryResult | null;
  streamText: string;
  error: string;
  translation: string;
  loading: boolean;
  saved: boolean;
  saving: boolean;
  retrySave: boolean;
  save: () => void;
  regenerate: () => void;
  setError: (message: string) => void;
  webSearch?: boolean;
};
export function LookupResults({ context, explanation, dictionary, streamText, error, translation,
  loading, saved, saving, retrySave, save, regenerate, setError, webSearch = true }: Props) {
  const translating = Boolean(context && extensionSelectionMode(context.word) === "translation");
  return <>
    {error && <div role="alert" className="error">{error}{context && <button onClick={() => retrySave ? save() : regenerate()}>{retrySave ? "重试保存" : "重试查询"}</button>}</div>}
    {translating ? <section className="sentence-translation" aria-label="句子翻译"><header><h2>句子翻译</h2><button className="regenerate" aria-label="重新翻译所选内容" disabled={loading} onClick={() => regenerate()}>↻</button></header>{loading ? <LoadingStatus>正在翻译所选内容…</LoadingStatus> : translation && <p className="translation-result">{translation}</p>}<details className="translation-original"><summary>所选原文</summary><p>{context?.word}</p></details>{translation && <div className="sentence-actions"><button type="button" className="copy-translation" disabled={saving || saved} onClick={save}>{saved ? "已收藏到好句" : saving ? "正在收藏…" : "收藏到好句"}</button><button className="copy-translation" onClick={async () => { try { await navigator.clipboard.writeText(translation); } catch { setError("复制失败，请检查浏览器剪贴板权限。"); } }}>复制译文</button></div>}</section>
      : context?.sentence ? <div className="explanation"><ExplanationPanel hideQuestion explanation={explanation} streamText={streamText} streaming={loading} selectedContext={context} loading={loading} error="" isInVocabulary={saved} savingToVocabulary={saving} vocabularyMatchNotice={saving ? "正在保存…" : saved ? "已加入生词本。" : ""} onAddToVocabulary={save} onRegenerate={regenerate} /></div>
      : <div className="dictionary"><p className="hint">未取得完整原句，当前显示词典释义。</p>{loading && <p role="status">正在查询…</p>}{dictionary && <><h2>{dictionary.query}</h2><p>{dictionary.phonetic}</p><PronunciationButtons text={dictionary.query} />{dictionary.senses.map((sense, i) => <section key={i}><h3>{sense.partOfSpeech}</h3><p>{sense.meaning}</p><p>{sense.usageNote}</p><blockquote>{sense.exampleEnglish}<br />{sense.exampleChinese}</blockquote></section>)}<p>{dictionary.usageGuide}</p><button className="save" disabled={saved || saving || dictionary.inputStatus === "misspelled"} onClick={save}>{saved ? "已加入生词本" : saving ? "正在保存…" : "加入生词本"}</button></>}</div>}
    {context && <ExtensionQuestion webSearch={webSearch} key={`${context.word}\n${context.sentence}`} context={context} />}
    {!translating && context?.sentence && <details className="source"><summary>查看取到的原句</summary><p>{context.sentence}</p></details>}
  </>;
}
