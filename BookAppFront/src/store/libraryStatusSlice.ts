import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { bookApi } from '../services/api';
import { ReadingStatus } from '../types/readingStatus';
import type { UserLibrary } from '../utils/libraryOverview';
import type { ImportCommitResult, ImportPreview } from '../types/libraryImport';

export const readingStatusLabels: Record<ReadingStatus, string> = {
  [ReadingStatus.TO_READ]: '읽고 싶어요',
  [ReadingStatus.READING]: '읽는 중',
  [ReadingStatus.COMPLETED]: '완독',
};
export type LibraryStatusTarget = { userId: number; bookId: number };
export type LibraryStatusEntry = {
  status: ReadingStatus | null;
  currentPage: number | null;
  loaded: boolean;
  loading: boolean;
  saving: boolean;
  saved: boolean;
  requestedStatus: ReadingStatus | null;
  error: 'load' | 'save' | 'remove' | null;
  requestId?: string;
};
export const emptyLibraryStatus: LibraryStatusEntry = {
  status: null, currentPage: null, loaded: false, loading: false, saving: false, saved: false, requestedStatus: null, error: null,
};
type LibraryStatusState = { entries: Record<string, LibraryStatusEntry>; revision: number };
type StateView = {
  auth: { isAuthenticated: boolean; user: { id: number } | null };
  libraryStatus: LibraryStatusState;
};
const initialState: LibraryStatusState = { entries: {}, revision: 0 };
export const libraryStatusKey = ({ userId, bookId }: LibraryStatusTarget) => `${userId}:${bookId}`;
const isCurrentUser = (state: StateView, target: LibraryStatusTarget) =>
  state.auth.isAuthenticated && state.auth.user?.id === target.userId;

export const fetchLibraryStatus = createAsyncThunk<Pick<LibraryStatusEntry, 'status' | 'currentPage'>, LibraryStatusTarget, { state: StateView }>(
  'libraryStatus/fetch',
  async ({ bookId }) => {
    const { data } = await bookApi.getUserLibrary({ handleErrorLocally: true });
    if (![data?.toReadBooks, data?.readingBooks, data?.completedBooks].every(Array.isArray)) throw new Error('Invalid library response');
    const library = data as UserLibrary;
    const has = (books: { id: number }[]) => books.some((book) => book.id === bookId);
    const status = has(library.toReadBooks) ? ReadingStatus.TO_READ : has(library.readingBooks) ? ReadingStatus.READING
      : has(library.completedBooks) ? ReadingStatus.COMPLETED : null;
    return { status, currentPage: library.currentPages?.[bookId] ?? null };
  },
  { condition: (target, { getState }) => {
    const state = getState();
    const entry = state.libraryStatus.entries[libraryStatusKey(target)];
    return isCurrentUser(state, target) && !entry?.loading && !entry?.saving;
  } }
);

export const saveLibraryStatus = createAsyncThunk<ReadingStatus, LibraryStatusTarget & { status: ReadingStatus }, { state: StateView }>(
  'libraryStatus/save',
  async ({ bookId, status }) => {
    await bookApi.updateBookStatus(bookId, status, { handleErrorLocally: true });
    return status;
  },
  { condition: (target, { getState }) => {
    const state = getState();
    const entry = state.libraryStatus.entries[libraryStatusKey(target)];
    return isCurrentUser(state, target) && !!entry?.loaded && !entry.loading && !entry.saving && entry.error !== 'load' && entry.error !== 'remove'
      && (entry.error === 'save' ? target.status === entry.requestedStatus : target.status !== entry.status);
  } }
);

export const saveReadingPage = createAsyncThunk<number | null, LibraryStatusTarget & { page: number }, { state: StateView }>(
  'libraryStatus/savePage',
  async ({ bookId, page }) => (await bookApi.updateReadingPage(bookId, page, { handleErrorLocally: true })).data.data,
  { condition: (target, { getState }) => {
    const state = getState();
    const entry = state.libraryStatus.entries[libraryStatusKey(target)];
    return isCurrentUser(state, target) && entry?.status === ReadingStatus.READING && !entry.loading && !entry.saving;
  } }
);

// A first save by ISBN can outlast the default timeout while the server looks up the catalog.
const isbnSaveTimeoutMs = 30000;
const libraryLists = {
  [ReadingStatus.TO_READ]: 'toReadBooks', [ReadingStatus.READING]: 'readingBooks', [ReadingStatus.COMPLETED]: 'completedBooks',
} as const;

export const saveLibraryStatusByIsbn = createAsyncThunk<number, { isbn: string; status: ReadingStatus }>(
  'libraryStatus/saveByIsbn',
  async ({ isbn, status }) => {
    try {
      const { data } = await bookApi.updateBookStatusByIsbn(isbn, status, { handleErrorLocally: true, timeout: isbnSaveTimeoutMs });
      return data;
    } catch (failure) {
      // The server keeps saving after the client gives up, so check before reporting a failure.
      const { data } = await bookApi.getUserLibrary({ handleErrorLocally: true });
      const books = (data as Partial<UserLibrary> | undefined)?.[libraryLists[status]];
      const saved = Array.isArray(books) ? books.find((book) => book.isbn13 === isbn) : undefined;
      if (saved) return saved.id;
      throw failure;
    }
  }
);

export const removeLibraryBook = createAsyncThunk<void, LibraryStatusTarget, { state: StateView }>(
  'libraryStatus/remove',
  async ({ bookId }) => { await bookApi.removeLibraryBook(bookId, { handleErrorLocally: true }); },
  { condition: (target, { getState }) => {
    const state = getState();
    const entry = state.libraryStatus.entries[libraryStatusKey(target)];
    return isCurrentUser(state, target) && !!entry?.loaded && !!entry.status && !entry.loading && !entry.saving
      && (!entry.error || entry.error === 'remove');
  } }
);

