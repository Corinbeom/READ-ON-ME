import type { ImportPreviewItem } from '../types/libraryImport';

/** 줄 번호별로 담을 ISBN. null이면 그 줄은 담지 않는다. */
export type ImportSelection = Record<number, string | null>;

export const importMaxLines = 50;

export function initialImportSelection(items: ImportPreviewItem[]): ImportSelection {
  const selection: ImportSelection = {};
  items.forEach((item, index) => {
    selection[index] = item.status === 'MATCHED' && item.match ? item.match.isbn13 : null;
  });
  return selection;
}

export function selectedImportIsbns(items: ImportPreviewItem[], selection: ImportSelection): string[] {
  const picked = new Set<string>();
  items.forEach((item, index) => {
    const isbn = selection[index];
    if (!isbn) return;
    const allowed = item.status === 'MATCHED'
      ? item.match?.isbn13 === isbn
      : item.status === 'AMBIGUOUS' && item.candidates.some(candidate => candidate.isbn13 === isbn && !candidate.inLibrary);
    if (allowed) picked.add(isbn);
  });
  return [...picked];
}

/** 실패한 한 줄만 다시 찾은 결과를 원래 자리에 끼워 넣는다. */
export function replaceImportItem(items: ImportPreviewItem[], selection: ImportSelection, index: number, next: ImportPreviewItem) {
  const nextItems = items.map((item, position) => (position === index ? next : item));
  const nextSelection = { ...selection, [index]: next.status === 'MATCHED' && next.match ? next.match.isbn13 : null };
  return { items: nextItems, selection: nextSelection };
}

export function countImportLines(text: string): number {
  return text.split(/\r?\n/).filter(line => line.trim()).length;
}
