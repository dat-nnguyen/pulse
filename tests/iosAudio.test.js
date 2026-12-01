import { expect, it } from 'vitest';
import express from 'express';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createIOSAudioRouter } from '../server/routes/iosAudio.js';
import { repairM4aTiming } from '../src/services/mp4TimingService.js';
import { fragmentedM4aFixture } from './fixtures/fragmentedM4a.js';

it('serves valid iPhone byte ranges with repaired headers and intact audio bytes', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'pulse-ios-audio-'));
  const source = fragmentedM4aFixture().bytes;
  await writeFile(path.join(directory, 'track.m4a'), source);
  const app = express();
  app.use(createIOSAudioRouter([directory]));
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/track`;
    const expected = new Uint8Array(await (await repairM4aTiming(new Blob([source]))).blob.arrayBuffer());
    const head = await fetch(url, { method: 'HEAD' });
    expect(head.headers.get('content-type')).toBe('audio/mp4');
    expect(head.headers.get('content-length')).toBe(String(source.length));
    expect(new Uint8Array(await (await fetch(url)).arrayBuffer())).toEqual(expected);
    const ranged = await fetch(url, { headers: { Range: 'bytes=21-97' } });
    expect(ranged.status).toBe(206);
    expect(ranged.headers.get('content-range')).toBe(`bytes 21-97/${source.length}`);
    expect(new Uint8Array(await ranged.arrayBuffer())).toEqual(expected.slice(21, 98));
    expect((await fetch(url, { headers: { Range: `bytes=${source.length}-` } })).status).toBe(416);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
});
