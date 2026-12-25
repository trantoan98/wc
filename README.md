# WC gần đây – Tìm nhà vệ sinh & tiện ích tại Nhật Bản

Ứng dụng web tiến bộ (PWA) mã nguồn mở giúp tìm nhanh nhà vệ sinh công cộng, nhà vệ sinh bên trong cửa hàng (Konbini, siêu thị, nhà ga, trung tâm thương mại) và tiện ích quanh bạn tại Nhật Bản. Hỗ trợ **10 ngôn ngữ** (Tiếng Việt, 日本語, English, 中文, 한국어, Filipino, नेपाली, Bahasa Indonesia, မြန်မာ, Português BR), cài được trên iPhone & Android và hoạt động ngoại tuyến.

- **Trang trực tuyến**: https://trantoan98.github.io/wc/

## Tính năng chính

- **Địa điểm xung quanh tôi (GPS + OpenStreetMap + OSRM + Google Maps Directions)**:
  - Tìm WC gần nhất (bao gồm `amenity=toilets`, `toilets=yes`, `toilets:access=customers`, Konbini, siêu thị, nhà hàng), Combini, **bãi gửi xe đạp (`駐輪場`)**, **bãi gửi xe 50cc / xe máy (`原付・バイク駐輪場`)**, cây xăng, ATM, bãi đỗ xe, sắp xếp theo quãng đường đi bộ thực tế.
  - Phân loại minh bạch 3 mức: **Công cộng** (đã xác minh), **Khách hàng**, **Chưa xác minh**, kèm 8 bộ lọc cốt lõi (`Tất cả`, `Miễn phí`, `Có phí`, `24h`, `Xe lăn`, `Nam`, `Nữ`, `Đa năng`) và 9 bộ lọc nhanh mở rộng (`Trong giờ OSM`, **`🌙 WC ban đêm (22h–5h)`** ưu tiên 24/7, giờ mở khuya, trạm dừng & Konbini kèm lưu ý minh bạch, `Trong cổng`, `Ngoài cổng`, `Phòng cho con bú`, `Ostomate`, `Bồn ngồi bệt`, `Washlet`, `Ngồi xổm (和式)`).
  - Hiển thị thông tin tầng (`level` / `addr:floor`), cổng soát vé ga (`改札内` / `改札外`), phòng cho con bú, giấy vệ sinh, bồn rửa tay, loại bồn cầu/Washlet và khung giờ hoạt động OSM theo giờ Nhật (`Asia/Tokyo`, chỉ báo trong/ngoài khung giờ khi chuỗi giờ đầy đủ và rõ ràng).
  - Gom cụm marker theo mức zoom trên bản đồ Leaflet, nút nổi **Tìm ở khu vực này**, và nút **Thu gọn / Mở rộng** danh sách kết quả trong mục Địa điểm xung quanh tôi.
  - **Chỉ đường 4 phương tiện, WC dọc tuyến A → B & bãi gửi xe gần đích**: hỗ trợ **Đi bộ**, **Xe đạp** (`OSRM routed-bike`), **Xe máy 50cc / 原付** (Valhalla `motor_scooter` tránh đường cao tốc & thu phí, giới hạn 30 km/h, nhắc rẽ phải 2 bước) và **Ô tô**, kèm **tự động tìm WC dọc tuyến đường** từ dữ liệu lưới offline (`≤ 200m` đi bộ/xe đạp, `≤ 300m` xe 50cc/ô tô, lọc chỉ WC ban đêm, 1 chạm `Ghé WC này` & `Quay lại tuyến`), nút **Tìm bãi gửi xe đạp / xe 50cc gần đích** tránh bị cẩu xe (`撤去`), dẫn đường giọng nói + chuông báo Web Audio và `Wake Lock`.
