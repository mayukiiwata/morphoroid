// お試しキーワードで、オーナーのfal.aiキーを1回だけ使わせる（キーはサーバーの中だけ）
// Vercelの環境変数: FAL_KEY, TRIAL_CODE, （Upstash）KV_REST_API_URL / KV_REST_API_TOKEN
const MODEL = 'fal-ai/kling-video/v2.5-turbo/pro/image-to-video';
const DAILY_LIMIT = Number(process.env.TRIAL_DAILY_LIMIT || 3);

const KV_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const KV_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
async function kv(...cmd) {
  const r = await fetch(KV_URL, { method: 'POST', headers: { Authorization: 'Bearer ' + KV_TOKEN }, body: JSON.stringify(cmd) });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}
const fal = (url, init = {}) => fetch(url, { ...init, headers: { Authorization: 'Key ' + process.env.FAL_KEY, 'Content-Type': 'application/json' } });
const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); // 日本時間の日付
const send = (res, code, obj) => res.status(code).json(obj);

module.exports = async (req, res) => {
  if (!process.env.FAL_KEY || !process.env.TRIAL_CODE || !KV_URL) return send(res, 503, { error: 'お試しは準備中です' });
  try {
    if (req.method === 'POST') {
      const b = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      if (String(b.code || '').trim().toLowerCase() !== process.env.TRIAL_CODE.trim().toLowerCase())
        return send(res, 403, { error: 'お試しキーワードが違います' });
      const dev = String(b.device || '').slice(0, 64);
      const ok = s => typeof s === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(s) && s.length < 3.5e6;
      if (!dev || !ok(b.image_url) || !ok(b.tail_image_url)) return send(res, 400, { error: '写真を読み込めませんでした' });
      const day = today();
      if (await kv('GET', 'trial:dev:' + dev)) {
        // 作っている途中でやり直した場合は、同じ動画の続きを受け取れるようにする（もう一度お金はかからない）
        const prev = await kv('GET', 'trial:devreq:' + dev);
        if (prev && await kv('GET', 'trial:req:' + prev)) return send(res, 200, { id: prev, resumed: true });
        return send(res, 409, { error: 'このスマホではお試し済みです' });
      }
      const n = await kv('INCR', 'trial:day:' + day);
      if (n === 1) await kv('EXPIRE', 'trial:day:' + day, 172800);
      if (n > DAILY_LIMIT) { await kv('DECR', 'trial:day:' + day); return send(res, 429, { error: '今日のお試し枠は終わりました。また明日どうぞ' }); }

      const r = await fal('https://queue.fal.run/' + MODEL, { method: 'POST', body: JSON.stringify({
        prompt: String(b.prompt || '').slice(0, 300), image_url: b.image_url, tail_image_url: b.tail_image_url, duration: '5' }) });
      if (!r.ok) { await kv('DECR', 'trial:day:' + day); return send(res, 502, { error: `送信に失敗しました（${r.status}）` }); }
      const q = await r.json();
      await kv('SET', 'trial:dev:' + dev, day);
      await kv('SET', 'trial:devreq:' + dev, q.request_id, 'EX', 86400);
      await kv('SET', 'trial:req:' + q.request_id, JSON.stringify({ s: q.status_url, r: q.response_url }), 'EX', 86400);
      return send(res, 200, { id: q.request_id });
    }
    if (req.method === 'GET') {
      const saved = await kv('GET', 'trial:req:' + String(req.query.id || ''));
      if (!saved) return send(res, 404, { error: '見つかりません' });
      const { s, r } = JSON.parse(saved);
      const st = await (await fal(s)).json();
      if (st.status !== 'COMPLETED') return send(res, 200, { status: st.status, queue_position: st.queue_position });
      const out = await (await fal(r)).json();
      const url = out.video && out.video.url;
      return send(res, 200, url ? { status: 'COMPLETED', url } : { status: 'FAILED', error: JSON.stringify(out.detail || out).slice(0, 300) });
    }
    return send(res, 405, { error: 'method' });
  } catch (e) {
    return send(res, 500, { error: 'サーバーエラー: ' + String(e.message || e).slice(0, 200) });
  }
};
