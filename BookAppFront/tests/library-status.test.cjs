const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { configureStore } = require('@reduxjs/toolkit');
const target = { userId: 7, bookId: 12 };
const ReadingStatus = { TO_READ: 'TO_READ', READING: 'READING', COMPLETED: 'COMPLETED' };
const emptyLibrary = () => ({ data: { readingBooks: [], toReadBooks: [], completedBooks: [] } });
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function setup() {
  const calls = { load: 0, save: [], remove: [], page: [] };
  const handlers = { load: async () => emptyLibrary(), save: async () => ({ data: {} }), remove: async () => undefined, page: async (page) => ({ data: { data: page || null } }) };
  const api = { getUserLibrary: (options) => {
    assert.equal(options.handleErrorLocally, true);
    calls.load++;
    return handlers.load();
  }, updateBookStatus: (bookId, status, options) => {
    assert.equal(options.handleErrorLocally, true);
    calls.save.push({ bookId, status });
    return handlers.save();
  }, updateReadingPage: (bookId, page, options) => {
    assert.equal(options.handleErrorLocally, true);
    calls.page.push({ bookId, page });
    return handlers.page(page);
  }, removeLibraryBook: (bookId, options) => {
    assert.equal(options.handleErrorLocally, true);
    calls.remove.push(bookId);
    return handlers.remove();
  } };
  const source = readFileSync(path.join(__dirname, '../src/store/libraryStatusSlice.ts'), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } });
  const context = { exports: {}, require(name) {
    if (name === '@reduxjs/toolkit') return require('@reduxjs/toolkit');
    if (name.endsWith('/api')) return { bookApi: api };
    if (name.endsWith('/readingStatus')) return { ReadingStatus };
    throw new Error('Unexpected import '+name);
  } };
  vm.runInNewContext(outputText, context);
  const auth = { isAuthenticated: true, user: { id: target.userId } };
  const store = configureStore({ reducer: { libraryStatus: context.exports.default, auth: (state = auth, action) => {
    if (action.type === 'auth/logout') return { isAuthenticated: false, user: null };
    if (action.type === 'qa/login') return { isAuthenticated: true, user: { id: action.payload } };
    return state;
  } } });
  return { store, calls, handlers, ...context.exports, entry: (arg = target) => store.getState().libraryStatus.entries[context.exports.libraryStatusKey(arg)] };
}

test('initial lookup distinguishes an empty library from an unavailable or invalid response', async () => {
  const qa = setup();
  qa.handlers.load = async () => { throw new Error('503'); };
  await qa.store.dispatch(qa.fetchLibraryStatus(target));
  assert.equal(qa.entry().loaded, false);
  assert.equal(qa.entry().error, 'load');
  await qa.store.dispatch(qa.saveLibraryStatus({ ...target, status: 'TO_READ' }));
  assert.equal(qa.calls.save.length, 0);
  qa.handlers.load = async () => ({ data: {} });
  await qa.store.dispatch(qa.fetchLibraryStatus(target));
  assert.equal(qa.entry().error, 'load');
  qa.handlers.load = async () => emptyLibrary();
  await qa.store.dispatch(qa.fetchLibraryStatus(target));
  assert.equal(qa.entry().loaded, true);
  assert.equal(qa.entry().status, null);
  assert.equal(qa.entry().error, null);
});

test('saving changes the confirmed selection and success feedback only after server acknowledgement', async () => {
  const qa = setup();
  await qa.store.dispatch(qa.fetchLibraryStatus(target));
  const pending = deferred();
  qa.handlers.save = () => pending.promise;
  const save = qa.store.dispatch(qa.saveLibraryStatus({ ...target, status: 'TO_READ' }));
  assert.equal(qa.entry().saving, true);
  assert.equal(qa.entry().requestedStatus, 'TO_READ');
  assert.equal(qa.entry().status, null);
  assert.equal(qa.entry().saved, false);
  assert.equal(qa.store.getState().libraryStatus.revision, 0);
  pending.resolve({ data: {} });
  await save;
  assert.equal(qa.entry().status, 'TO_READ');
  assert.equal(qa.store.getState().libraryStatus.revision, 1);
  assert.equal(qa.entry().saved, true);
  assert.equal(qa.entry().saving, false);
});