- **Chế độ "Gấp lắm!" 1 chạm & Thẻ hỗ trợ đặc biệt**:
  - Tự chọn WC phù hợp gần nhất, mở màn hình la bàn có vạch đỉnh **▲ Phía trước điện thoại**, vòng N/E/S/W xoay theo từ kế tuyệt đối, **chuyển màu xanh lá + rung nhẹ** khi đúng hướng và hiện hướng dẫn rõ (`Đúng hướng! Đi thẳng`, `Xoay sang phải/trái ~X°`, `Quay ngược lại`) + cập nhật khoảng cách & thời gian đi bộ theo GPS trực tiếp + đọc câu hỏi WC hoặc phóng to thẻ tiếng Nhật toàn màn hình.
  - Dải nút 1 chạm hỗ trợ **Xe lăn**, **Mẹ & Bé** và **Ostomate** (tìm nhanh WC chuyên biệt hoặc mở ngay thẻ tiếng Nhật lịch sự toàn màn hình).
- **Tìm 597 ga tàu lớn tại Nhật & Chỉ tầng WC trong nhà ga 100% offline (Không mạng · Không GPS)**:
  - Dữ liệu 597 ga lớn tại Nhật từ Wikidata CC0 (`data/stations.json`) hỗ trợ tìm kiếm Kanji / Kana / Romaji / Tiếng Anh ngay cả khi mất mạng.
  - **Chỉ tầng WC, Thang máy & Lối ra trong nhà ga (Offline · Không GPS)**: precache sẵn `data/station-floors.json` (485 ga, 2.294 WC, 869 thang máy tại 280 ga và 1.395 lối ra `出口` tại 227 ga, ~197 KB) từ OpenStreetMap; gồm 3 tab **🚻 WC**, **🛗 Thang máy** và **🚪 Lối ra · 出口** (tìm lọc theo hướng Đông/Tây/Nam/Bắc/Kanji & lọc `♿`), tự gợi ý **thang máy kết nối tầng gần nhất** khi cần đổi tầng, kết hợp **la bàn từ kế offline** và thẻ hỏi tiếng Nhật theo ngữ cảnh (`トイレは何階` / `エレベーター` / `出口`).
  - Nhận diện độ chính xác lai (GPS / Wi-Fi-Di động / thô), dán trực tiếp tọa độ hoặc link Google Maps, chọn ghim trên bản đồ, ước tính vị trí IP tùy chọn (không lưu), nhận diện địa chỉ đa bảng chữ Nhật & OCR bằng camera.
- **Bản đồ ngoại tuyến, dữ liệu lưới 0.25° & Tải sẵn Offline theo Tỉnh**:
  - Tự lưu thư viện Leaflet cục bộ trong repo (`assets/vendor/leaflet/`) và cache **Cache-First** tối đa 120 ô bản đồ OSM đã xem (`wc-tiles-v1`) tuân thủ OSM Tile Usage Policy.
  - Dữ liệu toilet toàn Nhật Bản được chia theo 8 vùng (`data/toilets/*.json`) và lưới chi tiết `0.25°×0.25°` (`data/tiles/*.json`, ~862 ô) để tải nhẹ hơn 50% trên điện thoại, kèm **bộ tải sẵn Offline theo 47 tỉnh Nhật Bản** (chọn nhanh 8 tỉnh phổ biến hoặc danh sách đủ 47 tỉnh, xem trước số ô/số WC/dung lượng KB, thanh tiến trình tải vào `wc-data-v1`, cập nhật hoặc xóa từng tỉnh mà không làm mất ô biên giới dùng chung) ngay trong mục **Toilet gần nhất** và **Quản lý bộ nhớ ngoại tuyến** ở tab Cá nhân.
