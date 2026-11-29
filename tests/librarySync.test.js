import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import express from 'express';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createLibrarySyncRouter, isLocalLibraryPeer } from '../server/routes/librarySync.js';

it('accepts Wi-Fi and USB link-local peers while excluding public addresses', () => {
  expect(isLocalLibraryPeer('::ffff:169.254.10.12')).toBe(true);
  expect(isLocalLibraryPeer('10.1.2.3')).toBe(true);
  expect(isLocalLibraryPeer('203.0.113.1')).toBe(false);
});

describe('Mac companion library sync', () => {
  let directory, server, url, keyFile, key;

  async function startServer() {
    const app = express();
    app.use('/library', createLibrarySyncRouter(keyFile));
    server = await new Promise((resolve) => {
      const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    });
    url = `http://127.0.0.1:${server.address().port}/library`;
  }

  beforeEach(async () => {
    directory = await mkdtemp(path.join(tmpdir(), 'pulse-library-sync-'));
    key = randomBytes(32).toString('hex');
    keyFile = path.join(directory, 'key');
    await writeFile(keyFile, key);
    await startServer();
  });

  afterEach(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  });

  function request(device, route = '', options = {}) {
    return fetch(`${url}${route}`, { ...options,
      headers: { Authorization: `Bearer ${key}`, 'X-Pulse-Device': device, ...options.headers } });
  }

  async function publish(device, trackId) {
    const response = await request(device, '', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tracks: [{ id: trackId, audioUrl: 'blob:private' }],
        playlists: [{ id: 'workout', name: 'Work Out', trackIds: [trackId] }] }),
    });
    expect(response.status).toBe(200);
    return response.json();
  }

  it('shares playlist additions and original audio in both directions, with persistence and pairing', async () => {
    expect((await fetch(url)).status).toBe(401);
    const first = await publish('mac', 'new-on-mac');
    expect(first.tracks).toEqual([{ id: 'new-on-mac' }]);
    expect((await request('mac', `?revision=${first.revision}`)).status).toBe(204);
    const merged = await publish('iphone', 'new-on-phone');
    expect(merged.playlists[0].trackIds).toEqual(['new-on-mac', 'new-on-phone']);
    expect(Object.keys(merged.devices).sort()).toEqual(['iphone', 'mac']);

    for (const [from, to, id] of [['mac', 'iphone', 'new-on-mac'], ['iphone', 'mac', 'new-on-phone']]) {
      const bytes = new Uint8Array([73, 68, 51, id.length]);
      expect((await request(from, `/audio/${id}`, { method: 'PUT', body: bytes })).status).toBe(204);
      expect((await fetch(`${url}/audio/${id}`)).status).toBe(401);
      const response = await request(to, `/audio/${id}`);
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
    }

    await new Promise((resolve) => server.close(resolve));
    await startServer();
    const afterRestart = await (await request('iphone')).json();
    expect(afterRestart.playlists).toEqual(merged.playlists);
    expect(afterRestart.audioIds.sort()).toEqual(['new-on-mac', 'new-on-phone']);
  });
});