test('shelf removal is serialized with status changes and can retry without discarding the last confirmed status', async () => {
  const qa = setup();
  qa.store.dispatch(qa.rememberShelfStatus({ ...target, status: 'READING' }));
  const pending = deferred();
  qa.handlers.remove = () => pending.promise;
  const removal = qa.store.dispatch(qa.removeLibraryBook(target));
  await qa.store.dispatch(qa.removeLibraryBook(target));
  await qa.store.dispatch(qa.saveLibraryStatus({ ...target, status: 'COMPLETED' }));
  assert.deepEqual(qa.calls.remove, [12]);
  assert.deepEqual(qa.calls.save, []);
  assert.equal(qa.entry().status, 'READING');
  pending.reject(new Error('connection lost'));
  await removal;
  assert.equal(qa.entry().error, 'remove');
  assert.equal(qa.entry().status, 'READING');
  qa.handlers.remove = async () => undefined;
  await qa.store.dispatch(qa.removeLibraryBook(target));
  assert.equal(qa.entry().status, null);
  assert.equal(qa.store.getState().libraryStatus.revision, 1);
  await qa.store.dispatch(qa.removeLibraryBook(target));
  assert.deepEqual(qa.calls.remove, [12, 12]);
});

test('rapid duplicate taps and taps on the current selection do not issue extra writes', async () => {
  const qa = setup();
  await qa.store.dispatch(qa.fetchLibraryStatus(target));
  const pending = deferred();
  qa.handlers.save = () => pending.promise;
  const save = qa.store.dispatch(qa.saveLibraryStatus({ ...target, status: 'READING' }));
  await qa.store.dispatch(qa.saveLibraryStatus({ ...target, status: 'COMPLETED' }));
  await qa.store.dispatch(qa.fetchLibraryStatus(target));
  assert.equal(qa.calls.load, 1);
  assert.equal(qa.calls.save.length, 1);
  pending.resolve({ data: {} });
  await save;
  await qa.store.dispatch(qa.saveLibraryStatus({ ...target, status: 'READING' }));
  assert.equal(qa.calls.save.length, 1);
});

test('failed writes preserve the previous selection and can retry the same intended status', async () => {
  const qa = setup();
  qa.handlers.load = async () => ({ data: { ...emptyLibrary().data, readingBooks: [{ id: 12 }] } });
  await qa.store.dispatch(qa.fetchLibraryStatus(target));
  qa.handlers.save = async () => { throw new Error('Network timeout'); };
  await qa.store.dispatch(qa.saveLibraryStatus({ ...target, status: 'COMPLETED' }));
  assert.equal(qa.entry().status, 'READING');
  assert.equal(qa.entry().saved, false);
  assert.equal(qa.entry().error, 'save');
  assert.equal(qa.store.getState().libraryStatus.revision, 0);
  assert.equal(qa.entry().requestedStatus, 'COMPLETED');
  await qa.store.dispatch(qa.saveLibraryStatus({ ...target, status: 'TO_READ' }));
  assert.equal(qa.calls.save.length, 1);
  qa.handlers.save = async () => ({ data: {} });
  await qa.store.dispatch(qa.saveLibraryStatus({ ...target, status: 'COMPLETED' }));
  assert.equal(qa.entry().status, 'COMPLETED');
  assert.equal(qa.entry().saved, true);
  assert.equal(qa.entry().error, null);
});

test('a timed-out write can be reconciled by reading the actual server state instead of claiming failure', async () => {
  const qa = setup();
  await qa.store.dispatch(qa.fetchLibraryStatus(target));
  qa.handlers.save = async () => { throw new Error('Response lost after commit'); };
  await qa.store.dispatch(qa.saveLibraryStatus({ ...target, status: 'TO_READ' }));
  qa.handlers.load = async () => ({ data: { ...emptyLibrary().data, toReadBooks: [{ id: 12 }] } });
  await qa.store.dispatch(qa.fetchLibraryStatus(target));
  assert.equal(qa.entry().status, 'TO_READ');
  assert.equal(qa.entry().error, null);
  assert.equal(qa.entry().requestedStatus, null);
});

test('lookup must complete before a write can begin', async () => {
  const qa = setup();
  const pending = deferred();
  qa.handlers.load = () => pending.promise;
  const load = qa.store.dispatch(qa.fetchLibraryStatus(target));
  await qa.store.dispatch(qa.saveLibraryStatus({ ...target, status: 'TO_READ' }));
  assert.equal(qa.calls.save.length, 0);
  pending.resolve(emptyLibrary());
  await load;
});

test('responses for another book cannot replace the visible book selection', async () => {
  const qa = setup();
  const late = deferred();
  qa.handlers.load = () => late.promise;
  const first = qa.store.dispatch(qa.fetchLibraryStatus(target));
  const other = { ...target, bookId: 13 };
  qa.handlers.load = async () => ({ data: { ...emptyLibrary().data, completedBooks: [{ id: 13 }] } });
  await qa.store.dispatch(qa.fetchLibraryStatus(other));
  late.resolve({ data: { ...emptyLibrary().data, readingBooks: [{ id: 12 }] } });
  await first;
  assert.equal(qa.entry(other).status, 'COMPLETED');
  assert.equal(qa.entry().status, 'READING');
});