- **Trợ lý tiếng Nhật, Thời tiết, Cá nhân & SEO**:
  - 19 câu giao tiếp theo chủ đề (kèm Romaji, phát âm, phóng to toàn màn hình, sao chép), hướng dẫn cách dùng toilet Nhật và nút bồn cầu.
  - Dự báo thời tiết theo giờ, cảnh báo mưa 1–3 giờ, nắng nóng/sốc nhiệt, tuyết, UV, gió (Open-Meteo + BigDataCloud) và **thời tiết các tỉnh lân cận** (47 tỉnh Nhật Bản qua 1 truy vấn batch Open-Meteo, chạm để xem chi tiết).
  - Yêu thích, **ghi chú cá nhân cho từng WC** (nhãn nhanh sạch/rộng/vắng/Washlet/cần chìa khóa/nên tránh + ghi chú chữ, lưu cục bộ trên máy & gộp vào file sao lưu JSON), lịch sử tìm kiếm, chế độ sáng/tối (kèm bộ lọc tối cho bản đồ), chia sẻ deep-link ghim đúng WC (`?lat=...&lon=...&name=...`), nút báo lỗi nhanh trên OpenStreetMap và **nút góp ý / báo lỗi GitHub Issues** (không gửi tọa độ GPS).
  - SEO cơ bản: `robots.txt`, `sitemap.xml` (10 ngôn ngữ kèm `xhtml:link` `hreflang` và `x-default`), dữ liệu có cấu trúc JSON-LD `WebApplication` trong `index.html`.

## Cấu trúc mã nguồn

```text
wc/
├── index.html                  # Giao diện 5 tab + JSON-LD WebApplication + hộp thoại bản đồ, camera, khẩn cấp, tầng ga
├── manifest.json               # Cấu hình PWA & lối tắt màn hình chính
├── robots.txt                  # Cho phép thu thập dữ liệu & trỏ tới sitemap.xml
├── sitemap.xml                 # Sitemap 10 ngôn ngữ kèm hreflang alternates
├── sw.js                       # Service Worker (SWR app/data, Cache-First OSM tiles, precache 10 ngôn ngữ, ga & tầng ga offline)
├── assets/
│   ├── css/style.css           # Giao diện mobile-first & dark mode
│   ├── vendor/leaflet/         # Leaflet 1.9.4 lưu cục bộ để chạy offline
│   ├── icons/                  # Biểu tượng PWA, iOS, maskable & Open Graph
│   └── js/
│       ├── favorites.js        # LocalStorage, ghi chú cá nhân WC, xuất/nhập JSON backup, cache manager + tải gói theo tỉnh & góp ý
│       ├── speech.js           # Thư viện câu tiếng Nhật, thẻ phóng to toàn màn hình & Web Speech API
│       ├── prefectures.js      # Dữ liệu 47 tỉnh Nhật Bản, khung tọa độ (bounding boxes), map ô 0.25° & danh sách tỉnh lân cận
│       ├── weather.js          # Thời tiết Open-Meteo, cảnh báo & thời tiết các tỉnh lân cận
│       ├── jp-addr.js          # Chuyển đổi Kanji/Kana/Romaji & tách địa chỉ OCR
│       ├── camera.js           # Chụp ảnh & nhận diện chữ Tesseract.js (tự dọn worker khi nhàn rỗi)
│       ├── locate.js           # Phân loại độ chính xác, parse tọa độ, IP tùy chọn, la bàn tuyệt đối
│       ├── hours.js            # Parser opening_hours OSM & kiểm tra khung giờ ban đêm (Asia/Tokyo)
│       ├── stations.js         # Tra cứu 597 ga tàu lớn tại Nhật 100% offline (Kanji/Kana/Romaji/Anh)
│       ├── geocode.js          # Geocoding đa nguồn (Offline stations, Zipcloud, GSI, Nominatim, Photon)
│       ├── providers.js        # Overpass đa máy chủ + QLever dự phòng, Nominatim, local fallback, OSRM/Valhalla, WC dọc tuyến & clustering
│       ├── voice-nav.js        # Dẫn đường giọng nói, chuông Web Audio, cài đặt tốc độ/âm lượng/tên đường & Wake Lock
│       ├── nearby.js           # Module Địa điểm xung quanh tôi (WC, Konbini, gửi xe đạp/50cc, cây xăng, ATM, bãi đỗ), phân loại 3 mức & bộ lọc
│       ├── maps.js             # UI bản đồ Leaflet, cụm marker, chỉ đường 4 chế độ + WC dọc tuyến + bãi gửi xe gần đích
│       ├── emergency.js        # Chế độ la bàn khẩn cấp (chỉ báo đúng hướng xanh lá) & thẻ hỗ trợ đặc biệt
│       ├── station-floors.js   # Tra cứu tầng WC, thang máy & lối ra (出口) trong nhà ga 100% offline + la bàn từ kế
│       └── app.js              # Khởi động, bộ tải gói offline theo 47 tỉnh (WCOfflinePacks), lưới 0.25°, điều hướng tab & SW update
├── data/
│   ├── index.json              # Chỉ mục 8 vùng & lưới 0.25°×0.25°
│   ├── locations.json          # Cấu hình 22 danh mục tìm kiếm (gồm gửi xe đạp & xe 50cc) & ga gợi ý
│   ├── stations.json           # 597 ga tàu lớn tại Nhật (Wikidata CC0) dùng offline
│   ├── station-floors.json     # Chỉ mục tầng WC, thang máy & lối ra (出口) tại 485 ga tàu Nhật Bản (~197 KB, precache offline)
│   ├── languages/*.json        # 10 gói ngôn ngữ đồng bộ khóa
│   ├── toilets/*.json          # Dữ liệu OSM theo 8 vùng Nhật Bản
│   └── tiles/*.json            # Dữ liệu OSM chia nhỏ theo ô 0.25°×0.25°
├── scripts/
│   ├── build_toilets.py        # Lọc dữ liệu Geofabrik OSM bằng osmium-tool & xuất lưới 0.25°
│   ├── build_stations.py       # Xây dựng danh sách ga tàu Nhật Bản offline từ Wikidata SPARQL (CC0)
│   └── build_station_floors.py # Tạo chỉ mục tầng WC, thang máy & lối ra (出口) offline (data/station-floors.json)
├── tests/
│   └── check.mjs               # Bộ kiểm thử tự động & mock-fetch failover (Node.js thuần)
└── .github/workflows/
    ├── ci.yml                  # Chạy tests/check.mjs & py_compile mỗi khi push/PR
    └── update-toilets.yml      # Tự động cập nhật dữ liệu OSM hàng tháng (kèm kiểm định trước push)
```

