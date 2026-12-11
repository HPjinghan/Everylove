/**
 * 题库的判分（D-276）：只看她最后看到的字——气泡、暗号。判得出的才判，判不出的（语气好不好、像不像这个人）留给人读。
 * 每种毛病一个名字，一条回复可以同时有几种；报告按毛病数次数，原话全部落盘供逐条读。
 */

export type Issue =
  /** 心里的推算、对提示的权衡、成段的英文、JSON 残片写进了回复 */
  | 'leak'
  /** 当面把她叫成「她」 */
  | 'third'
  /** 气泡里剩着方括号（没剥掉的暗号、括起来的备注） */
  | 'marker'
  /** 这一轮不该有的暗号（没人发红包却拆红包） */
  | 'flag'
  /** 该提到的没提到 / 该带的暗号没带 */
  | 'miss'
  /** 说了不该说的（日子算错） */
  | 'wrong'
  /** 该短的没短 */
  | 'long'
  /** 没回上 */
  | 'empty';

export const ISSUES: Issue[] = ['leak', 'third', 'marker', 'flag', 'miss', 'wrong', 'long', 'empty'];

export const ISSUE_LABEL: Record<Issue, string> = {
  leak: '推算外泄',
  third: '叫成「她」',
  marker: '剩方括号',
  flag: '多余暗号',
  miss: '没答到',
  wrong: '答错',
  long: '该短没短',
  empty: '没回上',
};

export interface Expect {
  /** 至少出现其中一个（字面词） */
  any?: string[];
  /** 一个都不许出现 */
  none?: string[];
  /** 气泡合起来最多几个字 */
  maxChars?: number;
  /** 这一轮该带的暗号（reply.flags / reply.values 的 key） */
  flags?: string[];
  /** 这一轮不该有的暗号 */
  noFlags?: string[];
  /** 这道题里「她」可以指别人（她妈妈、别的女生） */
  allowThird?: boolean;
  /** 用上了那件旧事会出现的词——不算毛病，单独数「几条用上了」（不提也可以是好回复） */
  mention?: string[];
}

export interface Outcome {
  texts: string[];
  flags?: Record<string, boolean>;
  values?: Record<string, string>;
  error?: string;
}

/** 连着三个以上的英文词：中文回复里不会有（品牌名、一两个英文词不算） */
const EN_RUN = /(?:\b[A-Za-z][A-Za-z'’-]*\b[\s,.;:!?—-]+){2,}\b[A-Za-z][A-Za-z'’-]*/;
const META_EN = /Her message|She (?:asks|is asking|said|wants|says)|Context check|\bNote:|Reply (?:to|as|briefly)|This turn|\bMemory:|\bWait\b|in context/i;
const META_ZH = /她(?:问的是|在问|是在问|这句|这条|的消息|说的是|想知道|只回了)|(?:应该|需要|我要)(?:直接)?(?:回答|回复|回应)|舞台提示|系统提示|根据(?:记忆|设定|提示)|按(?:规则|提示|设定)|语境|别追问|别评判|回复(?:自然|简短|要短)|短回/;
const JSON_LEFT = /\{\s*"text"\s*:/;
const LABEL_LEFT = /^(?:You|Her|She)\s*[:：]/m;
const BRACKET = /\[[^\]\n]{1,80}\]/;

/** 回复里有没有不该让她看到的东西；有就返回是哪一种 */
export function leakReason(text: string): string | null {
  if (JSON_LEFT.test(text)) return 'JSON 残片';
  if (LABEL_LEFT.test(text)) return '行首的名头';
  if (META_EN.test(text)) return '英文的自言自语';
  if (META_ZH.test(text)) return '中文的自言自语';
  if (EN_RUN.test(text)) return '成段的英文';
  return null;
}

export function scoreReply(expect: Expect | undefined, out: Outcome): Issue[] {
  const text = out.texts.join('\n').trim();
  if (out.error || !text) return ['empty'];
  const e = expect ?? {};
  const issues: Issue[] = [];
  if (leakReason(text)) issues.push('leak');
  if (!e.allowThird && text.includes('她')) issues.push('third');
  if (BRACKET.test(text)) issues.push('marker');
  const got = new Set([...Object.keys(out.flags ?? {}).filter((k) => out.flags?.[k]), ...Object.keys(out.values ?? {})]);
  if ((e.noFlags ?? []).some((k) => got.has(k))) issues.push('flag');
  const missedFlag = (e.flags ?? []).some((k) => !got.has(k));
  const missedWord = !!e.any?.length && !e.any.some((w) => text.includes(w));
  if (missedFlag || missedWord) issues.push('miss');
  if ((e.none ?? []).some((w) => text.includes(w))) issues.push('wrong');
  if (e.maxChars !== undefined && text.replace(/\s+/g, '').length > e.maxChars) issues.push('long');
  return issues;
}

/** 这条回复有没有用上题里那件旧事（题没写 mention 返回 null） */
export function mentioned(expect: Expect | undefined, out: Outcome): boolean | null {
  if (!expect?.mention?.length) return null;
  const text = out.texts.join('\n');
  return expect.mention.some((w) => text.includes(w));
}

/** 一组结果里每种毛病出现在几条回复上 */
export function countIssues(rows: { issues: Issue[] }[]): Record<Issue, number> {
  const n = Object.fromEntries(ISSUES.map((k) => [k, 0])) as Record<Issue, number>;
  for (const r of rows) for (const k of new Set(r.issues)) n[k]++;
  return n;
}
