import { getDB, getTrackById, mergeCompanionLibrary, storeCompanionAudio } from './storageService.js';
import { prepareAudioBlob } from './audioMediaService.js';
import { isLibraryId, isLibraryKey, playlistDescriptor, trackDescriptor } from '../../server/services/librarySyncData.js';

let pairingPromise;
let syncPromise;
let snapshot;

async function getPairing() {
  const db = await getDB();
  if (window.pulseLibrarySync) return window.pulseLibrarySync.getPairing();
  if (window.location.protocol !== 'capacitor:') return null;
  const saved = await db.get('settings', 'companion-library-pairing');
  if (import.meta.env.VITE_PULSE_BUNDLED_PAIRING === '1') {
    const response = await fetch('/library-pairing.json');
    if (response.ok) {
      const pairing = await response.json();
      if (isLibraryKey(pairing.key) && /^http:\/\/[\w-]+\.local:3030$/i.test(pairing.origin)) {
        await db.put('settings', pairing, 'companion-library-pairing');
        return pairing;
      }
    }
  }
  return saved;
}

async function syncLibrary() {
  const pairing = await (pairingPromise ||= getPairing().catch((error) => {
    pairingPromise = null;
    throw error;
  }));
  if (!pairing) return null;
  const request = async (path, options = {}, timeout = 8000) => {
    const response = await fetch(`${pairing.origin}/api/library-sync${path}`, {
      ...options, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(timeout),
      headers: { Authorization: `Bearer ${pairing.key}`, 'X-Pulse-Device': pairing.device, ...options.headers },
    });
    if (!response.ok) throw new Error(`Companion sync failed (${response.status})`);
    return response;
  };

  const db = await getDB();
  const [localTracks, localPlaylists, response] = await Promise.all([
    db.getAll('tracks'), db.getAll('playlists'), request(snapshot ? `?revision=${snapshot.revision}` : ''),
  ]);
  if (response.status !== 204) snapshot = await response.json();
  const remoteTracks = new Set(snapshot.tracks.map((track) => track.id));
  const remotePlaylists = new Map(snapshot.playlists.map((playlist) => [playlist.id, new Set(playlist.trackIds)]));
  const tracks = localTracks.filter((track) => isLibraryId(track.id) && !track.id.startsWith('sample_'));
  const newTracks = tracks.filter((track) => !remoteTracks.has(track.id)).map(trackDescriptor);
  const newPlaylists = localPlaylists.filter((playlist) => isLibraryId(playlist.id)).map(playlistDescriptor)
    .filter((playlist) => {
      const remote = remotePlaylists.get(playlist.id);
      return !remote || playlist.trackIds.some((id) => !remote.has(id));
    });
  if (newTracks.length || newPlaylists.length) {
    snapshot = await (await request('', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tracks: newTracks, playlists: newPlaylists }),
    }, 20000)).json();
  }

  let changed = await mergeCompanionLibrary(snapshot);
  let pending = 0;
  const availableAudio = new Set(snapshot.audioIds);
  for (const track of tracks) {
    // Existing companion files already stream to both devices.
    if (availableAudio.has(track.id) || track.localAudioUrl || !(track.audioBlob?.size || track.hasSeparateAudio)) continue;
    try {
      const stored = await getTrackById(track.id);
      if (!stored?.audioBlob?.size) continue;
      await request(`/audio/${track.id}`, { method: 'PUT', body: stored.audioBlob }, 180000);
    } catch { pending++; }
  }
  for (const id of availableAudio) {
    try {
      const track = await getTrackById(id);
      if (!track || track.audioBlob?.size) continue;
      const response = await request(`/audio/${id}`, {}, 180000);
      const blob = await prepareAudioBlob(await response.blob(), track);
      if (await storeCompanionAudio(id, blob)) changed = true;
    } catch { pending++; }
  }
  return { changed, pending };
}

export function syncLibraryWithCompanion() {
  return syncPromise ||= syncLibrary().finally(() => { syncPromise = null; });
}
