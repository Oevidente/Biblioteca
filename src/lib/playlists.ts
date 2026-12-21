import { collection, doc, getDocs, setDoc, deleteDoc, query, where } from "firebase/firestore";
import { db } from "./firebase";

export interface ReadingList {
  id: string;
  title: string;
  description: string;
  userId: string;
  userName: string;
  isPublic: boolean;
  storyIds: string[];
  createdAt: string;
  updatedAt: string;
}

const PLAYLIST_CACHE_TTL_MS = 60_000;
const userPlaylistsCache = new Map<string, { data: ReadingList[]; expiresAt: number }>();
const userPlaylistsInflight = new Map<string, Promise<ReadingList[]>>();
let publicPlaylistsCache: { data: ReadingList[]; expiresAt: number } | null = null;
let publicPlaylistsInflight: Promise<ReadingList[]> | null = null;

export function invalidatePlaylistCaches(userId?: string): void {
  if (userId) userPlaylistsCache.delete(userId);
  else userPlaylistsCache.clear();
  publicPlaylistsCache = null;
}

export async function fetchUserPlaylists(userId: string, forceRefresh = false): Promise<ReadingList[]> {
  if (!userId) return [];
  if (!forceRefresh) {
    const cached = userPlaylistsCache.get(userId);
    if (cached && cached.expiresAt > Date.now()) return cached.data;
    const inflight = userPlaylistsInflight.get(userId);
    if (inflight) return inflight;
  }

  const promise = (async () => {
    try {
      const q = query(collection(db, "playlists"), where("userId", "==", userId));
      const snap = await getDocs(q);
      const firestorePlaylists: ReadingList[] = snap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      })) as ReadingList[];
      userPlaylistsCache.set(userId, {
        data: firestorePlaylists,
        expiresAt: Date.now() + PLAYLIST_CACHE_TTL_MS,
      });
      return firestorePlaylists;
    } catch (err) {
      console.warn("Firestore playlists offline:", err);
      return [];
    } finally {
      userPlaylistsInflight.delete(userId);
    }
  })();

  userPlaylistsInflight.set(userId, promise);
  return promise;
}

export async function fetchPublicPlaylists(forceRefresh = false): Promise<ReadingList[]> {
  if (!forceRefresh) {
    if (publicPlaylistsCache && publicPlaylistsCache.expiresAt > Date.now()) {
      return publicPlaylistsCache.data;
    }
    if (publicPlaylistsInflight) return publicPlaylistsInflight;
  }

  const promise = (async () => {
    try {
      const q = query(collection(db, "playlists"), where("isPublic", "==", true));
      const snap = await getDocs(q);
      const firestorePlaylists: ReadingList[] = snap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      })) as ReadingList[];
      publicPlaylistsCache = {
        data: firestorePlaylists,
        expiresAt: Date.now() + PLAYLIST_CACHE_TTL_MS,
      };
      return firestorePlaylists;
    } catch (err) {
      console.warn("Firestore playlists offline:", err);
      return [];
    } finally {
      publicPlaylistsInflight = null;
    }
  })();

  publicPlaylistsInflight = promise;
  return promise;
}

export async function createOrUpdatePlaylist(playlist: ReadingList): Promise<void> {
  try {
    const ref = doc(db, "playlists", playlist.id);
    await setDoc(ref, playlist, { merge: true });
    invalidatePlaylistCaches(playlist.userId);
  } catch (err) {
    console.warn("Could not save playlist to Firestore:", err);
    throw err;
  }
}

export async function deletePlaylist(playlistId: string): Promise<void> {
  try {
    const ref = doc(db, "playlists", playlistId);
    await deleteDoc(ref);
    invalidatePlaylistCaches();
  } catch (err) {
    console.warn("Could not delete playlist from Firestore:", err);
    throw err;
  }
}

export async function toggleStoryInPlaylist(playlist: ReadingList, storyId: string): Promise<ReadingList> {
  const hasStory = playlist.storyIds.includes(storyId);
  const updatedStoryIds = hasStory
    ? playlist.storyIds.filter((id) => id !== storyId)
    : [...playlist.storyIds, storyId];

  const updatedPlaylist: ReadingList = {
    ...playlist,
    storyIds: updatedStoryIds,
    updatedAt: new Date().toISOString(),
  };

  await createOrUpdatePlaylist(updatedPlaylist);
  return updatedPlaylist;
}
