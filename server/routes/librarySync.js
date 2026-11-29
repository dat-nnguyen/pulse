import express, { Router } from 'express';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { createWriteStream, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { link, unlink } from 'node:fs/promises';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { isLibraryId, isLibraryKey, playlistDescriptor, trackDescriptor } from '../services/librarySyncData.js';

const maxAudioBytes = 512 * 1024 * 1024;

export function isLocalLibraryPeer(remoteAddress) {
  const address = remoteAddress?.replace(/^::ffff:/, '') || '';
  // An iPhone connected over USB can resolve Bonjour through its link-local interface.
  return /^(?:127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(address) || address === '::1';
}

export function createLibrarySyncRouter(keyPath) {
  if (!keyPath) return null;
  let key;
  try { key = readFileSync(keyPath, 'utf8').trim(); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  if (!isLibraryKey(key)) throw new Error('Invalid Pulse library pairing key');

  const router = Router();
  const directory = path.join(path.dirname(path.resolve(keyPath)), 'library-sync');
  const snapshotPath = path.join(directory, 'library.json');
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  let library = { tracks: [], playlists: [] };
  try { library = JSON.parse(readFileSync(snapshotPath, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  let revision = randomUUID();
  const audioIds = new Set(readdirSync(directory).filter((file) => file.endsWith('.audio'))
    .map((file) => file.slice(0, -6)).filter(isLibraryId));
  const devices = new Map();

  router.use((req, res, next) => {
    const provided = req.get('authorization')?.match(/^Bearer ([a-f\d]{64})$/)?.[1];
    if (!isLocalLibraryPeer(req.socket.remoteAddress) || !provided || !timingSafeEqual(Buffer.from(key), Buffer.from(provided))) {
      return res.status(401).json({ error: 'Pairing required' });
    }
    const device = req.get('x-pulse-device');
    if (device === 'mac' || device === 'iphone') devices.set(device, Date.now());
    res.set('Cache-Control', 'no-store');
    next();
  });

  const respond = (res) => res.json({ ...library, audioIds: [...audioIds], revision, devices: Object.fromEntries(devices) });
  router.get('/', (req, res) => req.query.revision === revision ? res.sendStatus(204) : respond(res));

  router.post('/', express.json({ limit: '32mb' }), (req, res) => {
    if (!Array.isArray(req.body?.tracks) || !Array.isArray(req.body?.playlists) ||
        [...req.body.tracks, ...req.body.playlists].some((item) => !isLibraryId(item?.id))) {
      return res.status(400).json({ error: 'Invalid library records' });
    }
    const tracks = new Map(library.tracks.map((track) => [track.id, track]));
    const playlists = new Map(library.playlists.map((playlist) => [playlist.id, playlist]));
    for (const track of req.body.tracks) {
      if (!tracks.has(track.id)) tracks.set(track.id, trackDescriptor(track));
    }
    for (const playlist of req.body.playlists) {
      const incoming = playlistDescriptor(playlist);
      const current = playlists.get(playlist.id);
      playlists.set(playlist.id, current
        ? { ...current, trackIds: [...new Set([...current.trackIds, ...incoming.trackIds])] }
        : incoming);
    }
    const next = { tracks: [...tracks.values()], playlists: [...playlists.values()] };
    const serialized = JSON.stringify(next);
    if (serialized !== JSON.stringify(library)) {
      const temporary = `${snapshotPath}.tmp`;
      writeFileSync(temporary, serialized, { mode: 0o600 });
      renameSync(temporary, snapshotPath);
      library = next;
      revision = randomUUID();
    }
    respond(res);
  });

  router.get('/audio/:id', (req, res, next) => {
    const { id } = req.params;
    if (!isLibraryId(id) || !audioIds.has(id)) return res.sendStatus(404);
    res.sendFile(`${id}.audio`, { root: directory }, (error) => { if (error) next(error); });
  });

  router.put('/audio/:id', async (req, res) => {
    const { id } = req.params;
    if (!isLibraryId(id)) return res.sendStatus(400);
    if (audioIds.has(id)) return res.sendStatus(204);
    if (Number(req.get('content-length')) > maxAudioBytes) return res.sendStatus(413);
    const temporary = path.join(directory, `${randomUUID()}.part`);
    let size = 0;
    const limit = new Transform({
      transform(chunk, _encoding, done) {
        size += chunk.length;
        if (size > maxAudioBytes) done(new Error('Audio exceeds sync size limit'));
        else done(null, chunk);
      },
    });
    try {
      await pipeline(req, limit, createWriteStream(temporary, { flags: 'wx', mode: 0o600 }));
      if (!size) return res.sendStatus(400);
      try { await link(temporary, path.join(directory, `${id}.audio`)); }
      catch (error) { if (error.code !== 'EEXIST') throw error; }
      audioIds.add(id);
      revision = randomUUID();
      res.sendStatus(204);
    } finally {
      await unlink(temporary).catch(() => {});
    }
  });

  return router;
}
