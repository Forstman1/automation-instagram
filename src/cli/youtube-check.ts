// Signs in to YouTube and opens an upload session without sending a file, so nothing is created.
import { existsSync } from 'node:fs';
import { YouTubeClient } from '../publish/youtube.js';

if (existsSync('.env')) process.loadEnvFile('.env');
const env = (name: string) => process.env[name]?.trim() || undefined;

const missing = ['YOUTUBE_CLIENT_ID', 'YOUTUBE_CLIENT_SECRET', 'YOUTUBE_REFRESH_TOKEN'].filter((n) => !env(n));
if (missing.length) {
  console.error(`✗ missing ${missing.join(', ')} in .env / secrets`);
  process.exit(1);
}
const api = new YouTubeClient({
  clientId: env('YOUTUBE_CLIENT_ID')!,
  clientSecret: env('YOUTUBE_CLIENT_SECRET')!,
  refreshToken: env('YOUTUBE_REFRESH_TOKEN')!,
});
try {
  console.log(`✓ signed in to channel "${await api.channelName()}"`);
  await api.startUpload({ title: 'Upload check', description: '' }, 1);
  console.log('✓ allowed to upload (no video was sent)');
} catch (err) {
  console.error(`✗ ${(err as Error).message}`);
  process.exit(1);
}
