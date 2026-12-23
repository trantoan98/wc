# WC gần đây – Tìm nhà vệ sinh & tiện ích tại Nhật Bản

Ứng dụng web tiến bộ (PWA) mã nguồn mở giúp tìm nhanh nhà vệ sinh công cộng, nhà vệ sinh bên trong cửa hàng (Konbini, siêu thị, nhà ga, trung tâm thương mại) và tiện ích quanh bạn tại Nhật Bản. Hỗ trợ **10 ngôn ngữ** (Tiếng Việt, 日本語, English, 中文, 한국어, Filipino, नेपाली, Bahasa Indonesia, မြန်မာ, Português BR), cài được trên iPhone & Android và hoạt động ngoại tuyến.

- **Trang trực tuyến**: https://trantoan98.github.io/wc/

## Tính năng chính

- **Địa điểm xung quanh tôi (GPS + OpenStreetMap + OSRM + Google Maps Directions)**:
  - Tìm WC gần nhất (bao gồm `amenity=toilets`, `toilets=yes`, `toilets:access=customers`, Konbini, siêu thị, nhà hàng), Combini, cây xăng, ATM, bãi đỗ xe, sắp xếp theo quãng đường đi bộ thực tế.
  - Phân loại minh bạch 3 mức: **Công cộng** (đã xác minh), **Khách hàng**, **Chưa xác minh**, kèm 8 bộ lọc (`Tất cả`, `Miễn phí`, `Có phí`, `24h`, `Xe lăn`, `Nam`, `Nữ`, `Đa năng`).
  - Hiển thị thông tin tầng (`level` / `addr:floor`), cổng soát vé ga (`改札内` / `改札外`), phòng cho con bú, giấy vệ sinh, bồn rửa tay và khung giờ hoạt động OSM theo giờ Nhật (`Asia/Tokyo`, chỉ báo trong/ngoài khung giờ khi chuỗi giờ đầy đủ và rõ ràng).
- **Chế độ "Gấp lắm!" 1 chạm**: tự chọn WC phù hợp gần nhất, mở màn hình la bàn lớn xoay theo hướng đi + khoảng cách đi bộ theo GPS + nút đọc câu hỏi WC bằng tiếng Nhật.
- **Công nghệ định vị bổ sung**: nhận diện độ chính xác lai (GPS / Wi-Fi-Di động / thô), dán trực tiếp tọa độ hoặc link Google Maps, chọn ghim trên bản đồ, ước tính vị trí IP tùy chọn (không lưu), nhận diện địa chỉ đa bảng chữ Nhật (Kanji/Hiragana/Katakana/Romaji/Anh) & OCR bằng camera.
- **Bản đồ ngoại tuyến & dữ liệu lưới 0.5°**:
  - Tự lưu thư viện Leaflet cục bộ trong repo (`assets/vendor/leaflet/`) và cache tối đa 120 ô bản đồ OSM đã xem (`wc-tiles-v1`).
  - Dữ liệu toilet toàn Nhật Bản được chia theo 8 vùng (`data/toilets/*.json`) và lưới `0.5°×0.5°` (`data/tiles/*.json`) để tải nhanh trên điện thoại, kèm nút **Tải sẵn khu vực dùng offline**.
- **Trợ lý tiếng Nhật, Thời tiết & Cá nhân**:
  - 19 câu giao tiếp theo chủ đề (kèm Romaji, phát âm, phóng to toàn màn hình, sao chép), hướng dẫn cách dùng toilet Nhật và nút bồn cầu.
  - Dự báo thời tiết theo giờ, cảnh báo mưa 1–3 giờ, nắng nóng/sốc nhiệt, tuyết, UV, gió (Open-Meteo + BigDataCloud).
  - Yêu thích, lịch sử tìm kiếm, chế độ sáng/tối (kèm bộ lọc tối cho bản đồ), chia sẻ deep-link địa điểm (`?lat=...&lon=...&name=...`), nút báo lỗi nhanh trên OpenStreetMap và **sao lưu / khôi phục JSON**.

## Cấu trúc mã nguồn

