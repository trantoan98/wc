// Supabase Edge Function: quake-push
// Handles:
//   1. POST { action: 'subscribe', subscription, prefId, prefJa, minScale, tsunamiEnabled, lang }
//   2. POST { action: 'unsubscribe', endpoint }
//   3. POST { action: 'dispatch' } (or cron POST with x-cron-secret header) -> polls P2PQuake (551 & 552)
//      and sends VAPID Web Push alerts filtered by prefecture & minimum shindo scale.
//
// Required secrets (set via `supabase secrets set`):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (auto-provided by Supabase)
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (e.g. mailto:you@example.com)
//   CRON_SECRET (random string to authorize dispatch calls)

import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const P2PQUAKE_URL = 'https://api.p2pquake.net/v2/history?codes=551&codes=552&limit=5';

const SCALE_MAP: Record<number, string> = {
  10: '1',
  20: '2',
  30: '3',
  40: '4',
  45: '5-',
  50: '5+',
  55: '6-',
  60: '6+',
  70: '7',
};

const VALID_SCALES = new Set([10, 20, 30, 40, 45, 50, 55, 60, 70]);

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

function normalizeScale(raw: unknown): number {
  const n = Number(raw);
  return VALID_SCALES.has(n) ? n : 30;
}

function matchesQuake(rec: any, prefJa: string, minScale: number): { match: boolean; scale: number } {
  const eq = rec?.earthquake;
  if (!eq) return { match: false, scale: 0 };
  const maxScale = Number(eq.maxScale) || 0;
  if (!prefJa) {
    return { match: maxScale >= minScale, scale: maxScale };
  }
  const points: any[] = Array.isArray(rec.points) ? rec.points : [];
  if (points.length) {
    let best = 0;
    for (const pt of points) {
      if (pt && pt.pref === prefJa) {
        const s = Number(pt.scale) || 0;
        if (s > best) best = s;
      }
    }
    return { match: best >= minScale, scale: best };
  }
  const hypoName = String(eq.hypocenter?.name || '');
  const base = prefJa.replace(/[都道府県]$/, '');
  const hit = base.length >= 2 && hypoName.includes(base);
  return { match: hit && maxScale >= minScale, scale: maxScale };
}

