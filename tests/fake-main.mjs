// The real server over real stdio, with the stand-in Rainmeter behind it.
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { createServer } from '../dist/server.js';
import { fakeRainmeter } from './fake.mjs';
const rm = fakeRainmeter(process.env.FAKE_ROOT);
serveStdio(() => createServer(rm, { waitMs: 50 }));
