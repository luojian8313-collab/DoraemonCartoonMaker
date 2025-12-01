import { MangaStory } from '../types';

const DB_NAME = 'doraemon_manga_db';
const DB_VERSION = 1;
const STORE_NAME = 'stories';

const openDB = (): Promise<IDBDatabase> => {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
  });
};

export const saveStory = async (story: MangaStory): Promise<void> => {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.put(story);
    
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve();
  });
};

export const getAllStories = async (): Promise<MangaStory[]> => {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readonly');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.getAll();
    
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const results = request.result as MangaStory[];
      // Sort by newer first
      results.sort((a, b) => b.createdAt - a.createdAt);
      resolve(results);
    };
  });
};

export const deleteStory = async (id: string): Promise<void> => {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.delete(id);
    
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve();
  });
};

// Migration function to move data from LocalStorage to IndexedDB
export const migrateLegacyStories = async (): Promise<void> => {
  const LEGACY_KEYS = ['dora_manga_stories_v2', 'dora_manga_stories'];
  let migratedCount = 0;

  for (const key of LEGACY_KEYS) {
    const rawData = localStorage.getItem(key);
    if (rawData) {
      try {
        const stories = JSON.parse(rawData);
        if (Array.isArray(stories)) {
          for (const story of stories) {
            // Ensure data integrity before saving
            if (story && story.id && story.pages) {
               // CRITICAL FIX: Ensure ID is a string. Old data might have number IDs.
               // IndexedDB keys are type-sensitive.
               story.id = String(story.id);
               await saveStory(story);
               migratedCount++;
            }
          }
        }
        // Clear legacy data after successful processing to avoid duplicates next time
        localStorage.removeItem(key);
      } catch (e) {
        console.error(`Failed to migrate data from ${key}`, e);
      }
    }
  }
  
  if (migratedCount > 0) {
    console.log(`Successfully migrated ${migratedCount} stories from LocalStorage to IndexedDB.`);
  }
};