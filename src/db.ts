export interface Cage { id: string; name: string; createdAt: number }
export interface Birth { id: string; cageId: string; date: string; born: number; died: number; notes: string }
export interface Exit { type: 'dead' | 'sold'; date: string; cause: string; notes: string; price: string }
export interface Rabbit { exit?: Exit; births?: Birth[]; id: string; cageId: string; name: string; tag: string; sex: 'Male' | 'Female'; birthDate: string; litters: number; kits: number; lastMating: string; notes: string; photo: string; createdAt: number }
export interface Payment { id: string; date: string; amount: number; notes: string }
export interface Money { payments?: Payment[]; creditId?: string; id: string; kind: 'sale' | 'expense' | 'debt' | 'due'; date: string; amount: number; category: 'feed' | 'med' | 'equip' | 'other'; qty: number; rabbitIds: string[]; cageId: string; buyer: string; description: string; notes: string; createdAt: number }
type Store = 'cages' | 'rabbits' | 'money'
let opening: Promise<IDBDatabase> | undefined
const open = () => (opening ??= new Promise((resolve, reject) => {
  const req = indexedDB.open('rabbit-farm', 2)
  req.onupgradeneeded = () => { for (const s of ['cages', 'rabbits', 'money']) if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s, { keyPath: 'id' }) }
  req.onsuccess = () => { req.result.onversionchange = () => req.result.close(); resolve(req.result) }
  req.onblocked = () => reject(new Error('Close other tabs of the app'))
  req.onerror = () => reject(req.error)
}))
// Resolves only after the transaction commits, so "saved" means saved
async function run<T>(store: Store, mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>) {
  const db = await open()
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(store, mode)
    const req = op(tx.objectStore(store))
    tx.oncomplete = () => resolve(req.result)
    tx.onabort = () => reject(tx.error)
  })
}
export const getAll = <T,>(s: Store) => run<T[]>(s, 'readonly', o => o.getAll())
export const put = (s: Store, v: Cage | Rabbit | Money) => run(s, 'readwrite', o => o.put(v))
export const remove = (s: Store, id: string) => run(s, 'readwrite', o => o.delete(id))
export async function commit(puts: (readonly [Store, object])[], dels: (readonly [Store, string])[]) {
  const db = await open()
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(['rabbits', 'money'], 'readwrite')
    for (const [s, v] of puts) tx.objectStore(s).put(v)
    for (const [s, id] of dels) tx.objectStore(s).delete(id)
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
  })
}
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
