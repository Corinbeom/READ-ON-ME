export type ImportStatus = 'MATCHED' | 'AMBIGUOUS' | 'NOT_FOUND' | 'ALREADY_IN_LIBRARY' | 'LOOKUP_FAILED';

export type ImportBook = {
  isbn13: string;
  title: string;
  authors: string[];
  thumbnail: string | null;
  publisher: string | null;
  inLibrary: boolean;
};

export type ImportPreviewItem = {
  line: string;
  status: ImportStatus;
  match: ImportBook | null;
  candidates: ImportBook[];
};

export type ImportPreview = {
  items: ImportPreviewItem[];
  summary: {
    total: number;
    matched: number;
    ambiguous: number;
    notFound: number;
    alreadyInLibrary: number;
    failed: number;
    droppedDuplicates: number;
    droppedEmpty: number;
  };
};

export type ImportCommitResult = { added: number; skipped: number; invalid: number };

type ApiEnvelope<T> = { success: boolean; message: string; data: T };
export type ImportPreviewResponse = ApiEnvelope<ImportPreview>;
export type ImportCommitResponse = ApiEnvelope<ImportCommitResult>;
