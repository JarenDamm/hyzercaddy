import { openDatabaseAsync } from 'expo-sqlite';
import { sqliteAppStore, type AppStore } from './storage';

let store: Promise<AppStore> | undefined;

export function openAppStore(): Promise<AppStore> {
  if (!store) {
    store = openDatabaseAsync('hyzercaddy.db')
      .then(sqliteAppStore)
      .catch((error) => {
        store = undefined;
        throw error;
      });
  }
  return store;
}
