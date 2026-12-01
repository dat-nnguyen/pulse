import { Router } from 'express';
import { createReadStream } from 'node:fs';
import { open } from 'node:fs/promises';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { removeVideoTracks, repairFragmentedMovieHeader } from '../../src/services/mp4TimingService.js';

const MAX_MOVIE_BYTES = 16 * 1024 * 1024;

async function findAudio(directories, name) {
  const names = /\./.test(name) ? [name] : [`${name}.m4a`, `${name}.mp4`];
  for (const directory of directories) {
    for (const filename of names) {
      const file = path.join(directory, filename);
      try { return await open(file, 'r'); }
      catch (error) { if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error; }
    }
  }
  return null;
}

async function readMovie(file, size) {
  const header = Buffer.alloc(16);
  for (let offset = 0, boxes = 0; offset + 8 <= size && boxes < 4096; boxes++) {
    const { bytesRead } = await file.read(header, 0, Math.min(16, size - offset), offset);
    if (bytesRead < 8) return null;
    const type = header.toString('ascii', 4, 8);
    if (offset === 0 && type !== 'ftyp') return null;
    let length = header.readUInt32BE(0);
    let headerLength = 8;
    if (length === 1) {
      if (bytesRead < 16) return null;
      length = Number(header.readBigUInt64BE(8));
      headerLength = 16;
    } else if (length === 0) length = size - offset;
    if (!Number.isSafeInteger(length) || length < headerLength || offset + length > size) return null;
    if (type === 'moov') {
      if (length > MAX_MOVIE_BYTES) return null;
      const movie = new Uint8Array(length);
      if ((await file.read(movie, 0, length, offset)).bytesRead !== length) return null;
      const audioOnly = removeVideoTracks(movie);
      const repaired = repairFragmentedMovieHeader(audioOnly);
      return { bytes: repaired.bytes, offset, changed: audioOnly !== movie || repaired.changed };
    }
    offset += length;
  }
  return null;
}

function byteRange(header, size) {
  if (!header) return { start: 0, end: size - 1 };
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return Number.isSafeInteger(start) && start <= end ? { start, end } : null;
}

function replaceMovie(movie, start) {
  let offset = start;
  return new Transform({ transform(chunk, _encoding, done) {
    const from = Math.max(offset, movie.offset);
    const to = Math.min(offset + chunk.length, movie.offset + movie.bytes.length);
    if (to > from) chunk.set(movie.bytes.subarray(from - movie.offset, to - movie.offset), from - offset);
    offset += chunk.length;
    done(null, chunk);
  } });
}

export function createIOSAudioRouter(cacheDirectories) {
  const router = Router();
  const directories = [...new Set(cacheDirectories)].filter(Boolean);
  router.get('/:name', async (req, res) => {
    const { name } = req.params;
    if (!/^[\w-]+(?:\.(?:m4a|mp4)(?:\.part)?)?$/i.test(name)) return res.sendStatus(404);
    const file = await findAudio(directories, name);
    if (!file) return res.sendStatus(404);
    try {
      const stat = await file.stat();
      if (!stat.isFile()) return res.sendStatus(404);
      const movie = await readMovie(file, stat.size);
      if (!movie) return res.sendStatus(415);
      const requested = req.get('range');
      const range = byteRange(requested, stat.size);
      res.set('Accept-Ranges', 'bytes');
      if (!range) return res.set('Content-Range', `bytes */${stat.size}`).sendStatus(416);

      const { start, end } = range;
      res.status(requested ? 206 : 200).set({ 'Content-Type': 'audio/mp4', 'Content-Length': end - start + 1 });
      if (requested) res.set('Content-Range', `bytes ${start}-${end}/${stat.size}`);
      if (req.method === 'HEAD') return res.end();
      const stream = createReadStream(null, { fd: file.fd, autoClose: false, start, end });
      try {
        if (movie.changed) await pipeline(stream, replaceMovie(movie, start), res);
        else await pipeline(stream, res);
      } catch (error) {
        if (!res.destroyed) throw error;
      }
    } finally {
      await file.close();
    }
  });
  return router;
}
