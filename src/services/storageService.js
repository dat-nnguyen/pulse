import { openDB } from 'idb';
import {
  isSupabaseConfigured,
  saveTrackToSupabase,
  uploadAudioToSupabaseStorage,
  uploadCoverToSupabaseStorage,
  fetchTracksFromSupabase,
  savePlaylistToSupabase,
  fetchPlaylistsFromSupabase,
  toggleLikeInSupabase,
  fetchLikesFromSupabase,
  deleteTrackFromSupabase,
  deletePlaylistFromSupabase,
} from './supabaseService';
import { downloadAudioForTrack, prepareAudioBlob, readAudioDuration, finiteDuration, isAppleMobileAudio } from './audioMediaService.js';
import { repairM4aTiming, AUDIO_TIMING_VERSION } from './mp4TimingService.js';

const DB_NAME = 'PulseAudioDB';
const DB_VERSION = 3;
let databasePromise = null;

export async function getDB() {
  if (databasePromise) return databasePromise;
  const opening = openDB(DB_NAME, DB_VERSION, {
    upgrade(db, oldVersion) {
      if (!db.objectStoreNames.contains('audio')) {
        db.createObjectStore('audio', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('tracks')) {
        const trackStore = db.createObjectStore('tracks', { keyPath: 'id' });
        trackStore.createIndex('addedAt', 'addedAt');
        trackStore.createIndex('type', 'type');
      }
      if (!db.objectStoreNames.contains('playlists')) {
        db.createObjectStore('playlists', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('likes')) {
        db.createObjectStore('likes', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings');
      }
    },
    blocking() {
      opening.then((db) => db.close()).catch(() => {});
      if (databasePromise === opening) databasePromise = null;
    },
    terminated() {
      if (databasePromise === opening) databasePromise = null;
    },
  });
  databasePromise = opening;
  opening.catch(() => { if (databasePromise === opening) databasePromise = null; });
  return opening;
}

export async function restoreLibraryBackup(backup) {
  if (!backup || typeof backup.id !== 'string' || !backup.id ||
      !Array.isArray(backup.tracks) || !Array.isArray(backup.playlists) || !Array.isArray(backup.likes)) {
    throw new Error('Invalid Pulse library backup');
  }
  const db = await getDB();
  const tx = db.transaction(['tracks', 'playlists', 'likes', 'settings'], 'readwrite');
  const settings = tx.objectStore('settings');
  const key = `library-restore:${backup.id}`;
  if (await settings.get(key)) return tx.done;

  for (const name of ['tracks', 'playlists', 'likes']) {
    const store = tx.objectStore(name);
    for (const entry of backup[name]) {
      if (typeof entry?.id !== 'string' || !entry.id || await store.getKey(entry.id)) continue;
      if (name === 'tracks') {
        const track = { ...entry, addedAt: entry.addedAt || Date.now(), isDownloaded: false };
        delete track.audioBlob;
        delete track.hasSeparateAudio;
        await store.add(track);
      } else {
        await store.add(entry);
      }
    }
  }
  await settings.put(true, key);
  await tx.done;
}

export async function mergeCompanionLibrary(snapshot) {
  const db = await getDB();
  const tx = db.transaction(['tracks', 'playlists', 'settings'], 'readwrite');
  const settings = tx.objectStore('settings');
  const tracks = tx.objectStore('tracks');
  const playlists = tx.objectStore('playlists');
  const key = 'companion-library-seen';
  const previous = await settings.get(key);
  if (previous?.revision === snapshot.revision) {
    await tx.done;
    return false;
  }

  // Add newly shared records without bringing back items removed on this device.
  const seenTracks = new Set(previous?.tracks);
  const seenPlaylists = new Map(previous?.playlists);
  let changed = false;
  for (const track of snapshot.tracks) {
    if (!seenTracks.has(track.id) && !await tracks.getKey(track.id)) {
      await tracks.add({ ...track, addedAt: track.addedAt || Date.now() });
      changed = true;
    }
    seenTracks.add(track.id);
  }
  for (const playlist of snapshot.playlists) {
    const oldIds = new Set(seenPlaylists.get(playlist.id));
    const additions = playlist.trackIds.filter((id) => !oldIds.has(id));
    const current = await playlists.get(playlist.id);
    if (current || !seenPlaylists.has(playlist.id)) {
      const currentIds = new Set(current?.trackIds);
      for (const id of additions) {
        if (await tracks.getKey(id)) currentIds.add(id);
        if (seenTracks.has(id)) oldIds.add(id);
      }
      if (!current || currentIds.size !== (current.trackIds || []).length) {
        await playlists.put({ ...playlist, ...current, trackIds: [...currentIds] });
        changed = true;
      }
    }
    seenPlaylists.set(playlist.id, [...oldIds]);
  }
  await settings.put({ revision: snapshot.revision, tracks: [...seenTracks], playlists: [...seenPlaylists] }, key);
  await tx.done;
  return changed;
}

export async function storeCompanionAudio(id, blob) {
  const db = await getDB();
  const separate = isAppleMobileAudio();
  const audioBlob = separate ? new Blob([await blob.arrayBuffer()], { type: blob.type }) : blob;
  const tx = db.transaction(['tracks', 'audio'], 'readwrite');
  const tracks = tx.objectStore('tracks');
  const audio = tx.objectStore('audio');
  const track = await tracks.get(id);
  const cached = track?.hasSeparateAudio ? (await audio.get(id))?.audioBlob : track?.audioBlob;
  if (!track || cached?.size) {
    await tx.done;
    return false;
  }
  const saved = { ...track, format: audioFormat(audioBlob.type, track.format), isDownloaded: true,
    fileSizeBytes: audioBlob.size, audioTimingVersion: AUDIO_TIMING_VERSION };
  if (separate) {
    await audio.put({ id, audioBlob });
    delete saved.audioBlob;
    saved.hasSeparateAudio = true;
  } else {
    saved.audioBlob = audioBlob;
  }
  await tracks.put(saved);
  await tx.done;
  return true;
}

// Keep iOS audio files separate from metadata. Rewriting a File-backed Blob
// during cloud reconciliation can invalidate WebKit's existing Blob handles.
async function hydrateTrack(db, track) {
  if (!track?.hasSeparateAudio || track.audioBlob instanceof Blob) return track;
  const cached = await db.get('audio', track.id);
  return { ...track, audioBlob: cached?.audioBlob };
}

async function readStoredTrack(db, id) {
  return hydrateTrack(db, await db.get('tracks', id));
}

async function readStoredTracks(db, indexed = false) {
  const tracks = indexed ? await db.getAllFromIndex('tracks', 'addedAt') : await db.getAll('tracks');
  return Promise.all(tracks.map((track) => hydrateTrack(db, track)));
}

async function putStoredTrack(db, track, replaceAudio = false) {
  if (isAppleMobileAudio() && track.audioBlob instanceof Blob && track.audioBlob.size) {
    if (replaceAudio || !track.hasSeparateAudio) {
      const bytes = new Uint8Array(await track.audioBlob.arrayBuffer());
      const audioBlob = new Blob([bytes], { type: track.audioBlob.type });
      await db.put('audio', { id: track.id, audioBlob });
      track.audioBlob = audioBlob;
    }
    track.hasSeparateAudio = true;
    const { audioBlob: _audioBlob, ...metadata } = track;
    await db.put('tracks', metadata);
  } else await db.put('tracks', track);
}

function audioFormat(mime, fallback = '') {
  return ({ 'audio/mp4': 'M4A', 'audio/mpeg': 'MP3', 'audio/aac': 'AAC', 'audio/flac': 'FLAC',
    'audio/wav': 'WAV', 'audio/ogg': 'OGG', 'audio/webm': 'WEBM' })[mime.split(';')[0]] || fallback || 'MP3';
}

export async function updateTrackDuration(id, duration) {
  if (!id || !finiteDuration(duration)) return;
  const db = await getDB();
  const track = await readStoredTrack(db, id);
  if (track && (!track.durationVerified || track.duration !== duration)) {
    await putStoredTrack(db, { ...track, duration, durationVerified: true });
  }
}

let timingMigration = Promise.resolve();
function migrateAudioTiming(tracks, db) {
  const pending = timingMigration.then(() => migrateTrackAudioTiming(tracks, db));
  timingMigration = pending.catch(() => {});
  return pending;
}

async function migrateTrackAudioTiming(tracks, db) {
  const migrated = [];
  for (const savedTrack of tracks) {
    // A parallel startup/auth sync may have migrated this record while waiting.
    const track = isAppleMobileAudio() ? await readStoredTrack(db, savedTrack.id) || savedTrack : savedTrack;
    const needsSeparateAudio = isAppleMobileAudio() && !track.hasSeparateAudio;
    if (!(track.audioBlob instanceof Blob) || !track.audioBlob.size || (track.audioTimingVersion === AUDIO_TIMING_VERSION && !needsSeparateAudio)) {
      migrated.push(track);
      continue;
    }
    const timing = await repairM4aTiming(track.audioBlob);
    // Earlier caches could have a repaired container but retain the doubled
    // duration marked as verified. Re-measure those files once during migration.
    const duration = timing.duration || await readAudioDuration(timing.blob);
    const fixed = { ...track, audioBlob: timing.blob, audioTimingVersion: AUDIO_TIMING_VERSION,
      ...(duration ? { duration, durationVerified: true } : { durationVerified: false }) };
    await putStoredTrack(db, fixed, true);
    migrated.push(fixed);
  }
  return migrated;
}

// Persist a repaired playback cache locally; do not re-upload a user's library.
export async function cachePreparedPlaybackTrack(track) {
  const db = await getDB();
  const existing = await readStoredTrack(db, track.id);
  const saved = { ...existing, ...track, addedAt: existing?.addedAt || track.addedAt || Date.now(),
    isDownloaded: true, fileSizeBytes: track.audioBlob.size, audioTimingVersion: AUDIO_TIMING_VERSION };
  await putStoredTrack(db, saved, true);
  return saved;
}

// Track operations: Local IndexedDB + Supabase Cloud
export async function saveTrack(track) {
  const db = await getDB();
  const item = {
    ...track,
    addedAt: track.addedAt || Date.now(),
    isDownloaded: Boolean(track.audioBlob instanceof Blob && track.audioBlob.size > 0),
  };

  if (item.audioUrl && (item.audioUrl.startsWith('/audio/') || item.audioUrl.includes('localhost') || item.audioUrl.includes('127.0.0.1'))) {
    item.localAudioUrl = item.localAudioUrl || item.audioUrl;
  }

  if (!item.audioBlob && (item.audioUrl || item.cloudAudioUrl) && (typeof navigator === 'undefined' || navigator.onLine)) {
    // A download must contain audio, not just a remote URL or an HTML error page.
    item.audioBlob = await downloadAudioForTrack(item);
  }
  if (item.audioBlob instanceof Blob && item.audioBlob.size > 0) {
    item.audioBlob = await prepareAudioBlob(item.audioBlob, item);
    const measured = item.durationVerified && item.audioTimingVersion === AUDIO_TIMING_VERSION
      ? finiteDuration(item.duration) : await readAudioDuration(item.audioBlob);
    item.duration = measured || finiteDuration(item.duration);
    item.durationVerified = Boolean(measured);
    item.format = audioFormat(item.audioBlob.type, item.format);
    item.isDownloaded = true;
    item.fileSizeBytes = item.audioBlob.size;
    item.downloadedAt = item.downloadedAt || Date.now();
    item.audioTimingVersion = AUDIO_TIMING_VERSION;
  }
  await putStoredTrack(db, item, true);

  if (!item.offlineCacheOnly && isSupabaseConfigured() && (typeof navigator === 'undefined' || navigator.onLine)) {
    try {
      if (item.audioBlob instanceof Blob && item.audioBlob.size > 0) {
        try {
          const cloudAudioUrl = await uploadAudioToSupabaseStorage(item.id, item.audioBlob, `${item.title || 'track'}.${(item.format || 'mp3').toLowerCase()}`);
          if (cloudAudioUrl) {
            item.cloudAudioUrl = cloudAudioUrl;
            if (!item.localAudioUrl) item.audioUrl = cloudAudioUrl;
          }
        } catch (error) {
          console.warn('Audio storage upload warning:', error.message);
        }
      }
      const savedCloud = await saveTrackToSupabase(item);
      if (savedCloud) item.isCloudSynced = true;
    } catch (error) {
      console.warn('Supabase cloud track upload warning:', error.message);
    }
  }

  await putStoredTrack(db, item);
  return item;
}

export async function cacheTrackForOffline(track, onProgress = () => {}) {
  if (!track?.id) throw new Error('Missing track');
  const existing = await getTrackById(track.id);
  const cached = existing?.audioBlob instanceof Blob && existing.audioBlob.size > 0 ? existing : track;
  if (cached.audioBlob instanceof Blob && cached.audioBlob.size > 0) {
    let audioBlob;
    try { audioBlob = await prepareAudioBlob(cached.audioBlob, cached); }
    catch { /* Re-download an old cache entry containing an HTML/error response. */ }
    if (audioBlob) {
      const timing = await repairM4aTiming(cached.audioBlob);
      const saved = { ...track, ...cached, audioBlob, isDownloaded: true, audioTimingVersion: AUDIO_TIMING_VERSION,
        ...(timing.changed && timing.duration ? { duration: timing.duration, durationVerified: true } : {}) };
      const db = await getDB();
      await putStoredTrack(db, saved, true);
      return saved;
    }
  }

  onProgress({ status: 'downloading', trackId: track.id });
  const blob = await downloadAudioForTrack({ ...cached, ...track }, onProgress);
  const measured = await readAudioDuration(blob);

  const saved = {
    ...track,
    audioBlob: blob,
    duration: measured || finiteDuration(track.duration),
    durationVerified: Boolean(measured),
    audioTimingVersion: AUDIO_TIMING_VERSION,
    format: audioFormat(blob.type, track.format),
    isDownloaded: true,
    offlineCacheOnly: true,
    fileSizeBytes: blob.size,
    downloadedAt: Date.now(),
  };
  const db = await getDB();
  await putStoredTrack(db, saved, true);
  onProgress({ status: 'complete', trackId: track.id, bytes: blob.size });
  return saved;
}

export async function downloadPlaylistForOffline(playlist, tracks) {
  const trackMap = new Map((tracks || []).map((track) => [track.id, track]));
  const items = (playlist?.trackIds || []).map((id) => trackMap.get(id)).filter(Boolean);
  const failures = [];
  let completed = 0;

  for (const track of items) {
    try {
      await cacheTrackForOffline(track);
      completed += 1;
    } catch (error) {
      failures.push({ trackId: track.id, title: track.title, error: error.message });
    }
  }
  return { completed, total: items.length, failures };
}

export async function syncLibraryWithCloud(force = false) {
  const db = await getDB();
  const localTracks = await migrateAudioTiming(await readStoredTracks(db), db);
  const localPlaylists = await db.getAll('playlists');
  const localLikes = await db.getAll('likes');

  if (!isSupabaseConfigured() || !navigator.onLine) {
    return {
      synced: false,
      reason: 'offline',
      tracks: await readStoredTracks(db, true),
      playlists: localPlaylists,
      likedIds: new Set(localLikes.map((l) => l.id)),
    };
  }

  try {
    // 1. Fetch latest data from Supabase in parallel
    const [cloudTracks, cloudPlaylists, cloudLikes] = await Promise.all([
      fetchTracksFromSupabase(),
      fetchPlaylistsFromSupabase(),
      fetchLikesFromSupabase(),
    ]);

    const cloudTrackMap = new Map(cloudTracks.map((t) => [t.id, t]));
    const localTrackMap = new Map(localTracks.map((t) => [t.id, t]));

    // 2. Reconcile Tracks
    // Put / update all cloud tracks into local IndexedDB
    for (const ct of cloudTracks) {
      const local = localTrackMap.get(ct.id);
      const resolvedCloudUrl = ct.cloudAudioUrl || local?.cloudAudioUrl;
      const merged = {
        ...ct,
        // Retain local audioBlob for instant zero-latency playback if cached
        audioBlob: local?.audioBlob || ct.audioBlob,
        hasSeparateAudio: Boolean(local?.hasSeparateAudio),
        localAudioUrl: local?.localAudioUrl || ((ct.audioUrl && (ct.audioUrl.startsWith('/audio/') || ct.audioUrl.includes('localhost') || ct.audioUrl.includes('127.0.0.1'))) ? ct.audioUrl : null),
        duration: local?.durationVerified ? local.duration : ct.duration,
        durationVerified: Boolean(local?.durationVerified),
        audioTimingVersion: local?.audioTimingVersion,
        format: local?.audioBlob ? local.format : ct.format,
        cloudAudioUrl: resolvedCloudUrl,
        audioUrl: resolvedCloudUrl || ct.audioUrl,
        isDownloaded: Boolean((local?.audioBlob || ct.audioBlob)?.size),
        isCloudSynced: true,
      };
      await putStoredTrack(db, merged);
    }

    // Handle local tracks that are not on cloud:
    for (const lt of localTracks) {
      if (!cloudTrackMap.has(lt.id)) {
        if (lt.isCloudSynced && !force) {
          // Track was deleted on another device -> delete locally
          await db.delete('tracks', lt.id);
          await db.delete('audio', lt.id);
          await db.delete('likes', lt.id);
        } else {
          // Track was added offline or local -> push to Supabase
          try {
            if (await saveTrackToSupabase(lt)) {
              await putStoredTrack(db, { ...lt, isCloudSynced: true });
            }
          } catch (err) {
            console.warn('Failed to upload offline track to cloud:', lt.id, err);
          }
        }
      }
    }

    // 3. Reconcile Playlists
    const cloudPlaylistMap = new Map(cloudPlaylists.map((p) => [p.id, p]));
    for (const cp of cloudPlaylists) {
      await db.put('playlists', cp);
    }

    for (const lp of localPlaylists) {
      if (!cloudPlaylistMap.has(lp.id)) {
        if (lp.isCloudSynced && !force) {
          // Deleted from cloud on other device
          await db.delete('playlists', lp.id);
        } else {
          // Push local playlist to cloud
          try {
            if (await savePlaylistToSupabase(lp)) {
              await db.put('playlists', { ...lp, isCloudSynced: true });
            }
          } catch (err) {
            console.warn('Failed to upload local playlist to cloud:', lp.id, err);
          }
        }
      }
    }

    // 4. Reconcile Likes
    for (const l of localLikes) {
      if (!cloudLikes.has(l.id)) {
        await db.delete('likes', l.id);
      }
    }
    for (const id of cloudLikes) {
      await db.put('likes', { id, likedAt: Date.now() });
    }

    // Return fresh consolidated lists
    const freshTracks = await readStoredTracks(db, true);
    const freshPlaylists = await db.getAll('playlists');
    const freshLikes = await db.getAll('likes');

    return {
      synced: true,
      tracks: freshTracks,
      playlists: freshPlaylists,
      likedIds: new Set(freshLikes.map((l) => l.id)),
    };
  } catch (err) {
    console.warn('syncLibraryWithCloud error:', err.name, err.message);
    return {
      synced: false,
      reason: 'cloud-unavailable',
      status: err.status,
      error: err.message,
      tracks: await readStoredTracks(db, true),
      playlists: await db.getAll('playlists'),
      likedIds: new Set((await db.getAll('likes')).map((l) => l.id)),
    };
  }
}

export async function getAllTracks({ syncCloud = true } = {}) {
  const db = await getDB();
  const localTracks = await migrateAudioTiming(await readStoredTracks(db, true), db);

  if (syncCloud && isSupabaseConfigured() && navigator.onLine) {
    try {
      const syncResult = await syncLibraryWithCloud();
      if (syncResult.synced && Array.isArray(syncResult.tracks)) {
        return syncResult.tracks;
      }
    } catch (e) {
      console.warn('Initial cloud tracks fetch warning:', e);
    }
  }

  return localTracks;
}

export async function getTrackById(id) {
  const db = await getDB();
  return readStoredTrack(db, id);
}

export async function deleteTrack(id) {
  const db = await getDB();
  await db.delete('tracks', id);
  await db.delete('audio', id);
  await db.delete('likes', id);

  // Remove from playlists locally
  const playlists = await db.getAll('playlists');
  for (const pl of playlists) {
    if (pl.trackIds?.includes(id)) {
      const updated = {
        ...pl,
        trackIds: pl.trackIds.filter((tId) => tId !== id),
      };
      await db.put('playlists', updated);
      if (isSupabaseConfigured() && navigator.onLine) {
        savePlaylistToSupabase(updated).catch(() => {});
      }
    }
  }

  if (isSupabaseConfigured() && navigator.onLine) {
    deleteTrackFromSupabase(id).catch((err) => {
      console.warn('Supabase delete track warning:', err);
    });
  }
}

// Likes operations
export async function toggleLike(trackId) {
  const db = await getDB();
  const exists = await db.get('likes', trackId);
  const isLiked = !exists;

  if (exists) {
    await db.delete('likes', trackId);
  } else {
    await db.put('likes', { id: trackId, likedAt: Date.now() });
  }

  if (isSupabaseConfigured() && navigator.onLine) {
    toggleLikeInSupabase(trackId, isLiked).catch(() => {});
  }

  return isLiked;
}

export async function getLikedIds({ syncCloud = true } = {}) {
  const db = await getDB();
  const items = await db.getAll('likes');
  const localSet = new Set(items.map((i) => i.id));

  if (syncCloud && isSupabaseConfigured() && navigator.onLine) {
    try {
      const cloudLikes = await fetchLikesFromSupabase();
      cloudLikes.forEach((id) => {
        localSet.add(id);
        db.put('likes', { id, likedAt: Date.now() }).catch(() => {});
      });
    } catch (e) {
      // Offline fallback
    }
  }

  return localSet;
}

// Playlists operations
export async function savePlaylist(playlist) {
  const db = await getDB();
  const pl = {
    ...playlist,
    name: playlist.name || playlist.title || 'Untitled Playlist',
    title: playlist.title || playlist.name || 'Untitled Playlist',
  };
  await db.put('playlists', pl);

  if (isSupabaseConfigured() && navigator.onLine) {
    savePlaylistToSupabase(pl).catch((err) => {
      console.warn('Supabase playlist save warning:', err);
    });
  }

  return pl;
}

export async function getAllPlaylists({ syncCloud = true } = {}) {
  const db = await getDB();
  const localPlaylists = await db.getAll('playlists');

  if (syncCloud && isSupabaseConfigured() && navigator.onLine) {
    try {
      const cloudPlaylists = await fetchPlaylistsFromSupabase();
      for (const cp of cloudPlaylists) {
        await db.put('playlists', cp);
      }
      return await db.getAll('playlists');
    } catch (e) {
      // Offline fallback
    }
  }

  return localPlaylists;
}

export async function deletePlaylist(id) {
  const db = await getDB();
  await db.delete('playlists', id);

  if (isSupabaseConfigured() && navigator.onLine) {
    deletePlaylistFromSupabase(id).catch((err) => {
      console.warn('Supabase delete playlist warning:', err);
    });
  }
}

// Export / Download Audio File directly to Device / Browser Downloads
export async function downloadTrackAudioFile(track) {
  try {
    const blob = track.audioBlob instanceof Blob && track.audioBlob.size
      ? await prepareAudioBlob(track.audioBlob, track)
      : await downloadAudioForTrack(track);
    const ext = audioFormat(blob.type, track.format).toLowerCase();
    const safeTitle = (track.title || 'track').replace(/[/\\?%*:|"<>]/g, '_');
    const safeArtist = (track.artist || 'artist').replace(/[/\\?%*:|"<>]/g, '_');
    const filename = `${safeArtist} - ${safeTitle}.${ext}`;

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return true;
  } catch (err) {
    console.error('Download audio file error:', err);
    throw err;
  }
}

// Settings operations
export async function getSetting(key, defaultValue = null) {
  const db = await getDB();
  const val = await db.get('settings', key);
  return val !== undefined ? val : defaultValue;
}

export async function setSetting(key, value) {
  const db = await getDB();
  await db.put('settings', value, key);
}

// Re-export duplicate detection and playlist deduplication utilities
export {
  normalizeTrackMeta,
  areTracksDuplicate,
  findDuplicateTrackInLibrary,
  isTrackInPlaylist,
  detectPlaylistDuplicates,
  deduplicatePlaylist,
  filterNewTracksForPlaylist,
} from './duplicateDetectionService';