export type LibraryImportError = { status?: number; code?: string; message?: string };
const importError = (failure: unknown): LibraryImportError => {
  const response = (failure as { response?: { status?: number; data?: unknown } } | null)?.response;
  const body = response?.data as { code?: string; message?: string } | undefined;
  return { status: response?.status, code: body?.code, message: body?.message };
};

export const previewLibraryImport = createAsyncThunk<ImportPreview, string, { rejectValue: LibraryImportError }>(
  'libraryStatus/importPreview',
  async (text, { rejectWithValue }) => {
    try {
      return (await bookApi.importLibraryPreview(text, { handleErrorLocally: true })).data.data;
    } catch (failure) {
      return rejectWithValue(importError(failure));
    }
  }
);

export const commitLibraryImport = createAsyncThunk<ImportCommitResult, string[], { rejectValue: LibraryImportError }>(
  'libraryStatus/importCommit',
  async (isbns, { rejectWithValue }) => {
    try {
      return (await bookApi.importLibraryCommit(isbns, { handleErrorLocally: true })).data.data;
    } catch (failure) {
      return rejectWithValue(importError(failure));
    }
  }
);

const libraryStatusSlice = createSlice({
  name: 'libraryStatus', initialState,
  reducers: {
    selectedByIsbn: (state, action: PayloadAction<LibraryStatusTarget & { status: ReadingStatus }>) => {
      state.entries[libraryStatusKey(action.payload)] = {
        ...emptyLibraryStatus, loaded: true, saved: true, status: action.payload.status,
      };
      state.revision++;
    },
    rememberShelfStatus: (state, action: PayloadAction<LibraryStatusTarget & { status: ReadingStatus }>) => {
      const key = libraryStatusKey(action.payload);
      const entry = state.entries[key];
      if (!entry?.loading && !entry?.saving && !entry?.loaded) {
        state.entries[key] = { ...emptyLibraryStatus, loaded: true, status: action.payload.status };
      }
    },
  },
  extraReducers: (builder) => builder
    .addCase(fetchLibraryStatus.pending, (state, action) => {
      const key = libraryStatusKey(action.meta.arg);
      state.entries[key] = { ...(state.entries[key] ?? emptyLibraryStatus), loading: true, saved: false, error: null, requestId: action.meta.requestId };
    })
    .addCase(fetchLibraryStatus.fulfilled, (state, action) => {
      const entry = state.entries[libraryStatusKey(action.meta.arg)];
      if (entry?.requestId !== action.meta.requestId) return;
      Object.assign(entry, { ...action.payload, loaded: true, loading: false, requestedStatus: null, requestId: undefined });
    })
    .addCase(fetchLibraryStatus.rejected, (state, action) => {
      const entry = state.entries[libraryStatusKey(action.meta.arg)];
      if (entry?.requestId !== action.meta.requestId) return;
      Object.assign(entry, { loading: false, error: 'load', requestId: undefined });
    })
    .addCase(saveLibraryStatus.pending, (state, action) => {
      const entry = state.entries[libraryStatusKey(action.meta.arg)];
      Object.assign(entry, { saving: true, saved: false, error: null, requestedStatus: action.meta.arg.status, requestId: action.meta.requestId });
    })
    .addCase(saveLibraryStatus.fulfilled, (state, action) => {
      const entry = state.entries[libraryStatusKey(action.meta.arg)];
      if (entry?.requestId !== action.meta.requestId) return;
      Object.assign(entry, { status: action.payload, saving: false, saved: true, requestedStatus: null, requestId: undefined });
      state.revision++;
    })
    .addCase(saveLibraryStatus.rejected, (state, action) => {
      const entry = state.entries[libraryStatusKey(action.meta.arg)];
      if (entry?.requestId !== action.meta.requestId) return;
      Object.assign(entry, { saving: false, error: 'save', requestId: undefined });
    })
    .addCase(saveReadingPage.fulfilled, (state, action) => {
      const entry = state.entries[libraryStatusKey(action.meta.arg)];
      if (!entry) return;
      entry.currentPage = action.payload;
      state.revision++;
    })
    .addCase(removeLibraryBook.pending, (state, action) => {
      const entry = state.entries[libraryStatusKey(action.meta.arg)];
      Object.assign(entry, { saving: true, saved: false, error: null, requestId: action.meta.requestId });
    })
    .addCase(removeLibraryBook.fulfilled, (state, action) => {
      const entry = state.entries[libraryStatusKey(action.meta.arg)];
      if (entry?.requestId !== action.meta.requestId) return;
      Object.assign(entry, { status: null, currentPage: null, saving: false, requestId: undefined });
      state.revision++;
    })
    .addCase(commitLibraryImport.fulfilled, (state, action) => {
      if (action.payload.added > 0) state.revision++;
    })
    .addCase(removeLibraryBook.rejected, (state, action) => {
      const entry = state.entries[libraryStatusKey(action.meta.arg)];
      if (entry?.requestId !== action.meta.requestId) return;
      Object.assign(entry, { saving: false, error: 'remove', requestId: undefined });
    })
    // Clearing request IDs also rejects late responses from the previous login session.
    .addMatcher((action) => action.type === 'auth/logout' || action.type === 'auth/signIn/pending', () => initialState),
});

export const { rememberShelfStatus, selectedByIsbn } = libraryStatusSlice.actions;
export default libraryStatusSlice.reducer;
