# Hướng dẫn bật Web Push cảnh báo động đất / sóng thần (VAPID + Supabase Edge Function)

Ứng dụng hỗ trợ 2 chế độ chạy nền:
1. **Web Push (Supabase Edge Function + VAPID)** — hoạt động trên Android, Desktop và iOS 16.4+ (PWA đã thêm vào màn hình chính).
2. **Periodic Background Sync (fallback tự động)** — không cần cấu hình server, chạy nền định kỳ trên Chrome/Edge Android khi đã cấp quyền thông báo.

## 1. Cập nhật database
Chạy lại [schema.sql](./schema.sql) trong **Supabase Dashboard → SQL Editor** để tạo 2 bảng:
- `public.push_subscriptions`
- `public.quake_alert_state`

## 2. Tạo cặp khóa VAPID
```bash
npx web-push generate-vapid-keys
```
Lưu lại **Public Key** và **Private Key** (không bao giờ đưa Private Key lên client).

## 3. Đặt secrets & deploy Edge Function
```bash
supabase secrets set \
  VAPID_PUBLIC_KEY="your_public_key" \
  VAPID_PRIVATE_KEY="your_private_key" \
  VAPID_SUBJECT="mailto:you@example.com" \
  CRON_SECRET="your_random_secret"

supabase functions deploy quake-push --no-verify-jwt
```

## 4. Điền Public Key vào client
Mở `assets/js/auth-config.js` và điền:
```js
supabaseUrl: 'https://xxxxx.supabase.co',
supabaseAnonKey: 'sb_publishable_...',
vapidPublicKey: 'your_public_key',
pushFunctionPath: '/functions/v1/quake-push'
```

## 5. Lên lịch gọi kiểm tra P2PQuake (mỗi 1–2 phút)
Ví dụ dùng `pg_cron` + `pg_net` trong Supabase SQL Editor hoặc GitHub Actions:
```bash
curl -X POST "https://xxxxx.supabase.co/functions/v1/quake-push" \
  -H "Content-Type: application/json" \
  -H "x-cron-secret: your_random_secret" \
  -d '{"action":"dispatch"}'
```
Khi có trận động đất mới (`code: 551`) khớp tỉnh & mức `shindo` tối thiểu, hoặc cảnh báo sóng thần (`code: 552`), server sẽ đẩy thông báo kèm nút **Nơi lánh nạn gần nhất** mở thẳng `./?go=shelter`.