function buildPayload(rec: any, scale: number, lang: string) {
  const isJa = lang.startsWith('ja');
  const isEn = lang.startsWith('en');
  if (Number(rec.code) === 552) {
    const areas = Array.isArray(rec.areas) ? rec.areas.map((a: any) => a?.name).filter(Boolean).slice(0, 3).join(', ') : '';
    const title = isJa ? '🌊 津波情報' : isEn ? '🌊 Tsunami Alert' : '🌊 Cảnh báo sóng thần';
    const body = rec.cancelled
      ? (isJa ? '津波注意報・警報は解除されました。' : isEn ? 'Tsunami alert has been lifted.' : 'Cảnh báo sóng thần đã được dỡ bỏ.')
      : (areas || (isJa ? '海岸付近から離れてください。' : isEn ? 'Move away from coastal areas immediately.' : 'Rời xa khu vực ven biển ngay lập tức.'));
    const shelterTitle = isJa ? '最寄りの避難場所' : isEn ? 'Nearest Shelter' : 'Nơi lánh nạn gần nhất';
    return {
      title,
      body,
      tag: `wc-tsunami-${rec.id || Date.now()}`,
      url: './?go=shelter',
      requireInteraction: !rec.cancelled,
      actions: [{ action: 'shelter', title: shelterTitle }],
    };
  }

  const eq = rec.earthquake || {};
  const place = String(eq.hypocenter?.name || '');
  const mag = eq.hypocenter?.magnitude != null && Number(eq.hypocenter.magnitude) >= 0
    ? ` M${eq.hypocenter.magnitude}`
    : '';
  const shindo = SCALE_MAP[scale] || String(scale);
  const title = isJa
    ? `⚠️ 地震 震度${shindo}${mag}`
    : isEn
      ? `⚠️ Earthquake Shindo ${shindo}${mag}`
      : `⚠️ Động đất Shindo ${shindo}${mag}`;
  const tsunamiRisk = eq.domesticTsunami && !['None', 'Unknown', 'Checking'].includes(String(eq.domesticTsunami));
  const body = [
    place,
    tsunamiRisk
      ? (isJa ? '津波の可能性あり' : isEn ? 'Possible tsunami risk' : 'Có nguy cơ sóng thần')
      : '',
  ].filter(Boolean).join(' · ');
  const shelterTitle = isJa ? '最寄りの避難場所' : isEn ? 'Nearest Shelter' : 'Nơi lánh nạn gần nhất';
  return {
    title,
    body: body || (isJa ? '安全を確認してください。' : isEn ? 'Check your surroundings.' : 'Kiểm tra an toàn xung quanh.'),
    tag: `wc-quake-${rec.id || Date.now()}`,
    url: './?go=shelter',
    requireInteraction: scale >= 40 || tsunamiRisk,
    actions: [{ action: 'shelter', title: shelterTitle }],
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  if (!supabaseUrl || !serviceKey) {
    return json({ error: 'Missing Supabase service environment variables' }, 500);
  }
  const sb = createClient(supabaseUrl, serviceKey);

  let body: any = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const action = String(body.action || 'dispatch');

  if (action === 'subscribe') {
    const sub = body.subscription;
    if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) {
      return json({ error: 'Invalid push subscription' }, 400);
    }
    const row = {
      endpoint: String(sub.endpoint),
      p256dh: String(sub.keys.p256dh),
      auth: String(sub.keys.auth),
      pref_id: String(body.prefId || '').slice(0, 4),
      pref_ja: String(body.prefJa || '').slice(0, 20),
      min_scale: normalizeScale(body.minScale),
      tsunami_enabled: body.tsunamiEnabled !== false,
      lang: String(body.lang || 'vi').slice(0, 10),
      updated_at: new Date().toISOString(),
    };
    const { error } = await sb.from('push_subscriptions').upsert(row, { onConflict: 'endpoint' });
    if (error) return json({ error: error.message }, 500);
    return json({ ok: true });
  }

  if (action === 'unsubscribe') {
    const endpoint = String(body.endpoint || '');
    if (!endpoint) return json({ error: 'Missing endpoint' }, 400);
    await sb.from('push_subscriptions').delete().eq('endpoint', endpoint);
    return json({ ok: true });
  }

  // Action: dispatch (poll P2PQuake and send Web Push notifications)
  const expectedSecret = Deno.env.get('CRON_SECRET') || '';
  const gotSecret = req.headers.get('x-cron-secret') || '';
  if (expectedSecret && gotSecret !== expectedSecret) {
    return json({ error: 'Unauthorized' }, 401);
  }

  const vapidPub = Deno.env.get('VAPID_PUBLIC_KEY') || '';
  const vapidPriv = Deno.env.get('VAPID_PRIVATE_KEY') || '';
  const vapidSub = Deno.env.get('VAPID_SUBJECT') || 'mailto:noreply@example.com';
  if (!vapidPub || !vapidPriv) {
    return json({ error: 'Missing VAPID keys' }, 500);
  }
  webpush.setVapidDetails(vapidSub, vapidPub, vapidPriv);

  const p2pRes = await fetch(P2PQUAKE_URL);
  if (!p2pRes.ok) return json({ error: `P2PQuake HTTP ${p2pRes.status}` }, 502);
  const events: any[] = await p2pRes.json();
  if (!Array.isArray(events) || !events.length) return json({ ok: true, sent: 0 });

  const latest = events[0];
  const eventId = String(latest?.id || '');
  if (!eventId) return json({ ok: true, sent: 0 });

  const { data: stateRow } = await sb
    .from('quake_alert_state')
    .select('last_event_id')
    .eq('id', 'p2pquake')
    .maybeSingle();

  if (stateRow?.last_event_id === eventId) {
    return json({ ok: true, skipped: 'duplicate', eventId, sent: 0 });
  }

  const { data: subs, error: subErr } = await sb.from('push_subscriptions').select('*');
  if (subErr) return json({ error: subErr.message }, 500);

  let sent = 0;
  let removed = 0;
  const expiredIds: number[] = [];

  for (const s of subs || []) {
    let shouldSend = false;
    let scale = 0;
    if (Number(latest.code) === 552) {
      shouldSend = !!s.tsunami_enabled && !latest.cancelled;
    } else if (Number(latest.code) === 551) {
      const m = matchesQuake(latest, String(s.pref_ja || ''), Number(s.min_scale) || 30);
      shouldSend = m.match;
      scale = m.scale;
    }
    if (!shouldSend) continue;

    const payload = buildPayload(latest, scale, String(s.lang || 'vi'));
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(payload),
        { TTL: 300, urgency: 'high' },
      );
      sent++;
    } catch (err: any) {
      if (err?.statusCode === 404 || err?.statusCode === 410) {
        expiredIds.push(s.id);
      }
    }
  }

  if (expiredIds.length) {
    await sb.from('push_subscriptions').delete().in('id', expiredIds);
    removed = expiredIds.length;
  }

  await sb.from('quake_alert_state').upsert({
    id: 'p2pquake',
    last_event_id: eventId,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'id' });

  return json({ ok: true, eventId, sent, removed });
});
