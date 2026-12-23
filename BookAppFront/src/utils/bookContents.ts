export interface ContentsEntry {
  title: string;
  page: number | null;
  level: 'heading' | 'item' | 'sub';
  /** 원문에 빈 줄이 있던 자리. */
  gap: boolean;
}

const bullet = /^[ㆍ·•‧∙▪-]\s*/;
const heading = /^(제\s*\d+\s*[부편권]|\d+\s*부(?=\s|[.:]|$)|(part|파트)\s*[\divx]+|\[[^\]]+\]$)/i;
const markedPage = /^(.*?)[\s\-_.…·]*?(?:\s|-)(?:p\.?\s*)?(\d{1,4})\s*(?:쪽|페이지)$/i;
const trailingNumber = /^(.*\S)\s+(\d{1,4})$/;

/** "제1장 1", "제2장 2"처럼 번호로 끝나는 제목을 쪽 번호로 잘못 읽지 않도록, 대부분의 줄이 쪽수답게 커질 때만 믿는다. */
function endsWithPages(titles: string[]) {
  const pages = titles.map(title => trailingNumber.exec(title)?.[2]).filter(page => page !== undefined).map(Number);
  return pages.length >= 2 && pages.length >= titles.length / 2
    && pages.every((page, index) => index === 0 || page >= pages[index - 1])
    && pages[pages.length - 1] - pages[0] >= pages.length * 2;
}

/** 예스24 목차는 책마다 적는 방식이 달라, 확실한 표시만 나누고 나머지는 원문 그대로 한 줄로 둔다. */
export function parseContents(contents: string): ContentsEntry[] {
  const lines = contents.split('\n').map(line => line.replace(/\s+/g, ' ').trim());
  const plainPages = endsWithPages(lines.filter(Boolean));
  const entries: ContentsEntry[] = [];
  let gap = false;
  for (const line of lines) {
    if (!line) { gap = entries.length > 0; continue; }
    const sub = bullet.test(line);
    const text = sub ? line.replace(bullet, '') : line;
    const found = markedPage.exec(text) ?? (plainPages ? trailingNumber.exec(text) : null);
    const title = found?.[1].trim() || text;
    const previous = entries[entries.length - 1];
    if (sub && !gap && previous?.level === 'item') previous.level = 'heading';
    entries.push({
      title,
      page: found && title !== text ? Number(found[2]) : null,
      level: sub ? 'sub' : heading.test(title) ? 'heading' : 'item',
      // 큰 제목 바로 아래의 빈 줄은 제목과 내용을 떼어 놓으므로 버린다.
      gap: gap && previous.level !== 'heading',
    });
    gap = false;
  }
  return entries;
}
