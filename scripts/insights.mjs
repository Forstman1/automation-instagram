// Prints follower count and each recent post's numbers. Reads only; needs the instagram_manage_insights permission.
const { INSTAGRAM_USER_ID: user, INSTAGRAM_ACCESS_TOKEN: token } = process.env;
const version = process.env.INSTAGRAM_API_VERSION || 'v27.0';

async function get(path, params = {}) {
  const url = new URL(`https://graph.facebook.com/${version}/${path}`);
  url.search = new URLSearchParams(params).toString();
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message ?? `HTTP ${res.status}`);
  return body;
}

const account = await get(user, { fields: 'followers_count,media_count' });
console.log(`followers ${account.followers_count} · posts ${account.media_count}`);

const { data } = await get(`${user}/media`, { fields: 'id,timestamp,media_product_type,permalink', limit: '30' });
let failed = 0;
for (const m of data) {
  try {
    const insights = await get(`${m.id}/insights`, { metric: 'reach,saved,shares,likes,comments' });
    const numbers = insights.data.map((i) => `${i.name}=${i.values[0].value}`).join(' ');
    console.log(`${m.timestamp} ${m.media_product_type} ${numbers} ${m.permalink}`);
  } catch (err) {
    failed++;
    console.log(`${m.timestamp} no insights: ${err.message}`);
  }
}
if (data.length && failed === data.length) process.exit(1);
