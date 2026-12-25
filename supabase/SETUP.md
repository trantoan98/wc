# Hướng dẫn bật Đăng nhập (Passkey + Google + Apple) bằng Supabase

Chỉ cần làm 1 lần (~5 phút), hoàn toàn miễn phí cho gói đầu (50.000 MAU/tháng):

1. **Tạo project Supabase miễn phí**
   - Truy cập https://supabase.com/dashboard → **New project** (chọn region **Tokyo `ap-northeast-1`** để nhanh nhất tại Nhật).

2. **Chạy SQL tạo bảng & phân quyền RLS**
   - Vào **SQL Editor** → **New query** → dán toàn bộ nội dung file [`schema.sql`](schema.sql) → bấm **Run**.

3. **Bật Passkey (Face ID / Vân tay)**
   - Vào **Authentication → Passkeys** → bật **Enable Passkey authentication**:
     - **Relying Party Display Name:** `WC gần đây`
     - **Relying Party ID:** `trantoan98.github.io` (hoặc domain riêng của bạn)
     - **Relying Party Origins:** `https://trantoan98.github.io`

4. **Bật Google Sign-In (và Apple khi sẵn sàng)**
   - **URL Configuration → Redirect URLs:** thêm `https://trantoan98.github.io/wc/`
   - **Sign In / Providers → Google:** bật lên và dán Google OAuth Client ID & Secret từ Google Cloud Console.
   - **Sign In / Providers → Apple:** (tùy chọn) cần tài khoản Apple Developer Program (\$99/năm). Sau khi bật, đổi `enableApple: true` trong `assets/js/auth-config.js`.

5. **Kết nối vào ứng dụng**
   - Vào **Project Settings → API**, sao chép **Project URL** và **Anon / Publishable Key**.
   - Dán vào `assets/js/auth-config.js` rồi commit/push lên GitHub — **hoặc** dán trực tiếp trong app tại tab **Cá nhân → Tài khoản → Cấu hình Supabase** để thử ngay.
   - *(Lưu ý bảo mật: KHÔNG bao giờ dán `service_role` key vào code phía client.)*
