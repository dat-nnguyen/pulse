export const isLibraryId = (id) => typeof id === 'string' && /^[\w-]{1,160}$/.test(id);
export const isLibraryKey = (key) => typeof key === 'string' && /^[a-f\d]{64}$/.test(key);

export function trackDescriptor(track) {
  const result = { id: track.id };
  for (const key of ['title', 'artist', 'album', 'coverUrl', 'format', 'bitrate', 'type', 'lyrics']) {
    if (typeof track[key] === 'string') result[key] = track[key];
  }
  for (const key of ['audioUrl', 'cloudAudioUrl', 'localAudioUrl', 'audioUrlHighQuality']) {
    if (typeof track[key] === 'string' && /^(https?:\/\/|\/audio\/)/i.test(track[key])) result[key] = track[key];
  }
  for (const key of ['duration', 'addedAt']) {
    if (Number.isFinite(track[key])) result[key] = track[key];
  }
  if (track.isCloudSynced === true) result.isCloudSynced = true;
  return result;
}

export function playlistDescriptor(playlist) {
  const result = { id: playlist.id, trackIds: [...new Set((Array.isArray(playlist.trackIds) ? playlist.trackIds : []).filter(isLibraryId))] };
  for (const key of ['name', 'title', 'description', 'coverUrl']) {
    if (typeof playlist[key] === 'string') result[key] = playlist[key];
  }
  if (Number.isFinite(playlist.createdAt)) result.createdAt = playlist.createdAt;
  return result;
}