## Kiểm thử & cập nhật dữ liệu

```bash
# Chạy toàn bộ kiểm thử tự động (yêu cầu Node.js >= 20)
node tests/check.mjs

# Kiểm tra cú pháp script Python
python3 -m py_compile scripts/build_toilets.py scripts/build_stations.py scripts/build_station_floors.py

# Tải dữ liệu OSM Nhật Bản mới nhất (yêu cầu osmium-tool)
python3 scripts/build_toilets.py --fetch-regions --out data

# Tạo lại chỉ mục tầng WC, thang máy & lối ra trong nhà ga offline
python3 scripts/build_station_floors.py --fetch-access --out data/station-floors.json

# Hoặc chỉ tạo lại lưới 0.25° và data/index.json từ data/toilets/*.json sẵn có
python3 scripts/build_toilets.py --rebuild-tiles --out data

# Cập nhật danh sách ga tàu Nhật Bản offline (Wikidata CC0)
python3 scripts/build_stations.py --out data/stations.json

# Tạo lưới 0.25° nơi lánh nạn động đất/thiên tai (nguồn mở GSI 国土地理院)
python3 scripts/build_shelters.py --input hinanbasho.geojson --out data/shelters
```

## Quyền riêng tư & bản quyền dữ liệu

- Không lưu trữ tọa độ GPS hoặc IP thô lên `localStorage`/`sessionStorage` hay máy chủ riêng; ước tính vị trí theo IP chỉ chạy khi người dùng tự bấm nút.
- Không công khai khóa API bí mật trong mã nguồn.
- **Mã nguồn**: giấy phép **MIT** — xem chi tiết tại [`LICENSE`](LICENSE).
- **Dữ liệu vị trí & nhà vệ sinh**: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) — giấy phép **ODbL 1.0** (Open Database License, Share-Alike).
- **Dữ liệu ga offline**: Wikidata (**CC0 1.0**).
- **Dữ liệu nơi lánh nạn (khi sinh bằng `scripts/build_shelters.py`)**: 出典：国土地理院（指定緊急避難場所・指定避難所データ）.
- **Bản đồ**: Leaflet (BSD-2-Clause). **Định tuyến**: OSRM / Valhalla. **Thời tiết**: Open-Meteo.