test('logout clears private selections and ignores late writes even after the same user logs back in', async () => {
  const qa = setup();
  await qa.store.dispatch(qa.fetchLibraryStatus(target));
  const late = deferred();
  qa.handlers.save = () => late.promise;
  const save = qa.store.dispatch(qa.saveLibraryStatus({ ...target, status: 'READING' }));
  qa.store.dispatch({ type: 'auth/logout' });
  await qa.store.dispatch(qa.fetchLibraryStatus(target));
  assert.equal(qa.calls.load, 1);
  assert.equal(qa.entry(), undefined);
  qa.store.dispatch({ type: 'qa/login', payload: target.userId });
  await qa.store.dispatch(qa.fetchLibraryStatus(target));
  late.resolve({ data: {} });
  await save;
  assert.equal(qa.entry().status, null);
  assert.equal(qa.entry().saved, false);
  await qa.store.dispatch(qa.saveLibraryStatus({ userId: 88, bookId: 12, status: 'READING' }));
  assert.equal(qa.calls.save.length, 1);
});

function setupIsbnSave() {
  const qa = setup();
  const calls = { saveByIsbn: [], load: 0 };
  const handlers = { saveByIsbn: async () => ({ data: 41 }), load: async () => emptyLibrary() };
  const source = readFileSync(path.join(__dirname, '../src/store/libraryStatusSlice.ts'), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } });
  const api = {
    updateBookStatusByIsbn: (isbn, status, options) => {
      assert.equal(options.handleErrorLocally, true);
      assert.ok(options.timeout > 10000);
      calls.saveByIsbn.push({ isbn, status });
      return handlers.saveByIsbn();
    },
    getUserLibrary: () => { calls.load++; return handlers.load(); },
  };
  const context = { exports: {}, require(name) {
    if (name === '@reduxjs/toolkit') return require('@reduxjs/toolkit');
    if (name.endsWith('/api')) return { bookApi: api };
    if (name.endsWith('/readingStatus')) return { ReadingStatus };
    throw new Error('Unexpected import '+name);
  } };
  vm.runInNewContext(outputText, context);
  return { store: qa.store, calls, handlers, save: (arg) => qa.store.dispatch(context.exports.saveLibraryStatusByIsbn(arg)).unwrap() };
}

test('an ISBN save that times out is confirmed from the library before it is reported as failed', async () => {
  const qa = setupIsbnSave();
  assert.equal(await qa.save({ isbn: '9788936434267', status: 'TO_READ' }), 41);
  assert.equal(qa.calls.load, 0);

  qa.handlers.saveByIsbn = async () => { throw new Error('timeout of 30000ms exceeded'); };
  qa.handlers.load = async () => ({ data: { readingBooks: [], completedBooks: [], toReadBooks: [{ id: 52, isbn13: '9788936434267' }] } });
  assert.equal(await qa.save({ isbn: '9788936434267', status: 'TO_READ' }), 52);

  await assert.rejects(qa.save({ isbn: '9788936434267', status: 'READING' }), { message: /timeout/ });
  qa.handlers.load = async () => ({ data: {} });
  await assert.rejects(qa.save({ isbn: '9788936434267', status: 'TO_READ' }), { message: /timeout/ });
});

test('a saved page updates the entry, and a failed save keeps the last confirmed page', async () => {
  const qa = setup();
  qa.handlers.load = async () => ({ data: { ...emptyLibrary().data, readingBooks: [{ id: 12 }], currentPages: { 12: 40 } } });
  await qa.store.dispatch(qa.fetchLibraryStatus(target));
  assert.equal(qa.entry().currentPage, 40);
  await qa.store.dispatch(qa.saveReadingPage({ ...target, page: 120 }));
  assert.equal(qa.entry().currentPage, 120);
  assert.equal(qa.store.getState().libraryStatus.revision, 1);
  qa.handlers.page = async () => { throw new Error('offline'); };
  await qa.store.dispatch(qa.saveReadingPage({ ...target, page: 130 }));
  assert.equal(qa.entry().currentPage, 120);
  assert.equal(qa.entry().error, null);
});

test('a page is sent only for a book being read, and a late reply after logout is dropped', async () => {
  const qa = setup();
  qa.store.dispatch(qa.rememberShelfStatus({ ...target, status: 'TO_READ' }));
  await qa.store.dispatch(qa.saveReadingPage({ ...target, page: 10 }));
  assert.equal(qa.calls.page.length, 0);
  await qa.store.dispatch(qa.saveLibraryStatus({ ...target, status: 'READING' }));
  const pending = deferred();
  qa.handlers.page = () => pending.promise;
  const save = qa.store.dispatch(qa.saveReadingPage({ ...target, page: 10 }));
  qa.store.dispatch({ type: 'auth/logout' });
  pending.resolve({ data: { data: 10 } });
  await save;
  assert.equal(qa.entry(), undefined);
});
