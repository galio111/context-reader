// Shared by the streaming and single-response standalone dictionary.
export const dictionaryTeaching = `仅适用于拼写正确的英译中（包括变形、歧义和短语）：
核心理解：用一句具体、口语化的中文（约 15–35 字）给出能想象的画面、动作或判断标准，能解释几个常用义为什么相通。不要列译名、讲词源或写开场白。单义词直接说清什么时候用，短语整体解释。无自然共性就点出分组，如 bank 的银行和河岸分开记，不编故事。
每个义项：meaning 只写短而准的中文释义。usageNote 用“典型英文搭配 → 一句中文解释”（中文约 10–22 字），说清搭配里什么变了、为什么这样译。先给直观场景，再按联系排列，可从前一义过渡。同一词头内覆盖常用词性和不同场景，合并仅措辞不同的译法，不凑数。无关义项注明“单独记”，不要把联想当成历史演变。
例如 buzz 的核心可写“想象一阵不停的嗡嗡声，人群的议论听起来也像这样。”义项示范：“嗡嗡声”配“the buzz of bees → 蜂群振翅，声音连成一片”；“热议”配“create a buzz → 大家都在谈，像人群里响起一片嗡嗡声”。其他常用义也要覆盖。
补充板块只写有用的新信息，避免重复核心句。`;

export const dictionaryExamplesInstruction = `英译中的每个有效义项与中译英的每个候选表达都给 2–3 组不同的英中例句。第一组放在 exampleEnglish 与 exampleChinese，选最典型、仅凭英文语境也能猜出该义的句子，优先用该义项的典型搭配，如 The trailer created a buzz before the movie even opened. 另外 1–2 组放在 additionalExamples，数组元素仍使用 exampleEnglish 与 exampleChinese，展示同一个义项在不同情境中的用法。英文尽量 6–12 词，包含目标英文或自然变形。中文自然意译，与英文逐句对应。拼错的词不生成例句。`;
