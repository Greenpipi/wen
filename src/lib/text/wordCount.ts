/** 中英文混排字数：CJK 逐字计数，拉丁字母按单词计数 */
export function countWords(text: string): number {
  if (!text) return 0;
  const plain = text
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&[a-z]+;/g, ' ');
  const cjk = plain.match(/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g)?.length ?? 0;
  const latin = plain.match(/[A-Za-z0-9]+(?:['’.-][A-Za-z0-9]+)*/g)?.length ?? 0;
  return cjk + latin;
}

export function readingMinutes(wordCount: number): number {
  return Math.max(1, Math.round(wordCount / 400));
}
