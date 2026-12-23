#!/usr/bin/env node
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { realRainmeter } from './rainmeter.js';
import { createServer } from './server.js';

// Anything printed with console.log would break the connection, so messages go to stderr.
if (process.platform !== 'win32') console.error('Rainmeter only runs on Windows. The tools will not find it here.');
serveStdio(() => createServer(realRainmeter()));
