let database: Promise<IDBDatabase> | undefined

function openDatabase() {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('vidframe', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('media')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  return database
}

export async function readLocalVideo() {
  const db = await openDatabase()
  return new Promise<File | undefined>((resolve, reject) => {
    const request = db.transaction('media').objectStore('media').get('video')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function writeLocalVideo(file?: File) {
  const db = await openDatabase()
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('media', 'readwrite')
    const store = transaction.objectStore('media')
    if (file) store.put(file, 'video')
    else store.delete('video')
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
  })
}
