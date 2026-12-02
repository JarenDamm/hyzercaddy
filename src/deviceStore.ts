import { openDatabaseAsync } from 'expo-sqlite';
import { sqliteRoundStore, type RoundStore } from './storage';

let store: Promise<RoundStore> | undefined;
export function openRoundStore(): Promise<RoundStore> {
  if (!store) {
    store = openDatabaseAsync('hyzercaddy.db').then(sqliteRoundStore).catch((error) => {
      store = undefined;
      throw error;
    });
  }
  return store;
}
