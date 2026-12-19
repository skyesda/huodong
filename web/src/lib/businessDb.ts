// Separate from project autosave, so history and Undo cannot overwrite an accepted order.
type Store = 'assets' | 'orders' | 'packages';
let open: Promise<IDBDatabase> | undefined;
function businessDb() {
  if (!open)
    open = new Promise<IDBDatabase>((ok, fail) => {
      const req = indexedDB.open('eventdraft.business', 1);
      req.onupgradeneeded = () => {
        for (const s of ['assets', 'orders', 'packages']) req.result.createObjectStore(s);
      };
      req.onsuccess = () => ok(req.result);
      req.onerror = () => fail(new Error('无法打开本地业务库，请检查浏览器存储权限。'));
    });
  return open;
}
export async function readOne<T>(table: Store, id: string): Promise<T | undefined> {
  const db = await businessDb();
  return new Promise((ok, fail) => {
    const r = db.transaction(table).objectStore(table).get(id);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
}
export async function listRows<T>(table: Store): Promise<T[]> {
  const db = await businessDb();
  return new Promise((ok, fail) => {
    const r = db.transaction(table).objectStore(table).getAll();
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
}
export async function storeRecord(
  table: 'assets' | 'orders',
  id: string,
  value: unknown,
  revision = 0,
  attachment?: { id: string; blob: Blob }
) {
  const db = await businessDb();
  return new Promise<void>((ok, fail) => {
    const tx = db.transaction(attachment ? [table, 'packages'] : [table], 'readwrite');
    const store = tx.objectStore(table);
    const read = store.get(id);
    let conflict = false;
    read.onsuccess = () => {
      if ((read.result?.revision ?? 0) !== revision || (table === 'assets' && read.result)) {
        conflict = true;
        tx.abort();
        return;
      }
      store.put(value, id);
      if (attachment) tx.objectStore('packages').add(attachment.blob, attachment.id);
    };
    tx.oncomplete = () => ok();
    tx.onabort = () =>
      fail(new Error(conflict ? '记录已在其他窗口更新，请刷新后重试。' : '保存失败，请检查可用空间。原记录已保留。'));
  });
}
