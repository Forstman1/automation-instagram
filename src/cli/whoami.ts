import { existsSync } from 'node:fs';
import { InstagramClient, UNIFIED_API_VERSION } from '../publish/instagram.js';

if (existsSync('.env')) process.loadEnvFile('.env');
const accessToken = process.env.INSTAGRAM_ACCESS_TOKEN?.trim();
const userId = process.env.INSTAGRAM_USER_ID?.trim();
if (!accessToken || !userId || !/^\d+$/.test(userId)) {
  console.error('✗ Set INSTAGRAM_ACCESS_TOKEN and the numeric INSTAGRAM_USER_ID in .env');
  process.exit(1);
}

try {
  const api = new InstagramClient({
    userId,
    accessToken,
    apiVersion: process.env.INSTAGRAM_API_VERSION?.trim() || UNIFIED_API_VERSION,
    login: 'unified',
  });
  const account = await api.assignedAccount();
  const quota = await api.quota();
  console.log(`✓ Unified Login verified for @${account.username} (${account.userId})`);
  console.log(`  Publishing quota: ${quota.used}/${quota.total} used`);
} catch (err) {
  console.error(`✗ ${(err as Error).message}`);
  process.exitCode = 1;
}