```text
wc/
├── index.html                  # Giao diện 4 tab + hộp thoại bản đồ, camera, khẩn cấp
├── manifest.json               # Cấu hình PWA & lối tắt màn hình chính
├── sw.js                       # Service Worker (SWR, precache 10 ngôn ngữ & Leaflet, tile cache)
├── assets/
│   ├── css/style.css           # Giao diện mobile-first & dark mode
│   ├── vendor/leaflet/         # Leaflet 1.9.4 lưu cục bộ để chạy offline
│   ├── icons/                  # Biểu tượng PWA, iOS, maskable & Open Graph
│   └── js/
│       ├── favorites.js        # LocalStorage, tùy chỉnh trang chủ, xuất/nhập JSON backup
│       ├── speech.js           # Thư viện câu tiếng Nhật & Web Speech API
│       ├── weather.js          # Thời tiết Open-Meteo & cảnh báo
│       ├── jp-addr.js          # Chuyển đổi Kanji/Kana/Romaji & tách địa chỉ OCR
│       ├── camera.js           # Chụp ảnh & nhận diện chữ Tesseract.js (xử lý tại trình duyệt)
│       ├── locate.js           # Phân loại độ chính xác, parse tọa độ, IP tùy chọn, la bàn
│       ├── hours.js            # Parser opening_hours OSM theo giờ Nhật (Asia/Tokyo)
│       ├── geocode.js          # Geocoding đa nguồn (Zipcloud, GSI, Nominatim, Photon)
│       ├── providers.js        # Overpass failover, Nominatim, local fallback, OSRM & LRU cache
│       ├── nearby.js           # Module Địa điểm xung quanh tôi, phân loại 3 mức & bộ lọc
│       ├── maps.js             # UI bản đồ Leaflet, chỉ đường, ghim, la bàn khẩn cấp, chia sẻ
│       └── app.js              # Khởi động, tải lưới offline 0.5°, điều hướng tab & SW update
├── data/
│   ├── index.json              # Chỉ mục 8 vùng & lưới 0.5°×0.5°
│   ├── locations.json          # Cấu hình 20 danh mục tìm kiếm & ga gợi ý
│   ├── languages/*.json        # 10 gói ngôn ngữ đồng bộ khóa
│   ├── toilets/*.json          # Dữ liệu OSM theo 8 vùng Nhật Bản
│   └── tiles/*.json            # Dữ liệu OSM chia nhỏ theo ô 0.5°×0.5°
├── scripts/
│   └── build_toilets.py        # Lọc dữ liệu Geofabrik OSM bằng osmium-tool
├── tests/
│   └── check.mjs               # Bộ kiểm thử tự động (Node.js thuần, không cần phụ thuộc ngoài)
└── .github/workflows/
    ├── ci.yml                  # Chạy tests/check.mjs & py_compile mỗi khi push/PR
    └── update-toilets.yml      # Tự động cập nhật dữ liệu OSM hàng tháng (kèm kiểm định trước push)
```

## Kiểm thử & cập nhật dữ liệu

```bash
# Chạy toàn bộ kiểm thử tự động (yêu cầu Node.js >= 20)
node tests/check.mjs

# Kiểm tra cú pháp script Python
python3 -m py_compile scripts/build_toilets.py

# Tải dữ liệu OSM Nhật Bản mới nhất (yêu cầu osmium-tool)
python3 scripts/build_toilets.py --fetch-regions --out data

# Hoặc chỉ tạo lại lưới 0.5° và data/index.json từ data/toilets/*.json sẵn có
python3 scripts/build_toilets.py --rebuild-tiles --out data
```

## Quyền riêng tư & bản quyền dữ liệu

- Không lưu trữ tọa độ GPS hoặc IP thô lên `localStorage`/`sessionStorage` hay máy chủ riêng; ước tính vị trí theo IP chỉ chạy khi người dùng tự bấm nút.
- Không công khai khóa API bí mật trong mã nguồn.
- Dữ liệu vị trí & nhà vệ sinh: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL). Bản đồ: Leaflet (BSD-2-Clause). Định tuyến: OSRM. Thời tiết: Open-Meteo.
