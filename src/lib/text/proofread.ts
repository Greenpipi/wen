export type ProofreadSeverity = 'error' | 'warn' | 'info';

export interface ProofreadIssue {
  id: string;
  start: number;
  end: number;
  excerpt: string;
  message: string;
  suggestion: string;
  severity: ProofreadSeverity;
}

interface RawRule {
  pattern: RegExp;
  message: string;
  suggestion: string;
  severity: ProofreadSeverity;
  replace?: (match: string) => string;
}

const RULES: RawRule[] = [
  { pattern: /\.\.\./g, message: '省略号请使用中文全角「……」', suggestion: '……', severity: 'error' },
  { pattern: /。。。/g, message: '省略号重复，建议改为「……」', suggestion: '……', severity: 'error' },
  { pattern: /，，/g, message: '连续逗号', suggestion: '，', severity: 'error' },
  { pattern: /。。/g, message: '连续句号', suggestion: '。', severity: 'error' },
  { pattern: /、、/g, message: '连续顿号', suggestion: '、', severity: 'error' },
  { pattern: /--/g, message: '中文破折号应使用「——」', suggestion: '——', severity: 'error' },
  { pattern: /以经/g, message: '应为「已经」', suggestion: '已经', severity: 'error' },
  { pattern: /因该/g, message: '应为「应该」', suggestion: '应该', severity: 'error' },
  { pattern: /做为/g, message: '应为「作为」', suggestion: '作为', severity: 'error' },
  { pattern: /既使/g, message: '应为「即使」', suggestion: '即使', severity: 'error' },
  { pattern: /按装/g, message: '应为「安装」', suggestion: '安装', severity: 'error' },
  { pattern: /截止目前/g, message: '应为「截至目前」', suggestion: '截至目前', severity: 'error' },
  { pattern: /截止到/g, message: '应为「截至」', suggestion: '截至', severity: 'error' },
  { pattern: /大约[^，。！？]{0,18}?左右/g, message: '「大约」与「左右」语义重复', suggestion: '保留其一', severity: 'warn' },
  { pattern: /超过[^，。！？]{0,18}?以上/g, message: '「超过」与「以上」语义重复', suggestion: '保留其一', severity: 'warn' },
  { pattern: /原因是[^。]{0,30}?造成的/g, message: '「原因是……造成的」句式杂糅', suggestion: '改为「原因是……」或「……造成的」', severity: 'warn' },
  { pattern: /通过[^。]{0,30}?使/g, message: '「通过……使……」缺少主语', suggestion: '删去「通过」或「使」', severity: 'warn' },
  { pattern: /由于[^。]{0,30}?导致/g, message: '「由于……导致」句式杂糅', suggestion: '改为「由于……」或「……导致」', severity: 'warn' },
  { pattern: /唯一[^。]{0,12}?之一/g, message: '「唯一」与「之一」矛盾', suggestion: '删去其一', severity: 'warn' },
  { pattern: /避免不/g, message: '「避免不」双重否定，语义相反', suggestion: '删去「不」', severity: 'warn' },
  { pattern: /切忌不要/g, message: '「切忌不要」双重否定', suggestion: '改为「切忌」', severity: 'warn' },
  { pattern: /难免不/g, message: '「难免不」易生歧义', suggestion: '改为「难免会」', severity: 'warn' },
];

const ASCII_PUNCT: { pattern: RegExp; suggestion: string }[] = [
  { pattern: /([\u4e00-\u9fff]),(?=[\u4e00-\u9fff])/g, suggestion: '，' },
  { pattern: /([\u4e00-\u9fff])\.(?=[\u4e00-\u9fff])/g, suggestion: '。' },
  { pattern: /([\u4e00-\u9fff])\?(?=[\u4e00-\u9fff])/g, suggestion: '？' },
  { pattern: /([\u4e00-\u9fff])!(?=[\u4e00-\u9fff])/g, suggestion: '！' },
  { pattern: /([\u4e00-\u9fff]);(?=[\u4e00-\u9fff])/g, suggestion: '；' },
  { pattern: /([\u4e00-\u9fff]):(?=[\u4e00-\u9fff])/g, suggestion: '：' },
];

/**
 * 规则校对：只做确定性与低歧义检查，返回可定位的问题列表。
 * 不修改正文，由作者逐条确认。
 */
export function proofread(text: string): ProofreadIssue[] {
  if (!text.trim()) return [];
  const issues: ProofreadIssue[] = [];
  const occupied: [number, number][] = [];

  const push = (start: number, end: number, message: string, suggestion: string, severity: ProofreadSeverity) => {
    if (occupied.some(([s, e]) => start < e && end > s)) return;
    occupied.push([start, end]);
    issues.push({
      id: `${start}-${end}-${issues.length}`,
      start,
      end,
      excerpt: text.slice(Math.max(0, start - 8), Math.min(text.length, end + 8)),
      message,
      suggestion,
      severity,
    });
  };

  for (const rule of RULES) {
    rule.pattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = rule.pattern.exec(text))) {
      push(match.index, match.index + match[0].length, rule.message, rule.suggestion, rule.severity);
      if (match[0].length === 0) rule.pattern.lastIndex += 1;
    }
  }

  for (const rule of ASCII_PUNCT) {
    rule.pattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = rule.pattern.exec(text))) {
      const charIndex = match.index + 1;
      push(charIndex, charIndex + 1, '中文语境下建议使用全角标点', rule.suggestion, 'error');
      if (match[0].length === 0) rule.pattern.lastIndex += 1;
    }
  }

  // 相邻重复字（两个相同汉字连续出现，排除常见叠词）
  const repeat = /([\u4e00-\u9fff])\1/g;
  let match: RegExpExecArray | null;
  while ((match = repeat.exec(text))) {
    push(match.index, match.index + 2, `相邻重复字「${match[0]}」，请确认是否为笔误`, '检查', 'info');
  }

  return issues.sort((a, b) => a.start - b.start);
}

export function readingMinutes(wordCount: number): number {
  return Math.max(1, Math.round(wordCount / 400));
}
