/* Tìm địa chỉ bất kỳ, tìm tiện ích xung quanh & chỉ đường trực tiếp trong app (OpenStreetMap + Leaflet + OSRM) */
(function () {
  'use strict';

  var LEAFLET_CSS = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.min.css';
  var LEAFLET_JS  = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.min.js';
  var LEAFLET_JS_FALLBACK = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
  var OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
  var NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
  var OSRM_FOOT = 'https://routing.openstreetmap.de/routed-foot/route/v1/foot/';
  var OSRM_CAR  = 'https://routing.openstreetmap.de/routed-car/route/v1/driving/';
  var OSRM_CAR_FALLBACK = 'https://router.project-osrm.org/route/v1/driving/';
  var MAX_RESULTS = 15;

  var I18N = {
    vi: {
      addrPlaceholder: 'Nhập địa chỉ để tìm quanh đó (vd: 新宿駅, Shibuya)…',
      addrSearchBtn: 'Tìm',
      useGpsBtn: 'Dùng GPS hiện tại',
      searchingAddr: 'Đang tìm địa chỉ…',
      addrNotFound: 'Không tìm thấy địa chỉ này. Thử thêm tên quận, thành phố hoặc tên ga.',
      addrError: 'Không kết nối được dịch vụ tìm địa chỉ. Vui lòng thử lại.',
      originGps: 'Vị trí hiện tại (GPS)',
      originCustom: 'Đang tìm quanh:',
      pickAddr: 'Chọn đúng địa chỉ:',
      routeToAddr: 'Chỉ đường tới đây',
      gpsRequiredTitle: 'Chưa có vị trí xuất phát',
      gpsRequiredHint: 'Bạn chưa bật quyền vị trí GPS. Hãy nhập một địa chỉ bất kỳ để tìm xung quanh ngay:',
      mapClose: 'Đóng',
      searchingPlaces: 'Đang tìm địa điểm xung quanh…',
      foundCount: 'Tìm thấy {n} địa điểm gần nhất',
      radiusLabel: 'bán kính {r}',
      noPlacesFound: 'Chưa tìm thấy địa điểm phù hợp quanh vị trí này.',
      unnamedPlace: 'Không rõ tên',
      openGmapsFallback: 'Mở bằng Google Maps ↗',
      directionsBtn: 'Chỉ đường',
      backToList: '← Quay lại danh sách',
      badge24h: '24/7',
      badgeWheelchair: '♿ Xe lăn',
      badgeFree: 'Miễn phí',
      askStaffShort: 'Xem câu tiếng Nhật',
      retryBtn: 'Thử lại',
      mapLibError: 'Không tải được bản đồ. Kiểm tra mạng hoặc mở Google Maps bên dưới.',
      offlineMapMsg: 'Đang không có mạng nên chưa tìm được địa điểm và bản đồ. Bạn vẫn có thể xem câu tiếng Nhật bên ngoài.',
      modeWalk: '🚶 Đi bộ',
      modeDrive: '🚗 Lái xe',
      routingLoading: 'Đang tính đường đi…',
      straightLineNote: 'Tạm chưa lấy được đường chi tiết — hiển thị hướng thẳng đến nơi ({dir}).',
      followGps: 'Theo dõi GPS',
      followingGps: 'Đang theo dõi',
      minShort: 'phút',
      hrShort: 'giờ',
      stepDepart: 'Xuất phát',
      stepArrive: 'Đã đến nơi',
      stepContinue: 'Đi thẳng',
      stepTurnRight: 'Rẽ phải',
      stepTurnLeft: 'Rẽ trái',
      stepSlightRight: 'Chếch sang phải',
      stepSlightLeft: 'Chếch sang trái',
      stepSharpRight: 'Rẽ gấp sang phải',
      stepSharpLeft: 'Rẽ gấp sang trái',
      stepUturn: 'Quay đầu lại',
      stepRoundabout: 'Đi vào vòng xuyến',
      stepOnStreet: 'vào {s}',
      gettingGps: 'Đang xác định vị trí GPS…',
      dirN: 'Bắc', dirNE: 'Đông Bắc', dirE: 'Đông', dirSE: 'Đông Nam',
      dirS: 'Nam', dirSW: 'Tây Nam', dirW: 'Tây', dirNW: 'Tây Bắc',
      addrSetToast: 'Đã đặt điểm tìm kiếm'
    },
    ja: {
      addrPlaceholder: '住所や駅名を入力して周辺検索（例：新宿駅）…',
      addrSearchBtn: '検索',
      useGpsBtn: '現在地(GPS)',
      searchingAddr: '住所を検索中…',
      addrNotFound: '住所が見つかりませんでした。市区町村や駅名を追加してお試しください。',
      addrError: '住所検索サービスに接続できませんでした。もう一度お試しください。',
      originGps: '現在地（GPS）',
      originCustom: '検索中心：',
      pickAddr: '該当する住所を選択：',
      routeToAddr: 'ここへの道順',
      gpsRequiredTitle: '出発地がまだありません',
      gpsRequiredHint: '位置情報が許可されていません。住所や駅名を入力して周辺を検索できます：',
      mapClose: '閉じる',
      searchingPlaces: '周辺を検索しています…',
      foundCount: '近い順に {n} 件見つかりました',
      radiusLabel: '半径 {r}',
      noPlacesFound: '周辺で該当する場所が見つかりませんでした。',
      unnamedPlace: '名称なし',
      openGmapsFallback: 'Google マップで開く ↗',
      directionsBtn: '道順',
      backToList: '← 一覧へ戻る',
      badge24h: '24時間',
      badgeWheelchair: '♿ バリアフリー',
      badgeFree: '無料',
      askStaffShort: '日本語フレーズを見る',
      retryBtn: '再試行',
      mapLibError: '地図を読み込めませんでした。通信状態を確認するか、Google マップをご利用ください。',
      offlineMapMsg: 'オフラインのため検索・地図を表示できません。日本語フレーズはそのまま使えます。',
      modeWalk: '🚶 徒歩',
      modeDrive: '🚗 車',
      routingLoading: 'ルートを計算中…',
      straightLineNote: '詳細ルートを取得できませんでした。直線方向を表示しています（{dir}）。',
      followGps: '現在地を追跡',
      followingGps: '追跡中',
      minShort: '分',
      hrShort: '時間',
      stepDepart: '出発',
      stepArrive: '目的地に到着',
      stepContinue: '直進',
      stepTurnRight: '右折',
      stepTurnLeft: '左折',
      stepSlightRight: 'やや右へ',
      stepSlightLeft: 'やや左へ',
      stepSharpRight: '右へ大きく曲がる',
      stepSharpLeft: '左へ大きく曲がる',
      stepUturn: 'Uターン',
      stepRoundabout: 'ロータリーに入る',
      stepOnStreet: '（{s}）',
      gettingGps: 'GPS位置を取得中…',
      dirN: '北', dirNE: '北東', dirE: '東', dirSE: '南東',
      dirS: '南', dirSW: '南西', dirW: '西', dirNW: '北西',
      addrSetToast: '検索場所を設定しました'
    },
    en: {
      addrPlaceholder: 'Enter any address to search nearby (e.g. Shinjuku)…',
      addrSearchBtn: 'Search',
      useGpsBtn: 'Use GPS',
      searchingAddr: 'Searching address…',
      addrNotFound: 'Address not found. Try adding a ward, city, or station name.',
      addrError: 'Could not reach the address search service. Please try again.',
      originGps: 'Current location (GPS)',
      originCustom: 'Searching near:',
      pickAddr: 'Choose an address:',
      routeToAddr: 'Directions here',
      gpsRequiredTitle: 'No starting location yet',
      gpsRequiredHint: 'GPS permission is unavailable. Enter any address below to search nearby:',
      mapClose: 'Close',
      searchingPlaces: 'Searching nearby places…',
      foundCount: 'Found {n} closest places',
      radiusLabel: 'within {r}',
      noPlacesFound: 'No matching places found around this location.',
      unnamedPlace: 'Unnamed place',
      openGmapsFallback: 'Open in Google Maps ↗',
      directionsBtn: 'Directions',
      backToList: '← Back to list',
      badge24h: '24/7',
      badgeWheelchair: '♿ Wheelchair',
      badgeFree: 'Free',
      askStaffShort: 'Japanese phrases',
      retryBtn: 'Retry',
      mapLibError: 'Could not load the map. Check your connection or open Google Maps below.',
      offlineMapMsg: 'You are offline, so nearby search and map tiles are unavailable. Japanese phrases still work.',
      modeWalk: '🚶 Walk',
      modeDrive: '🚗 Drive',
      routingLoading: 'Calculating route…',
      straightLineNote: 'Detailed route unavailable — showing straight-line direction ({dir}).',
      followGps: 'Follow GPS',
      followingGps: 'Following',
      minShort: 'min',
      hrShort: 'hr',
      stepDepart: 'Head out',
      stepArrive: 'Arrive at destination',
      stepContinue: 'Continue straight',
      stepTurnRight: 'Turn right',
      stepTurnLeft: 'Turn left',
      stepSlightRight: 'Bear right',
      stepSlightLeft: 'Bear left',
      stepSharpRight: 'Sharp right',
      stepSharpLeft: 'Sharp left',
      stepUturn: 'Make a U-turn',
      stepRoundabout: 'Enter roundabout',
      stepOnStreet: 'onto {s}',
      gettingGps: 'Getting GPS location…',
      dirN: 'North', dirNE: 'Northeast', dirE: 'East', dirSE: 'Southeast',
      dirS: 'South', dirSW: 'Southwest', dirW: 'West', dirNW: 'Northwest',
      addrSetToast: 'Search location updated'
    },
    zh: {
      addrPlaceholder: '输入任意地址搜索周边（如：新宿站、涩谷）…',
      addrSearchBtn: '搜索',
      useGpsBtn: '使用 GPS',
      searchingAddr: '正在搜索地址…',
      addrNotFound: '未找到该地址。请尝试加上区、市或车站名称。',
      addrError: '无法连接地址搜索服务，请重试。',
      originGps: '当前位置（GPS）',
      originCustom: '当前搜索中心：',
      pickAddr: '请选择正确地址：',
      routeToAddr: '导航到这里',
      gpsRequiredTitle: '尚未获取出发位置',
      gpsRequiredHint: '未获得 GPS 定位权限。请输入任意地址以搜索周边：',
      mapClose: '关闭',
      searchingPlaces: '正在搜索附近地点…',
      foundCount: '找到最近的 {n} 个地点',
      radiusLabel: '半径 {r}',
      noPlacesFound: '此位置附近未找到符合条件的地点。',
      unnamedPlace: '未命名地点',
      openGmapsFallback: '在 Google 地图中打开 ↗',
      directionsBtn: '路线导航',
      backToList: '← 返回列表',
      badge24h: '24小时',
      badgeWheelchair: '♿ 无障碍',
      badgeFree: '免费',
      askStaffShort: '查看日语短语',
      retryBtn: '重试',
      mapLibError: '地图加载失败，请检查网络或打开下方 Google 地图。',
      offlineMapMsg: '当前离线，无法加载搜索结果和地图。您仍可查看日语短语。',
      modeWalk: '🚶 步行',
      modeDrive: '🚗 驾车',
      routingLoading: '正在规划路线…',
      straightLineNote: '暂无法获取详细路线，已显示直线方向（{dir}）。',
      followGps: '实时跟随',
      followingGps: '跟随中',
      minShort: '分钟',
      hrShort: '小时',
      stepDepart: '出发',
      stepArrive: '到达目的地',
      stepContinue: '直行',
      stepTurnRight: '右转',
      stepTurnLeft: '左转',
      stepSlightRight: '稍向右转',
      stepSlightLeft: '稍向左转',
      stepSharpRight: '向右急转',
      stepSharpLeft: '向左急转',
      stepUturn: '掉头',
      stepRoundabout: '进入环岛',
      stepOnStreet: '进入 {s}',
      gettingGps: '正在获取 GPS 位置…',
      dirN: '北', dirNE: '东北', dirE: '东', dirSE: '东南',
      dirS: '南', dirSW: '西南', dirW: '西', dirNW: '西北',
      addrSetToast: '已更新搜索位置'
    },
    ko: {
      addrPlaceholder: '주변을 검색할 주소·역 입력 (예: 新宿駅, 시부야)…',
      addrSearchBtn: '검색',
      useGpsBtn: 'GPS 사용',
      searchingAddr: '주소 검색 중…',
      addrNotFound: '주소를 찾지 못했습니다. 구/시 이름이나 역 이름을 추가해 보세요.',
      addrError: '주소 검색 서비스에 연결할 수 없습니다. 다시 시도해 주세요.',
      originGps: '현재 위치 (GPS)',
      originCustom: '검색 기준:',
      pickAddr: '정확한 주소를 선택하세요:',
      routeToAddr: '여기로 길찾기',
      gpsRequiredTitle: '출발 위치가 없습니다',
      gpsRequiredHint: 'GPS 권한이 없습니다. 아래에 주소를 입력해 주변을 검색하세요:',
      mapClose: '닫기',
      searchingPlaces: '주변 장소 검색 중…',
      foundCount: '가까운 장소 {n}곳을 찾았습니다',
      radiusLabel: '반경 {r}',
      noPlacesFound: '이 위치 주변에서 해당하는 장소를 찾지 못했습니다.',
      unnamedPlace: '이름 없음',
      openGmapsFallback: 'Google 지도로 열기 ↗',
      directionsBtn: '길찾기',
      backToList: '← 목록으로',
      badge24h: '24시간',
      badgeWheelchair: '♿ 휠체어',
      badgeFree: '무료',
      askStaffShort: '일본어 문장 보기',
      retryBtn: '다시 시도',
      mapLibError: '지도를 불러오지 못했습니다. 네트워크를 확인하거나 Google 지도를 열어주세요.',
      offlineMapMsg: '오프라인 상태라 검색과 지도를 불러올 수 없습니다. 일본어 문장은 계속 사용 가능합니다.',
      modeWalk: '🚶 도보',
      modeDrive: '🚗 운전',
      routingLoading: '경로 계산 중…',
      straightLineNote: '상세 경로를 불러오지 못해 직선 방향을 표시합니다 ({dir}).',
      followGps: 'GPS 추적',
      followingGps: '추적 중',
      minShort: '분',
      hrShort: '시간',
      stepDepart: '출발',
      stepArrive: '목적지 도착',
      stepContinue: '직진',
      stepTurnRight: '우회전',
      stepTurnLeft: '좌회전',
      stepSlightRight: '오른쪽 방향',
      stepSlightLeft: '왼쪽 방향',
      stepSharpRight: '오른쪽으로 급회전',
      stepSharpLeft: '왼쪽으로 급회전',
      stepUturn: '유턴',
      stepRoundabout: '로터리 진입',
      stepOnStreet: '({s} 방면)',
      gettingGps: 'GPS 위치 확인 중…',
      dirN: '북쪽', dirNE: '북동쪽', dirE: '동쪽', dirSE: '남동쪽',
      dirS: '남쪽', dirSW: '남서쪽', dirW: '서쪽', dirNW: '북서쪽',
      addrSetToast: '검색 위치가 설정되었습니다'
    },
    fil: {
      addrPlaceholder: 'Maglagay ng address para maghanap (hal. Shinjuku)…',
      addrSearchBtn: 'Hanapin',
      useGpsBtn: 'Gamitin GPS',
      searchingAddr: 'Hinahanap ang address…',
      addrNotFound: 'Hindi mahanap ang address. Subukang idagdag ang lungsod o istasyon.',
      addrError: 'Hindi makakonekta sa serbisyo ng paghahanap. Pakisubukan muli.',
      originGps: 'Kasalukuyang lokasyon (GPS)',
      originCustom: 'Naghahanap malapit sa:',
      pickAddr: 'Piliin ang tamang address:',
      routeToAddr: 'Direksyon dito',
      gpsRequiredTitle: 'Wala pang simulang lokasyon',
      gpsRequiredHint: 'Walang pahintulot sa GPS. Maglagay ng anumang address sa ibaba:',
      mapClose: 'Isara',
      searchingPlaces: 'Hinahanap ang mga malapit na lugar…',
      foundCount: 'May {n} pinakamalapit na lugar',
      radiusLabel: 'saklaw {r}',
      noPlacesFound: 'Walang nahanap na lugar malapit sa lokasyong ito.',
      unnamedPlace: 'Walang pangalan',
      openGmapsFallback: 'Buksan sa Google Maps ↗',
      directionsBtn: 'Direksyon',
      backToList: '← Bumalik sa listahan',
      badge24h: '24/7',
      badgeWheelchair: '♿ Wheelchair',
      badgeFree: 'Libre',
      askStaffShort: 'Pariralang Hapon',
      retryBtn: 'Subukan muli',
      mapLibError: 'Hindi ma-load ang mapa. Suriin ang internet o buksan ang Google Maps.',
      offlineMapMsg: 'Walang internet ngayon kaya hindi ma-load ang mapa. Magagamit pa rin ang pariralang Hapon.',
      modeWalk: '🚶 Lakad',
      modeDrive: '🚗 Kotse',
      routingLoading: 'Kinakalkula ang ruta…',
      straightLineNote: 'Hindi makuha ang detalyadong ruta — ipinapakita ang tuwid na direksyon ({dir}).',
      followGps: 'Sundan ang GPS',
      followingGps: 'Sinusundan',
      minShort: 'min',
      hrShort: 'oras',
      stepDepart: 'Umalis',
      stepArrive: 'Dumating sa destinasyon',
      stepContinue: 'Dumiretso',
      stepTurnRight: 'Kumanan',
      stepTurnLeft: 'Kumaliwa',
      stepSlightRight: 'Bahagyang kumanan',
      stepSlightLeft: 'Bahagyang kumaliwa',
      stepSharpRight: 'Matinding kanan',
      stepSharpLeft: 'Matinding kaliwa',
      stepUturn: 'Mag-U-turn',
      stepRoundabout: 'Pumasok sa rotonda',
      stepOnStreet: 'papuntang {s}',
      gettingGps: 'Kinukuha ang GPS…',
      dirN: 'Hilaga', dirNE: 'Hilagang-silangan', dirE: 'Silangan', dirSE: 'Timog-silangan',
      dirS: 'Timog', dirSW: 'Timog-kanluran', dirW: 'Kanluran', dirNW: 'Hilagang-kanluran',
      addrSetToast: 'Na-update ang lokasyon'
    },
    ne: {
      addrPlaceholder: 'खोज्नको लागि कुनै ठेगाना लेख्नुहोस् (जस्तै: 新宿駅)…',
      addrSearchBtn: 'खोज्नुहोस्',
      useGpsBtn: 'GPS प्रयोग',
      searchingAddr: 'ठेगाना खोजिँदैछ…',
      addrNotFound: 'ठेगाना भेटिएन। सहर, वार्ड वा स्टेसनको नाम थपेर प्रयास गर्नुहोस्।',
      addrError: 'ठेगाना खोज सेवामा जडान हुन सकेन। पुनः प्रयास गर्नुहोस्।',
      originGps: 'हालको स्थान (GPS)',
      originCustom: 'खोज केन्द्र:',
      pickAddr: 'सही ठेगाना छान्नुहोस्:',
      routeToAddr: 'यहाँसम्म बाटो देखाउनुहोस्',
      gpsRequiredTitle: 'सुरुआती स्थान उपलब्ध छैन',
      gpsRequiredHint: 'GPS अनुमति छैन। वरिपरि खोज्न तल कुनै ठेगाना लेख्नुहोस्:',
      mapClose: 'बन्द गर्नुहोस्',
      searchingPlaces: 'नजिकका स्थानहरू खोजिँदैछ…',
      foundCount: 'नजिकैका {n} स्थान भेटिए',
      radiusLabel: '{r} भित्र',
      noPlacesFound: 'यो स्थान वरिपरि मिल्दो ठाउँ भेटिएन।',
      unnamedPlace: 'नाम नभएको स्थान',
      openGmapsFallback: 'Google Maps मा खोल्नुहोस् ↗',
      directionsBtn: 'बाटो',
      backToList: '← सूचीमा फर्कनुहोस्',
      badge24h: '२४/७',
      badgeWheelchair: '♿ ह्विलचेयर',
      badgeFree: 'निःशुल्क',
      askStaffShort: 'जापानी वाक्य हेर्नुहोस्',
      retryBtn: 'पुनः प्रयास',
      mapLibError: 'नक्सा लोड हुन सकेन। इन्टरनेट जाँच गर्नुहोस् वा Google Maps खोल्नुहोस्।',
      offlineMapMsg: 'अफलाइन भएकाले खोज र नक्सा चल्दैन। जापानी वाक्यहरू प्रयोग गर्न सक्नुहुन्छ।',
      modeWalk: '🚶 हिँडेर',
      modeDrive: '🚗 गाडीमा',
      routingLoading: 'बाटो गणना हुँदैछ…',
      straightLineNote: 'विस्तृत बाटो पाउन सकिएन — सिधा दिशा देखाइएको छ ({dir})।',
      followGps: 'GPS पछ्याउनुहोस्',
      followingGps: 'पछ्याइँदैछ',
      minShort: 'मिनेट',
      hrShort: 'घण्टा',
      stepDepart: 'सुरु गर्नुहोस्',
      stepArrive: 'गन्तव्यमा पुग्नुभयो',
      stepContinue: 'सिधा जानुहोस्',
      stepTurnRight: 'दायाँ मोड्नुहोस्',
      stepTurnLeft: 'बायाँ मोड्नुहोस्',
      stepSlightRight: 'अलि दायाँ',
      stepSlightLeft: 'अलि बायाँ',
      stepSharpRight: 'तीव्र दायाँ',
      stepSharpLeft: 'तीव्र बायाँ',
      stepUturn: 'यू-टर्न लिनुहोस्',
      stepRoundabout: 'गोलचक्करमा प्रवेश गर्नुहोस्',
      stepOnStreet: '({s} तर्फ)',
      gettingGps: 'GPS स्थान लिँदैछ…',
      dirN: 'उत्तर', dirNE: 'उत्तर-पूर्व', dirE: 'पूर्व', dirSE: 'दक्षिण-पूर्व',
      dirS: 'दक्षिण', dirSW: 'दक्षिण-पश्चिम', dirW: 'पश्चिम', dirNW: 'उत्तर-पश्चिम',
      addrSetToast: 'खोज स्थान अपडेट भयो'
    },
    id: {
      addrPlaceholder: 'Masukkan alamat untuk cari sekitar (mis. Shinjuku)…',
      addrSearchBtn: 'Cari',
      useGpsBtn: 'Pakai GPS',
      searchingAddr: 'Mencari alamat…',
      addrNotFound: 'Alamat tidak ditemukan. Coba tambahkan kota atau nama stasiun.',
      addrError: 'Tidak dapat terhubung ke layanan pencarian alamat. Coba lagi.',
      originGps: 'Lokasi saat ini (GPS)',
      originCustom: 'Mencari di sekitar:',
      pickAddr: 'Pilih alamat yang tepat:',
      routeToAddr: 'Rute ke sini',
      gpsRequiredTitle: 'Belum ada lokasi awal',
      gpsRequiredHint: 'Izin GPS belum tersedia. Masukkan alamat di bawah untuk mencari di sekitarnya:',
      mapClose: 'Tutup',
      searchingPlaces: 'Mencari tempat terdekat…',
      foundCount: 'Ditemukan {n} tempat terdekat',
      radiusLabel: 'radius {r}',
      noPlacesFound: 'Tidak ditemukan tempat yang sesuai di sekitar lokasi ini.',
      unnamedPlace: 'Tanpa nama',
      openGmapsFallback: 'Buka di Google Maps ↗',
      directionsBtn: 'Rute',
      backToList: '← Kembali ke daftar',
      badge24h: '24 jam',
      badgeWheelchair: '♿ Kursi roda',
      badgeFree: 'Gratis',
      askStaffShort: 'Frasa Jepang',
      retryBtn: 'Coba lagi',
      mapLibError: 'Peta gagal dimuat. Periksa koneksi atau buka Google Maps di bawah.',
      offlineMapMsg: 'Sedang offline sehingga pencarian dan peta belum bisa dimuat. Frasa Jepang tetap bisa dibuka.',
      modeWalk: '🚶 Jalan kaki',
      modeDrive: '🚗 Berkendara',
      routingLoading: 'Menghitung rute…',
      straightLineNote: 'Rute detail belum tersedia — menampilkan arah garis lurus ({dir}).',
      followGps: 'Ikuti GPS',
      followingGps: 'Mengikuti',
      minShort: 'mnt',
      hrShort: 'jam',
      stepDepart: 'Mulai jalan',
      stepArrive: 'Tiba di tujuan',
      stepContinue: 'Lurus terus',
      stepTurnRight: 'Belok kanan',
      stepTurnLeft: 'Belok kiri',
      stepSlightRight: 'Agak ke kanan',
      stepSlightLeft: 'Agak ke kiri',
      stepSharpRight: 'Belok tajam ke kanan',
      stepSharpLeft: 'Belok tajam ke kiri',
      stepUturn: 'Putar balik',
      stepRoundabout: 'Masuk bundaran',
      stepOnStreet: 'ke {s}',
      gettingGps: 'Mengambil lokasi GPS…',
      dirN: 'Utara', dirNE: 'Timur Laut', dirE: 'Timur', dirSE: 'Tenggara',
      dirS: 'Selatan', dirSW: 'Barat Daya', dirW: 'Barat', dirNW: 'Barat Laut',
      addrSetToast: 'Lokasi pencarian diperbarui'
    },
    my: {
      addrPlaceholder: 'အနီးနားရှာရန် လိပ်စာထည့်ပါ (ဥပမာ: 新宿駅)…',
      addrSearchBtn: 'ရှာရန်',
      useGpsBtn: 'GPS သုံးရန်',
      searchingAddr: 'လိပ်စာ ရှာနေသည်…',
      addrNotFound: 'လိပ်စာ မတွေ့ပါ။ မြို့နယ် သို့မဟုတ် ဘူတာအမည် ထပ်ထည့်စမ်းပါ။',
      addrError: 'လိပ်စာရှာဖွေရေးသို့ မချိတ်ဆက်နိုင်ပါ။ ထပ်စမ်းပါ။',
      originGps: 'လက်ရှိတည်နေရာ (GPS)',
      originCustom: 'ရှာနေသည့်နေရာ:',
      pickAddr: 'မှန်ကန်သော လိပ်စာကို ရွေးပါ:',
      routeToAddr: 'ဤနေရာသို့ လမ်းညွှန်',
      gpsRequiredTitle: 'စတင်မည့်တည်နေရာ မရှိသေးပါ',
      gpsRequiredHint: 'GPS ခွင့်ပြုချက် မရှိပါ။ အောက်တွင် လိပ်စာတစ်ခုထည့်ပြီး အနီးနားရှာပါ:',
      mapClose: 'ပိတ်ရန်',
      searchingPlaces: 'အနီးနားနေရာများ ရှာနေသည်…',
      foundCount: 'အနီးဆုံးနေရာ {n} ခု တွေ့ရှိပါသည်',
      radiusLabel: '{r} အတွင်း',
      noPlacesFound: 'ဤနေရာအနီးတွင် ကိုက်ညီသောနေရာ မတွေ့ပါ။',
      unnamedPlace: 'အမည်မပါ',
      openGmapsFallback: 'Google Maps ဖြင့် ဖွင့်ရန် ↗',
      directionsBtn: 'လမ်းညွှန်',
      backToList: '← စာရင်းသို့ ပြန်သွားရန်',
      badge24h: '၂၄ နာရီ',
      badgeWheelchair: '♿ ဘီးတပ်ကုလားထိုင်',
      badgeFree: 'အခမဲ့',
      askStaffShort: 'ဂျပန်စကားကြည့်ရန်',
      retryBtn: 'ထပ်စမ်းရန်',
      mapLibError: 'မြေပုံမဖွင့်နိုင်ပါ။ အင်တာနက်စစ်ပါ သို့မဟုတ် Google Maps ဖွင့်ပါ။',
      offlineMapMsg: 'အင်တာနက်မရှိသဖြင့် ရှာဖွေမှုနှင့် မြေပုံမပြနိုင်ပါ။ ဂျပန်စကားများကို ကြည့်နိုင်ဆဲဖြစ်သည်။',
      modeWalk: '🚶 လမ်းလျှောက်',
      modeDrive: '🚗 ကားဖြင့်',
      routingLoading: 'လမ်းကြောင်းတွက်နေသည်…',
      straightLineNote: 'အသေးစိတ်လမ်းကြောင်း မရသေးပါ — တိုက်ရိုက်ဦးတည်ရာ ပြထားသည် ({dir})။',
      followGps: 'GPS လိုက်ရန်',
      followingGps: 'လိုက်နေသည်',
      minShort: 'မိနစ်',
      hrShort: 'နာရီ',
      stepDepart: 'ထွက်ခွာရန်',
      stepArrive: 'ရောက်ရှိပါပြီ',
      stepContinue: 'တည့်တည့်သွားပါ',
      stepTurnRight: 'ညာကွေ့ပါ',
      stepTurnLeft: 'ဘယ်ကွေ့ပါ',
      stepSlightRight: 'ညာဘက်အနည်းငယ်ယိုင်ပါ',
      stepSlightLeft: 'ဘယ်ဘက်အနည်းငယ်ယိုင်ပါ',
      stepSharpRight: 'ညာဘက်အပြင်းကွေ့ပါ',
      stepSharpLeft: 'ဘယ်ဘက်အပြင်းကွေ့ပါ',
      stepUturn: 'နောက်ပြန်ကွေ့ပါ',
      stepRoundabout: 'အဝိုင်းထဲဝင်ပါ',
      stepOnStreet: '({s} သို့)',
      gettingGps: 'GPS ရယူနေသည်…',
      dirN: 'မြောက်', dirNE: 'အရှေ့မြောက်', dirE: 'အရှေ့', dirSE: 'အရှေ့တောင်',
      dirS: 'တောင်', dirSW: 'အနောက်တောင်', dirW: 'အနောက်', dirNW: 'အနောက်မြောက်',
      addrSetToast: 'ရှာဖွေမည့်နေရာ ပြောင်းပြီးပါပြီ'
    },
    'pt-BR': {
      addrPlaceholder: 'Digite um endereço para buscar perto (ex.: Shinjuku)…',
      addrSearchBtn: 'Buscar',
      useGpsBtn: 'Usar GPS',
      searchingAddr: 'Buscando endereço…',
      addrNotFound: 'Endereço não encontrado. Tente incluir bairro, cidade ou estação.',
      addrError: 'Não foi possível acessar a busca de endereços. Tente novamente.',
      originGps: 'Localização atual (GPS)',
      originCustom: 'Buscando perto de:',
      pickAddr: 'Escolha o endereço correto:',
      routeToAddr: 'Rota até aqui',
      gpsRequiredTitle: 'Sem localização inicial',
      gpsRequiredHint: 'Sem permissão de GPS. Digite um endereço abaixo para buscar ao redor:',
      mapClose: 'Fechar',
      searchingPlaces: 'Buscando lugares próximos…',
      foundCount: '{n} lugares mais próximos encontrados',
      radiusLabel: 'raio de {r}',
      noPlacesFound: 'Nenhum lugar encontrado perto deste endereço.',
      unnamedPlace: 'Sem nome',
      openGmapsFallback: 'Abrir no Google Maps ↗',
      directionsBtn: 'Rota',
      backToList: '← Voltar à lista',
      badge24h: '24h',
      badgeWheelchair: '♿ Cadeirante',
      badgeFree: 'Grátis',
      askStaffShort: 'Frases em japonês',
      retryBtn: 'Tentar de novo',
      mapLibError: 'Não foi possível carregar o mapa. Verifique a rede ou abra o Google Maps.',
      offlineMapMsg: 'Você está offline. Busca e mapa não carregam agora, mas as frases em japonês continuam disponíveis.',
      modeWalk: '🚶 A pé',
      modeDrive: '🚗 Carro',
      routingLoading: 'Calculando rota…',
      straightLineNote: 'Rota detalhada indisponível — mostrando direção em linha reta ({dir}).',
      followGps: 'Seguir GPS',
      followingGps: 'Seguindo',
      minShort: 'min',
      hrShort: 'h',
      stepDepart: 'Partida',
      stepArrive: 'Você chegou',
      stepContinue: 'Siga em frente',
      stepTurnRight: 'Vire à direita',
      stepTurnLeft: 'Vire à esquerda',
      stepSlightRight: 'Mantenha-se à direita',
      stepSlightLeft: 'Mantenha-se à esquerda',
      stepSharpRight: 'Vire fechado à direita',
      stepSharpLeft: 'Vire fechado à esquerda',
      stepUturn: 'Faça o retorno',
      stepRoundabout: 'Entre na rotatória',
      stepOnStreet: 'na {s}',
      gettingGps: 'Obtendo GPS…',
      dirN: 'Norte', dirNE: 'Nordeste', dirE: 'Leste', dirSE: 'Sudeste',
      dirS: 'Sul', dirSW: 'Sudoeste', dirW: 'Oeste', dirNW: 'Noroeste',
      addrSetToast: 'Local de busca atualizado'
    }
  };

  var CATS = {
    konbini:          { labelKey: 'convenience',      ja: 'コンビニ',                       ov: ['nwr["shop"="convenience"]'],                                       nom: '[shop=convenience]',     radii: [900, 2200, 5000] },
    publicToilet:     { labelKey: 'publicToilet',     ja: '公衆トイレ',                     ov: ['nwr["amenity"="toilets"]'],                                        nom: '[amenity=toilets]',      radii: [1000, 2500, 6000], local: 'all' },
    wheelchairToilet: { labelKey: 'wheelchairToilet', ja: '多目的トイレ バリアフリートイレ', ov: ['nwr["amenity"="toilets"]["wheelchair"="yes"]'],                    nom: '[amenity=toilets]',      radii: [1500, 4000, 10000], local: 'w' },
    ostomateToilet:   { labelKey: 'ostomateToilet',   ja: 'オストメイト対応トイレ',          ov: ['nwr["amenity"="toilets"]["toilets:ostomate"="yes"]','nwr["amenity"="toilets"]["ostomate"="yes"]','nwr["amenity"="toilets"]["ostomy"="yes"]','nwr["amenity"="toilets"]["name"~"オストメイト"]'], nom: 'オストメイト', radii: [5000, 15000, 35000], local: 'o' },
    babyToilet:       { labelKey: 'babyToilet',       ja: 'おむつ交換台 トイレ',             ov: ['nwr["amenity"="toilets"]["changing_table"="yes"]','nwr["amenity"="toilets"]["diaper"="yes"]'], nom: '[amenity=toilets]', radii: [2000, 5000, 12000], local: 'b' },
    stationToilet:    { labelKey: 'stationToilet',    ja: '駅 トイレ',                      ov: ['nwr["railway"="station"]'],                                        nom: '[railway=station]',      radii: [1800, 4500, 12000] },
    mallToilet:       { labelKey: 'mallToilet',       ja: 'ショッピングモール トイレ',       ov: ['nwr["shop"~"^(mall|department_store)$"]'],                         nom: '[shop=mall]',            radii: [3000, 8000, 18000] },
    toilet24h:        { labelKey: 'toilet24h',        ja: '24時間 トイレ',                  ov: ['nwr["amenity"="toilets"]["opening_hours"="24/7"]'],                nom: '[amenity=toilets]',      radii: [2000, 5000, 12000], local: '24h' },
    parking:          { labelKey: 'parking',          ja: '駐車場',                         ov: ['nwr["amenity"="parking"]'],                                        nom: '[amenity=parking]',      radii: [1200, 3000, 8000] },
    supermarket:      { labelKey: 'supermarket',      ja: 'スーパー',                       ov: ['nwr["shop"="supermarket"]'],                                       nom: '[shop=supermarket]',     radii: [1500, 3500, 8000] },
    homeCenter:       { labelKey: 'homeCenter',       ja: 'ホームセンター',                 ov: ['nwr["shop"~"^(doityourself|hardware)$"]'],                         nom: '[shop=doityourself]',    radii: [3500, 8000, 16000] },
    gasStation:       { labelKey: 'gasStation',       ja: 'ガソリンスタンド',               ov: ['nwr["amenity"="fuel"]'],                                           nom: '[amenity=fuel]',         radii: [2500, 6000, 15000] },
    park:             { labelKey: 'park',             ja: '公園トイレ',                     ov: ['nwr["leisure"="park"]'],                                           nom: '[leisure=park]',         radii: [1200, 3000, 7000] },
    station:          { labelKey: 'station',          ja: '駅',                             ov: ['nwr["railway"="station"]'],                                        nom: '[railway=station]',      radii: [1800, 4500, 12000] },
    roadside:         { labelKey: 'roadside',         ja: '道の駅',                         ov: ['nwr["highway"~"^(rest_area|services)$"]','nwr["name"~"道の駅"]'],  nom: '[highway=services]',     radii: [8000, 20000, 40000] },
    drugstore:        { labelKey: 'drugstore',        ja: 'ドラッグストア',                 ov: ['nwr["shop"~"^(chemist|drugstore)$"]','nwr["amenity"="pharmacy"]'], nom: '[amenity=pharmacy]',     radii: [1500, 3500, 8000] },
    atm:              { labelKey: 'atm',              ja: 'ATM',                            ov: ['nwr["amenity"="atm"]'],                                            nom: '[amenity=atm]',          radii: [1000, 2500, 6000] },
    laundry:          { labelKey: 'laundry',          ja: 'コインランドリー',               ov: ['nwr["shop"="laundry"]'],                                           nom: '[shop=laundry]',         radii: [2000, 5000, 10000] },
    hospital:         { labelKey: 'hospital',         ja: '病院',                           ov: ['nwr["amenity"~"^(hospital|clinic)$"]'],                            nom: '[amenity=hospital]',     radii: [2500, 6000, 15000] }
  };

  var opts = null;
  var originGps = null;    // { lat, lon, label }
  var originCustom = null; // { lat, lon, label, sub }
  var leafletPromise = null;
  var map = null;
  var markersLayer = null;
  var routeLayer = null;
  var gpsDotMarker = null;
  var watchId = null;

  var currentCat = null;
  var currentFallbackUrl = '';
  var currentResults = [];
  var currentRadius = 0;
  var selectedIdx = -1;
  var viewMode = 'list'; // 'list' | 'route' | 'need-origin' | 'offline' | 'error'
  var currentRouteDest = null; // { name, lat, lon, sub }
  var currentRouteOrigin = null; // { lat, lon, label }
  var travelMode = 'walk'; // 'walk' | 'drive'
  var lastRouteData = null;
  var lastRouteStraight = false;
  var searchReqId = 0;
  var routeReqId = 0;
  var searchCache = Object.create(null);
  var routeCache = Object.create(null);
  var markerRefs = [];

  var el = {};

  function mt(key, vars) {
    var lang = opts ? opts.getLang() : 'vi';
    var dict = I18N[lang] || I18N.vi;
    var s = dict[key] || I18N.vi[key] || key;
    if (vars) {
      Object.keys(vars).forEach(function (k) { s = s.replace('{' + k + '}', String(vars[k])); });
    }
    return s;
  }

  function haversine(lat1, lon1, lat2, lon2) {
    var R = 6371000;
    var toRad = Math.PI / 180;
    var dLat = (lat2 - lat1) * toRad;
    var dLon = (lon2 - lon1) * toRad;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function bearingDeg(lat1, lon1, lat2, lon2) {
    var toRad = Math.PI / 180;
    var dLon = (lon2 - lon1) * toRad;
    var y = Math.sin(dLon) * Math.cos(lat2 * toRad);
    var x = Math.cos(lat1 * toRad) * Math.sin(lat2 * toRad) -
            Math.sin(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.cos(dLon);
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  }

  function compassDir(deg) {
    var keys = ['dirN', 'dirNE', 'dirE', 'dirSE', 'dirS', 'dirSW', 'dirW', 'dirNW'];
    return mt(keys[Math.round(deg / 45) % 8]);
  }

  function fmtDist(m) {
    if (m < 10) return Math.max(1, Math.round(m)) + ' m';
    if (m < 1000) return Math.round(m / 10) * 10 + ' m';
    return (m / 1000).toFixed(m < 10000 ? 1 : 0) + ' km';
  }

  function fmtDur(sec) {
    var mins = Math.max(1, Math.round(sec / 60));
    if (mins < 60) return mins + ' ' + mt('minShort');
    var h = Math.floor(mins / 60);
    var rm = mins % 60;
    return h + ' ' + mt('hrShort') + (rm ? ' ' + rm + ' ' + mt('minShort') : '');
  }

  function cleanName(s) {
    return String(s || '').replace(/;/g, ' · ').trim();
  }

  function fetchWithTimeout(url, fetchOpts, timeoutMs) {
    if (typeof AbortController !== 'function') return fetch(url, fetchOpts);
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, timeoutMs);
    var merged = Object.assign({}, fetchOpts || {}, { signal: ctrl.signal });
    return fetch(url, merged).then(function (r) { clearTimeout(timer); return r; }, function (e) { clearTimeout(timer); throw e; });
  }

  function loadLeaflet() {
    if (window.L) return Promise.resolve(window.L);
    if (leafletPromise) return leafletPromise;
    leafletPromise = new Promise(function (resolve, reject) {
      if (!document.getElementById('leaflet-css')) {
        var link = document.createElement('link');
        link.id = 'leaflet-css';
        link.rel = 'stylesheet';
        link.href = LEAFLET_CSS;
        document.head.appendChild(link);
      }
      function loadScript(src, fallback) {
        var s = document.createElement('script');
        s.src = src;
        s.async = true;
        s.onload = function () {
          if (window.L) resolve(window.L);
          else reject(new Error('Leaflet missing'));
        };
        s.onerror = function () {
          if (fallback) loadScript(fallback, null);
          else { leafletPromise = null; reject(new Error('Leaflet load error')); }
        };
        document.head.appendChild(s);
      }
      loadScript(LEAFLET_JS, LEAFLET_JS_FALLBACK);
    });
    return leafletPromise;
  }

  function ensureMap() {
    return loadLeaflet().then(function (L) {
      if (!map) {
        map = L.map('leaflet-map', { zoomControl: true, attributionControl: true });
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '&copy; OpenStreetMap'
        }).addTo(map);
        markersLayer = L.layerGroup().addTo(map);
        routeLayer = L.layerGroup().addTo(map);
      }
      refreshMapSize();
      return L;
    });
  }

  function refreshMapSize() {
    if (!map) return;
    requestAnimationFrame(function () { if (map) map.invalidateSize(); });
    setTimeout(function () { if (map) map.invalidateSize(); }, 160);
  }

  function setMapOverlay(text) {
    if (!text) { el.mapOverlay.hidden = true; return; }
    el.mapOverlay.textContent = text;
    el.mapOverlay.hidden = false;
  }

  function getActiveOrigin() {
    if (originCustom) return { lat: originCustom.lat, lon: originCustom.lon, label: originCustom.label, isCustom: true };
    if (originGps) return { lat: originGps.lat, lon: originGps.lon, label: originGps.label || mt('originGps'), isCustom: false };
    return null;
  }

  function renderOriginStatus() {
    var active = getActiveOrigin();
    el.gpsBtn.classList.toggle('active', !!active && !active.isCustom);
    el.originStatus.textContent = '';

    var pill = document.createElement('span');
    pill.className = 'origin-pill' + (active && active.isCustom ? ' is-custom' : '');
    var txt = document.createElement('span');
    if (active && active.isCustom) txt.textContent = '📍 ' + mt('originCustom') + ' ' + active.label;
    else if (active) txt.textContent = '🎯 ' + (active.label || mt('originGps'));
    else txt.textContent = '🎯 ' + mt('originGps');
    pill.appendChild(txt);
    el.originStatus.appendChild(pill);

    if (active && active.isCustom) {
      if (window.WCPersonal) {
        var favO = document.createElement('button');
        favO.type = 'button';
        var isFO = WCPersonal.isFavPlace(active.lat, active.lon);
        favO.className = 'origin-save-btn' + (isFO ? ' on' : '');
        favO.textContent = WCPersonal.saveBtnLabel(isFO);
        favO.addEventListener('click', function () {
          WCPersonal.toggleFavPlace({ label: active.label, sub: originCustom.sub || '', lat: active.lat, lon: active.lon });
          renderOriginStatus();
        });
        el.originStatus.appendChild(favO);
      }
      var dirBtn = document.createElement('button');
      dirBtn.type = 'button';
      dirBtn.className = 'origin-chip-btn';
      dirBtn.textContent = '🧭 ' + mt('routeToAddr');
      dirBtn.addEventListener('click', function () {
        routeToEnteredAddress(active);
      });
      el.originStatus.appendChild(dirBtn);

      var resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'origin-chip-btn ghost';
      resetBtn.textContent = mt('useGpsBtn');
      resetBtn.addEventListener('click', function () {
        originCustom = null;
        el.addrInput.value = '';
        hideAddrUI();
        renderOriginStatus();
        updateCardGmapsLinks();
        if (opts && opts.onOriginChanged) opts.onOriginChanged(originGps);
      });
      el.originStatus.appendChild(resetBtn);
    }
  }

  function hideAddrUI() {
    el.addrMsg.hidden = true;
    el.addrChoices.hidden = true;
    el.addrChoices.textContent = '';
  }

  function showAddrMsg(text) {
    el.addrMsg.textContent = text;
    el.addrMsg.hidden = false;
  }

  function selectCustomAddress(item) {
    var parts = String(item.display_name || '').split(',').map(function (p) { return p.trim(); }).filter(Boolean);
    var shortLabel = cleanName(item.name || parts[0] || item.display_name);
    var sub = parts.slice(item.name && parts[0] === item.name ? 1 : 0, 4).join(', ');
    originCustom = {
      lat: parseFloat(item.lat),
      lon: parseFloat(item.lon),
      label: shortLabel,
      sub: sub
    };
    if (window.WCPersonal) {
      WCPersonal.addHistory({ type: 'addr', label: shortLabel, lat: originCustom.lat, lon: originCustom.lon });
    }
    el.addrInput.value = shortLabel;
    hideAddrUI();
    renderOriginStatus();
    updateCardGmapsLinks();
    if (opts && opts.onOriginChanged) opts.onOriginChanged({ lat: originCustom.lat, lon: originCustom.lon, label: shortLabel, isCustom: true });
    if (opts && opts.toast) opts.toast(mt('addrSetToast') + ': ' + shortLabel);
    if (el.sheet.open && currentCat) {
      loadNearby(currentCat, true);
    }
  }

  function searchAddress(query, targetMsgEl, targetListEl) {
    var q = String(query || '').trim();
    if (!q) return;
    var msgBox = targetMsgEl || el.addrMsg;
    var listBox = targetListEl || el.addrChoices;
    listBox.hidden = true;
    listBox.textContent = '';
    msgBox.textContent = mt('searchingAddr');
    msgBox.hidden = false;

    if (navigator.onLine === false) {
      msgBox.textContent = mt('offlineMapMsg');
      return;
    }

    var meta = opts.getLangMeta();
    var langPref = (meta.geoLang || 'en') + ',ja,en';
    var url = NOMINATIM_URL + '?format=jsonv2&limit=5&addressdetails=1&accept-language=' + encodeURIComponent(langPref) + '&q=' + encodeURIComponent(q);
    fetchWithTimeout(url, { headers: { Accept: 'application/json' } }, 9000)
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (rows) {
        if (!Array.isArray(rows) || rows.length === 0) {
          msgBox.textContent = mt('addrNotFound');
          return;
        }
        if (rows.length === 1) {
          msgBox.hidden = true;
          selectCustomAddress(rows[0]);
          return;
        }
        msgBox.textContent = mt('pickAddr');
        rows.forEach(function (item) {
          var parts = String(item.display_name || '').split(',').map(function (p) { return p.trim(); }).filter(Boolean);
          var title = cleanName(item.name || parts[0]);
          var sub = parts.slice(item.name && parts[0] === item.name ? 1 : 0, 5).join(', ');
          var li = document.createElement('li');
          var btn = document.createElement('button');
          btn.type = 'button';
          var st = document.createElement('strong'); st.textContent = title;
          var sm = document.createElement('small'); sm.textContent = sub;
          btn.appendChild(st); btn.appendChild(sm);
          btn.addEventListener('click', function () {
            msgBox.hidden = true;
            listBox.hidden = true;
            listBox.textContent = '';
            selectCustomAddress(item);
          });
          li.appendChild(btn);
          listBox.appendChild(li);
        });
        listBox.hidden = false;
      })
      .catch(function () {
        msgBox.textContent = mt('addrError');
      });
  }

  function requestGpsOnce() {
    return new Promise(function (resolve, reject) {
      if (!navigator.geolocation) { reject(new Error('nogeo')); return; }
      navigator.geolocation.getCurrentPosition(function (p) {
        originGps = { lat: p.coords.latitude, lon: p.coords.longitude, label: originGps && originGps.label ? originGps.label : mt('originGps') };
        renderOriginStatus();
        resolve(originGps);
      }, function (e) { reject(e); }, { timeout: 12000, maximumAge: 180000 });
    });
  }

  function routeToEnteredAddress(dest) {
    if (!dest) return;
    currentCat = null;
    currentFallbackUrl = 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(dest.lat + ',' + dest.lon);
    openSheet();
    el.sheetTitle.textContent = '🧭 ' + dest.label;
    el.sheetSub.textContent = mt('gettingGps');
    el.body.textContent = '';
    setMapOverlay(mt('gettingGps'));

    if (navigator.onLine === false) {
      renderOfflineState();
      return;
    }

    var p = originGps ? Promise.resolve(originGps) : requestGpsOnce();
    p.then(function (gps) {
      startRoute(
        { lat: gps.lat, lon: gps.lon, label: gps.label || mt('originGps') },
        { name: dest.label, sub: dest.sub || '', lat: dest.lat, lon: dest.lon }
      );
    }).catch(function () {
      setMapOverlay(null);
      viewMode = 'need-origin';
      el.sheetSub.textContent = mt('gpsRequiredTitle');
      var box = document.createElement('div');
      box.className = 'sheet-empty';
      var pMsg = document.createElement('p'); pMsg.textContent = mt('gpsRequiredHint');
      box.appendChild(pMsg);
      box.appendChild(makeGmapsLink(currentFallbackUrl));
      el.body.appendChild(box);
    });
  }

  function makeGmapsLink(url) {
    var a = document.createElement('a');
    a.className = 'gmaps-fallback';
    a.target = '_blank';
    a.rel = 'noopener';
    a.href = url;
    a.textContent = mt('openGmapsFallback');
    return a;
  }

  function formatOverpassItem(elItem, lat, lon, catKey) {
    var t = elItem.tags || {};
    var iLat = elItem.lat != null ? elItem.lat : (elItem.center && elItem.center.lat);
    var iLon = elItem.lon != null ? elItem.lon : (elItem.center && elItem.center.lon);
    if (iLat == null || iLon == null) return null;
    var name = cleanName(t.name || t['name:en'] || t.brand || '');
    if (!name) name = opts.trCore(CATS[catKey].labelKey) || mt('unnamedPlace');
    var subParts = [t.branch, t['addr:suburb'] || t['addr:neighbourhood'], t['addr:street'], t.operator].filter(Boolean);
    var badges = [];
    if (t.opening_hours === '24/7') badges.push(mt('badge24h'));
    else if (t.opening_hours) badges.push(String(t.opening_hours).slice(0, 22));
    if (t.wheelchair === 'yes') badges.push(mt('badgeWheelchair'));
    if (t.fee === 'no') badges.push(mt('badgeFree'));
    return {
      name: name,
      sub: cleanName(subParts.slice(0, 2).join(', ')),
      lat: iLat,
      lon: iLon,
      dist: haversine(lat, lon, iLat, iLon),
      badges: badges,
      source: 'osm'
    };
  }

  function dedupeAndSort(items) {
    items.sort(function (a, b) { return a.dist - b.dist; });
    var out = [];
    for (var i = 0; i < items.length; i++) {
      var cur = items[i];
      var dup = false;
      for (var j = 0; j < out.length; j++) {
        var prev = out[j];
        var d = haversine(cur.lat, cur.lon, prev.lat, prev.lon);
        if (d < 15 || (cur.name === prev.name && d < 35)) { dup = true; break; }
      }
      if (!dup) out.push(cur);
      if (out.length >= MAX_RESULTS) break;
    }
    return out;
  }

  function queryOverpass(catKey, lat, lon, radius) {
    var cat = CATS[catKey];
    var parts = cat.ov.map(function (sel) { return sel + '(around:' + radius + ',' + lat + ',' + lon + ');'; }).join('');
    var q = '[out:json][timeout:6];(' + parts + ');out center 60;';
    return fetchWithTimeout(OVERPASS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: 'data=' + encodeURIComponent(q)
    }, 2800).then(function (r) {
      if (!r.ok) throw new Error('Overpass ' + r.status);
      return r.json();
    }).then(function (json) {
      if (!json || !Array.isArray(json.elements)) throw new Error('Overpass bad json');
      var list = [];
      json.elements.forEach(function (it) {
        var mapped = formatOverpassItem(it, lat, lon, catKey);
        if (mapped) list.push(mapped);
      });
      return dedupeAndSort(list);
    });
  }

  function queryNominatimPlaces(catKey, lat, lon, radius) {
    var cat = CATS[catKey];
    var dLat = radius / 111320;
    var dLon = radius / (111320 * Math.max(0.2, Math.cos(lat * Math.PI / 180)));
    var vb = [(lon - dLon).toFixed(5), (lat + dLat).toFixed(5), (lon + dLon).toFixed(5), (lat - dLat).toFixed(5)].join(',');
    var meta = opts.getLangMeta();
    var langPref = (meta.geoLang || 'en') + ',ja,en';
    var url = NOMINATIM_URL + '?format=jsonv2&limit=30&bounded=1&addressdetails=1&viewbox=' + vb +
              '&accept-language=' + encodeURIComponent(langPref) + '&q=' + encodeURIComponent(cat.nom);
    return fetchWithTimeout(url, { headers: { Accept: 'application/json' } }, 8500)
      .then(function (r) { if (!r.ok) throw new Error('Nominatim ' + r.status); return r.json(); })
      .then(function (rows) {
        if (!Array.isArray(rows)) return [];
        var list = rows.map(function (row) {
          var rLat = parseFloat(row.lat), rLon = parseFloat(row.lon);
          var addr = row.address || {};
          var name = cleanName(row.name || '');
          if (!name) name = opts.trCore(cat.labelKey) || mt('unnamedPlace');
          var sub = cleanName([addr.road, addr.suburb || addr.neighbourhood || addr.quarter || addr.city_district].filter(Boolean).join(', '));
          return {
            name: name,
            sub: sub,
            lat: rLat,
            lon: rLon,
            dist: haversine(lat, lon, rLat, rLon),
            badges: [],
            source: 'nom'
          };
        });
        return dedupeAndSort(list);
      });
  }

  function findNearby(catKey, lat, lon) {
    var cacheKey = catKey + ':' + lat.toFixed(3) + ',' + lon.toFixed(3);
    if (searchCache[cacheKey]) return Promise.resolve(searchCache[cacheKey]);
    var cat = CATS[catKey];
    var r0 = cat.radii[0], r1 = cat.radii[1], r2 = cat.radii[2];

    function queryLocalFallback(r) {
      if (!cat.local || !opts.findLocalToilets) return Promise.resolve([]);
      return opts.findLocalToilets(cat.local, lat, lon, r, MAX_RESULTS).then(function (rows) {
        return rows.map(function (row) {
          var badges = [];
          if (row.hours === '24/7') badges.push(mt('badge24h'));
          else if (row.hours) badges.push(row.hours);
          if (row.flags && row.flags.indexOf('w') >= 0) badges.push(mt('badgeWheelchair'));
          if (row.flags && row.flags.indexOf('f') >= 0) badges.push(mt('badgeFree'));
          return {
            name: row.name || opts.trCore(cat.labelKey) || mt('unnamedPlace'),
            sub: '',
            lat: row.lat,
            lon: row.lon,
            dist: row.dist,
            badges: badges,
            source: 'local'
          };
        });
      }).catch(function () { return []; });
    }

    function tryRadius(r) {
      return queryOverpass(catKey, lat, lon, r)
        .catch(function () {
          return queryLocalFallback(r).then(function (localItems) {
            if (localItems && localItems.length) return localItems;
            return queryNominatimPlaces(catKey, lat, lon, r);
          });
        })
        .then(function (items) { return { items: items, radius: r }; });
    }

    return tryRadius(r0).then(function (res) {
      if (res.items.length >= 2) return res;
      return tryRadius(r1).then(function (res2) {
        if (res2.items.length >= 1) return res2;
        return tryRadius(r2);
      });
    }).then(function (finalRes) {
      if (finalRes.items.length > 0) searchCache[cacheKey] = finalRes;
      return finalRes;
    });
  }

  function stopFollowGps() {
    if (watchId !== null && navigator.geolocation) {
      try { navigator.geolocation.clearWatch(watchId); } catch (e) {}
      watchId = null;
    }
  }

  function toggleFollowGps(btn) {
    if (watchId !== null) {
      stopFollowGps();
      btn.classList.remove('on');
      btn.textContent = '🎯 ' + mt('followGps');
      return;
    }
    if (!navigator.geolocation) return;
    btn.classList.add('on');
    btn.textContent = '● ' + mt('followingGps');
    watchId = navigator.geolocation.watchPosition(function (p) {
      var lat = p.coords.latitude, lon = p.coords.longitude;
      originGps = { lat: lat, lon: lon, label: (originGps && originGps.label) || mt('originGps') };
      if (map && window.L) {
        if (!gpsDotMarker) {
          gpsDotMarker = window.L.marker([lat, lon], {
            icon: window.L.divIcon({ className: '', html: '<div class="wc-pin-gps"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }),
            zIndexOffset: 900
          }).addTo(map);
        } else {
          gpsDotMarker.setLatLng([lat, lon]);
        }
        map.panTo([lat, lon], { animate: true });
      }
    }, function () {
      stopFollowGps();
      btn.classList.remove('on');
      btn.textContent = '🎯 ' + mt('followGps');
    }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 });
  }

  function clearLayers() {
    markerRefs = [];
    if (markersLayer) markersLayer.clearLayers();
    if (routeLayer) routeLayer.clearLayers();
  }

  function plotResults(origin, items, activeIdx) {
    if (!map || !window.L) return;
    var L = window.L;
    clearLayers();
    var bounds = [[origin.lat, origin.lon]];

    L.marker([origin.lat, origin.lon], {
      icon: L.divIcon({ className: '', html: '<div class="wc-pin-origin"></div>', iconSize: [20, 20], iconAnchor: [10, 10] }),
      zIndexOffset: 800
    }).addTo(markersLayer).bindPopup(origin.label || mt('originGps'));

    items.forEach(function (it, idx) {
      bounds.push([it.lat, it.lon]);
      var cls = 'wc-pin' + (idx === activeIdx ? ' active' : '');
      var mk = L.marker([it.lat, it.lon], {
        icon: L.divIcon({ className: '', html: '<div class="' + cls + '">' + (idx + 1) + '</div>', iconSize: [idx === activeIdx ? 36 : 30, idx === activeIdx ? 36 : 30], iconAnchor: [idx === activeIdx ? 18 : 15, idx === activeIdx ? 18 : 15] }),
        zIndexOffset: idx === activeIdx ? 700 : 100 - idx
      }).addTo(markersLayer);

      var pop = document.createElement('div');
      var title = document.createElement('strong'); title.textContent = it.name;
      pop.appendChild(title);
      var info = document.createElement('div'); info.textContent = fmtDist(it.dist) + ' · ~' + fmtDur((it.dist / 75) * 60);
      pop.appendChild(info);
      var pBtn = document.createElement('button');
      pBtn.type = 'button';
      pBtn.className = 'pop-btn';
      pBtn.textContent = '🧭 ' + mt('directionsBtn');
      pBtn.addEventListener('click', function () {
        startRoute(origin, it);
      });
      pop.appendChild(pBtn);
      mk.bindPopup(pop);
      mk.on('click', function () { highlightResult(idx, false); });
      markerRefs.push(mk);
    });

    if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 16 });
    } else {
      map.setView([origin.lat, origin.lon], 15);
    }
    refreshMapSize();
  }

  function highlightResult(idx, panTo) {
    selectedIdx = idx;
    var cards = el.body.querySelectorAll('.res-card');
    for (var i = 0; i < cards.length; i++) cards[i].classList.toggle('active', i === idx);
    markerRefs.forEach(function (mk, i) {
      var node = mk.getElement();
      if (!node) return;
      var pin = node.querySelector('.wc-pin');
      if (pin) pin.classList.toggle('active', i === idx);
    });
    if (panTo && currentResults[idx] && map) {
      map.setView([currentResults[idx].lat, currentResults[idx].lon], Math.max(map.getZoom(), 16), { animate: true });
      if (markerRefs[idx]) markerRefs[idx].openPopup();
    }
    if (!panTo && cards[idx]) {
      cards[idx].scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  function renderOfflineState() {
    viewMode = 'offline';
    setMapOverlay(mt('offlineMapMsg'));
    el.body.textContent = '';
    var box = document.createElement('div');
    box.className = 'sheet-empty';
    var p = document.createElement('p'); p.textContent = mt('offlineMapMsg');
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-solid';
    btn.textContent = mt('askStaffShort');
    btn.addEventListener('click', function () { closeSheet(); if (opts.onGoPhrases) opts.onGoPhrases(); });
    box.appendChild(p); box.appendChild(btn);
    el.body.appendChild(box);
  }

  function renderNeedOriginPrompt() {
    viewMode = 'need-origin';
    setMapOverlay(mt('gpsRequiredTitle'));
    el.sheetSub.textContent = mt('gpsRequiredTitle');
    el.body.textContent = '';

    var box = document.createElement('div');
    box.className = 'sheet-prompt';
    var h3 = document.createElement('h3'); h3.textContent = mt('gpsRequiredTitle');
    var p = document.createElement('p'); p.textContent = mt('gpsRequiredHint');

    var row = document.createElement('form');
    row.className = 'sheet-addr-row';
    var input = document.createElement('input');
    input.type = 'search';
    input.placeholder = mt('addrPlaceholder');
    var subBtn = document.createElement('button');
    subBtn.type = 'submit';
    subBtn.className = 'origin-btn origin-btn-search';
    subBtn.textContent = mt('addrSearchBtn');
    row.appendChild(input); row.appendChild(subBtn);

    var msgBox = document.createElement('p'); msgBox.className = 'addr-msg'; msgBox.hidden = true;
    msgBox.style.background = 'rgba(10,79,156,.1)'; msgBox.style.color = 'var(--fg)';
    var listBox = document.createElement('ul'); listBox.className = 'addr-choices'; listBox.hidden = true;

    row.addEventListener('submit', function (e) {
      e.preventDefault();
      searchAddress(input.value, msgBox, listBox);
    });

    box.appendChild(h3); box.appendChild(p); box.appendChild(row); box.appendChild(msgBox); box.appendChild(listBox);
    if (currentFallbackUrl) box.appendChild(makeGmapsLink(currentFallbackUrl));
    el.body.appendChild(box);
    setTimeout(function () { try { input.focus(); } catch (e) {} }, 120);
  }

  function renderResultsList() {
    viewMode = 'list';
    stopFollowGps();
    var origin = getActiveOrigin();
    if (!origin || !currentCat) return;
    el.sheetTitle.textContent = opts.trCore(CATS[currentCat].labelKey);
    el.sheetSub.textContent = (origin.isCustom ? mt('originCustom') + ' ' : '🎯 ') + origin.label;
    el.body.textContent = '';

    if (currentResults.length === 0) {
      var empty = document.createElement('div');
      empty.className = 'sheet-empty';
      var p = document.createElement('p'); p.textContent = mt('noPlacesFound');
      var retry = document.createElement('button');
      retry.type = 'button'; retry.className = 'btn btn-solid'; retry.textContent = mt('retryBtn');
      retry.addEventListener('click', function () { loadNearby(currentCat, true); });
      empty.appendChild(p); empty.appendChild(retry);
      empty.appendChild(makeGmapsLink(currentFallbackUrl));
      el.body.appendChild(empty);
      return;
    }

    var metaRow = document.createElement('div');
    metaRow.className = 'res-meta';
    var sp1 = document.createElement('span'); sp1.textContent = mt('foundCount', { n: currentResults.length });
    var sp2 = document.createElement('span'); sp2.textContent = mt('radiusLabel', { r: fmtDist(currentRadius) });
    metaRow.appendChild(sp1); metaRow.appendChild(sp2);
    el.body.appendChild(metaRow);

    var ul = document.createElement('ul');
    ul.className = 'res-list';
    currentResults.forEach(function (it, idx) {
      var li = document.createElement('li');
      li.className = 'res-card' + (idx === selectedIdx ? ' active' : '');
      var rank = document.createElement('div'); rank.className = 'res-rank'; rank.textContent = String(idx + 1);
      var info = document.createElement('div'); info.className = 'res-info';
      var h = document.createElement('p'); h.className = 'res-title'; h.textContent = it.name;
      info.appendChild(h);
      if (it.sub) {
        var sub = document.createElement('p'); sub.className = 'res-sub'; sub.textContent = it.sub;
        info.appendChild(sub);
      }
      if (it.badges && it.badges.length) {
        var br = document.createElement('div'); br.className = 'res-badges';
        it.badges.forEach(function (b) {
          var s = document.createElement('span'); s.className = 'res-badge'; s.textContent = b;
          br.appendChild(s);
        });
        info.appendChild(br);
      }
      var dRow = document.createElement('div'); dRow.className = 'res-dist-row';
      var distEl = document.createElement('span'); distEl.className = 'res-dist';
      distEl.textContent = fmtDist(it.dist) + ' · ~' + fmtDur((it.dist / 75) * 60);
      var dirBtn = document.createElement('button');
      dirBtn.type = 'button'; dirBtn.className = 'res-dir-btn';
      dirBtn.textContent = '🧭 ' + mt('directionsBtn');
      dirBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        startRoute(origin, it);
      });
      var btnGroup = document.createElement('div');
      btnGroup.style.display = 'flex'; btnGroup.style.gap = '6px'; btnGroup.style.alignItems = 'center';
      if (window.WCPersonal) {
        var rFav = document.createElement('button');
        rFav.type = 'button';
        var isRF = WCPersonal.isFavPlace(it.lat, it.lon);
        rFav.className = 'fav-btn' + (isRF ? ' on' : '');
        rFav.textContent = isRF ? '★' : '☆';
        rFav.addEventListener('click', function (ev) {
          ev.stopPropagation();
          var now = WCPersonal.toggleFavPlace({ label: it.name, sub: it.sub || '', lat: it.lat, lon: it.lon });
          rFav.classList.toggle('on', now);
          rFav.textContent = now ? '★' : '☆';
        });
        btnGroup.appendChild(rFav);
      }
      btnGroup.appendChild(dirBtn);
      dRow.appendChild(distEl); dRow.appendChild(btnGroup);
      info.appendChild(dRow);

      li.appendChild(rank); li.appendChild(info);
      li.addEventListener('click', function () { highlightResult(idx, true); });
      ul.appendChild(li);
    });
    el.body.appendChild(ul);
    el.body.appendChild(makeGmapsLink(currentFallbackUrl));
  }

  function stepArrow(type, modifier) {
    if (type === 'arrive') return '🏁';
    if (type === 'depart') return '▶';
    if (type === 'roundabout' || type === 'rotary' || type === 'roundabout turn') return '↻';
    if (modifier === 'uturn') return '↺';
    if (modifier === 'sharp right') return '⤷';
    if (modifier === 'right') return '↱';
    if (modifier === 'slight right') return '↗';
    if (modifier === 'sharp left') return '⤶';
    if (modifier === 'left') return '↰';
    if (modifier === 'slight left') return '↖';
    return '↑';
  }

  function stepText(step) {
    var m = step.maneuver || {};
    var type = m.type || '';
    var mod = m.modifier || '';
    var base;
    if (type === 'arrive') base = mt('stepArrive');
    else if (type === 'depart') base = mt('stepDepart');
    else if (type === 'roundabout' || type === 'rotary' || type === 'roundabout turn') base = mt('stepRoundabout');
    else if (mod === 'uturn') base = mt('stepUturn');
    else if (mod === 'sharp right') base = mt('stepSharpRight');
    else if (mod === 'right') base = mt('stepTurnRight');
    else if (mod === 'slight right') base = mt('stepSlightRight');
    else if (mod === 'sharp left') base = mt('stepSharpLeft');
    else if (mod === 'left') base = mt('stepTurnLeft');
    else if (mod === 'slight left') base = mt('stepSlightLeft');
    else base = mt('stepContinue');

    var nm = cleanName(step.name || '');
    if (nm && type !== 'arrive') return base + ' ' + mt('stepOnStreet', { s: nm });
    return base;
  }

  function fetchOsrm(origin, dest, mode) {
    var cacheKey = mode + ':' + origin.lat.toFixed(4) + ',' + origin.lon.toFixed(4) + '->' + dest.lat.toFixed(4) + ',' + dest.lon.toFixed(4);
    if (routeCache[cacheKey]) return Promise.resolve(routeCache[cacheKey]);
    var coords = origin.lon.toFixed(6) + ',' + origin.lat.toFixed(6) + ';' + dest.lon.toFixed(6) + ',' + dest.lat.toFixed(6);
    var suffix = '?overview=full&geometries=geojson&steps=true';
    var url = (mode === 'drive' ? OSRM_CAR : OSRM_FOOT) + coords + suffix;

    function parse(json) {
      if (!json || json.code !== 'Ok' || !json.routes || !json.routes[0]) throw new Error('no route');
      return json.routes[0];
    }

    return fetchWithTimeout(url, { headers: { Accept: 'application/json' } }, 8500)
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(parse)
      .catch(function (err) {
        if (mode !== 'drive') throw err;
        return fetchWithTimeout(OSRM_CAR_FALLBACK + coords + suffix, { headers: { Accept: 'application/json' } }, 8500)
          .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
          .then(parse);
      })
      .then(function (route) {
        routeCache[cacheKey] = route;
        return route;
      });
  }

  function drawRouteOnMap(origin, dest, coordsLatLng, dashed) {
    if (!map || !window.L) return;
    var L = window.L;
    clearLayers();

    if (!dashed) {
      L.polyline(coordsLatLng, { color: '#ffffff', weight: 10, opacity: 0.92, lineJoin: 'round', lineCap: 'round' }).addTo(routeLayer);
    }
    var line = L.polyline(coordsLatLng, {
      color: dashed ? '#c4161c' : '#0a4f9c',
      weight: dashed ? 4 : 6,
      opacity: 0.96,
      dashArray: dashed ? '8 8' : null,
      lineJoin: 'round',
      lineCap: 'round'
    }).addTo(routeLayer);

    L.marker([origin.lat, origin.lon], {
      icon: L.divIcon({ className: '', html: '<div class="wc-pin-origin"></div>', iconSize: [20, 20], iconAnchor: [10, 10] }),
      zIndexOffset: 800
    }).addTo(markersLayer).bindPopup(origin.label || mt('originGps'));

    L.marker([dest.lat, dest.lon], {
      icon: L.divIcon({ className: '', html: '<div class="wc-pin active">★</div>', iconSize: [36, 36], iconAnchor: [18, 18] }),
      zIndexOffset: 850
    }).addTo(markersLayer).bindPopup(dest.name);

    map.fitBounds(line.getBounds(), { padding: [42, 42], maxZoom: 17 });
    refreshMapSize();
  }

  function renderRoutePanel() {
    viewMode = 'route';
    var origin = currentRouteOrigin, dest = currentRouteDest;
    if (!origin || !dest) return;
    el.sheetTitle.textContent = dest.name;
    el.sheetSub.textContent = (origin.label || mt('originGps')) + ' → ' + dest.name;
    el.body.textContent = '';

    var top = document.createElement('div');
    top.className = 'route-top';
    if (currentCat && currentResults.length) {
      var back = document.createElement('button');
      back.type = 'button'; back.className = 'route-back'; back.textContent = mt('backToList');
      back.addEventListener('click', function () {
        stopFollowGps();
        renderResultsList();
        ensureMap().then(function () { plotResults(getActiveOrigin() || origin, currentResults, selectedIdx); }).catch(function () {});
      });
      top.appendChild(back);
    }
    el.body.appendChild(top);

    var card = document.createElement('div');
    card.className = 'route-dest';
    var h3 = document.createElement('h3'); h3.textContent = dest.name;
    card.appendChild(h3);
    if (dest.sub) {
      var sub = document.createElement('p'); sub.textContent = dest.sub;
      card.appendChild(sub);
    }
    var tabs = document.createElement('div');
    tabs.className = 'mode-tabs';
    [['walk', 'modeWalk'], ['drive', 'modeDrive']].forEach(function (pair) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'mode-tab' + (travelMode === pair[0] ? ' active' : '');
      b.textContent = mt(pair[1]);
      b.addEventListener('click', function () {
        if (travelMode === pair[0]) return;
        travelMode = pair[0];
        startRoute(origin, dest);
      });
      tabs.appendChild(b);
    });
    card.appendChild(tabs);
    el.body.appendChild(card);

    var summary = document.createElement('div');
    summary.className = 'route-summary';
    var stats = document.createElement('div'); stats.className = 'route-stats';
    var eta = document.createElement('span'); eta.className = 'route-eta';
    var dist = document.createElement('span'); dist.className = 'route-dist';

    if (lastRouteData && !lastRouteStraight) {
      eta.textContent = fmtDur(lastRouteData.duration);
      dist.textContent = '· ' + fmtDist(lastRouteData.distance);
    } else if (lastRouteStraight) {
      var straightM = haversine(origin.lat, origin.lon, dest.lat, dest.lon);
      var speed = travelMode === 'drive' ? 500 : 75; // m/phút
      eta.textContent = '~' + fmtDur((straightM / speed) * 60);
      dist.textContent = '· ' + fmtDist(straightM);
    } else {
      eta.textContent = mt('routingLoading');
    }
    stats.appendChild(eta); stats.appendChild(dist);
    summary.appendChild(stats);

    if (navigator.geolocation) {
      var fol = document.createElement('button');
      fol.type = 'button';
      fol.className = 'follow-btn' + (watchId !== null ? ' on' : '');
      fol.textContent = watchId !== null ? '● ' + mt('followingGps') : '🎯 ' + mt('followGps');
      fol.addEventListener('click', function () { toggleFollowGps(fol); });
      summary.appendChild(fol);
    }
    el.body.appendChild(summary);

    if (lastRouteStraight) {
      var deg = bearingDeg(origin.lat, origin.lon, dest.lat, dest.lon);
      var note = document.createElement('p');
      note.className = 'route-note';
      note.textContent = mt('straightLineNote', { dir: compassDir(deg) });
      el.body.appendChild(note);
    } else if (lastRouteData && lastRouteData.legs && lastRouteData.legs[0] && Array.isArray(lastRouteData.legs[0].steps)) {
      var ol = document.createElement('ol');
      ol.className = 'steps-list';
      lastRouteData.legs[0].steps.forEach(function (st) {
        if (st.distance === 0 && st.maneuver && st.maneuver.type === 'depart') return;
        var li = document.createElement('li');
        var ico = document.createElement('span'); ico.className = 'step-ico'; ico.setAttribute('aria-hidden', 'true');
        ico.textContent = stepArrow(st.maneuver && st.maneuver.type, st.maneuver && st.maneuver.modifier);
        var tx = document.createElement('span'); tx.className = 'step-txt'; tx.textContent = stepText(st);
        var ds = document.createElement('span'); ds.className = 'step-dist'; ds.textContent = st.distance > 0 ? fmtDist(st.distance) : '';
        li.appendChild(ico); li.appendChild(tx); li.appendChild(ds);
        ol.appendChild(li);
      });
      el.body.appendChild(ol);
    }

    var qa = document.createElement('div');
    qa.className = 'route-quick-actions';
    var askBtn = document.createElement('button');
    askBtn.type = 'button'; askBtn.className = 'btn btn-line';
    askBtn.textContent = '💬 ' + mt('askStaffShort');
    askBtn.addEventListener('click', function () { closeSheet(); if (opts.onGoPhrases) opts.onGoPhrases(); });
    qa.appendChild(askBtn);
    el.body.appendChild(qa);

    var gmUrl = 'https://www.google.com/maps/dir/?api=1&origin=' + encodeURIComponent(origin.lat + ',' + origin.lon) +
                '&destination=' + encodeURIComponent(dest.lat + ',' + dest.lon) +
                '&travelmode=' + (travelMode === 'drive' ? 'driving' : 'walking');
    el.body.appendChild(makeGmapsLink(gmUrl));
  }

  function startRoute(origin, dest) {
    var rid = ++routeReqId;
    currentRouteOrigin = origin;
    currentRouteDest = dest;
    lastRouteData = null;
    lastRouteStraight = false;
    renderRoutePanel();

    var mapReady = ensureMap().catch(function () {
      setMapOverlay(mt('mapLibError'));
      return null;
    });

    Promise.all([
      mapReady,
      fetchOsrm(origin, dest, travelMode).catch(function () { return null; })
    ]).then(function (pair) {
      if (rid !== routeReqId) return;
      var L = pair[0], route = pair[1];
      if (L) setMapOverlay(null);
      if (route && route.geometry && Array.isArray(route.geometry.coordinates)) {
        lastRouteData = route;
        lastRouteStraight = false;
        var latlngs = route.geometry.coordinates.map(function (c) { return [c[1], c[0]]; });
        if (L) drawRouteOnMap(origin, dest, latlngs, false);
      } else {
        lastRouteData = null;
        lastRouteStraight = true;
        if (L) drawRouteOnMap(origin, dest, [[origin.lat, origin.lon], [dest.lat, dest.lon]], true);
      }
      renderRoutePanel();
    });
  }

  function loadNearby(catKey, forceShowList) {
    var rid = ++searchReqId;
    currentCat = catKey;
    if (forceShowList) { selectedIdx = -1; stopFollowGps(); }
    var origin = getActiveOrigin();
    if (!origin) { renderNeedOriginPrompt(); return; }

    el.sheetTitle.textContent = opts.trCore(CATS[catKey].labelKey);
    el.sheetSub.textContent = (origin.isCustom ? mt('originCustom') + ' ' : '🎯 ') + origin.label;
    setMapOverlay(mt('searchingPlaces'));
    el.body.textContent = '';

    var pMap = ensureMap().catch(function () { return null; });
    var pSearch = findNearby(catKey, origin.lat, origin.lon).catch(function () { return { items: [], radius: CATS[catKey].radii[0] }; });

    Promise.all([pMap, pSearch]).then(function (pair) {
      if (rid !== searchReqId) return;
      var L = pair[0], res = pair[1];
      currentResults = res.items || [];
      currentRadius = res.radius || CATS[catKey].radii[0];
      if (!L) setMapOverlay(mt('mapLibError'));
      else {
        setMapOverlay(null);
        plotResults(origin, currentResults, -1);
      }
      renderResultsList();
    });
  }

  function openSheet() {
    if (typeof el.sheet.showModal === 'function') { if (!el.sheet.open) el.sheet.showModal(); }
    else el.sheet.setAttribute('open', '');
    refreshMapSize();
  }

  function closeSheet() {
    stopFollowGps();
    if (typeof el.sheet.close === 'function') { if (el.sheet.open) el.sheet.close(); }
    else el.sheet.removeAttribute('open');
  }

  function openCategory(catKey, fallbackUrl) {
    if (!CATS[catKey]) return;
    currentCat = catKey;
    var curOrg = getActiveOrigin();
    var gQuery = (curOrg && curOrg.isCustom ? curOrg.label + ' ' : '') + '近くの' + CATS[catKey].ja;
    currentFallbackUrl = fallbackUrl || ('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(gQuery));
    currentResults = [];
    selectedIdx = -1;
    openSheet();
    el.sheetTitle.textContent = opts.trCore(CATS[catKey].labelKey);
    if (window.WCPersonal) {
      WCPersonal.addHistory({ type: 'cat', cat: catKey, label: opts.trCore(CATS[catKey].labelKey) });
    }

    if (navigator.onLine === false && !(CATS[catKey].local && opts.findLocalToilets)) {
      renderOfflineState();
      return;
    }

    var origin = getActiveOrigin();
    if (origin) {
      loadNearby(catKey, true);
      return;
    }

    el.sheetSub.textContent = mt('gettingGps');
    setMapOverlay(mt('gettingGps'));
    el.body.textContent = '';
    requestGpsOnce().then(function () {
      if (el.sheet.open && currentCat === catKey) loadNearby(catKey, true);
    }).catch(function () {
      if (el.sheet.open && currentCat === catKey) renderNeedOriginPrompt();
    });
  }

  function updateCardGmapsLinks() {
    var active = getActiveOrigin();
    var links = document.querySelectorAll('a[data-gmaps-cat]');
    for (var i = 0; i < links.length; i++) {
      var a = links[i];
      var cat = CATS[a.getAttribute('data-gmaps-cat')];
      if (!cat) continue;
      var q = active && active.isCustom ? (active.label + ' 近くの' + cat.ja) : ('近くの' + cat.ja);
      a.href = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
    }
  }

  function applyStaticI18n() {
    el.addrInput.placeholder = mt('addrPlaceholder');
    el.addrInput.setAttribute('aria-label', mt('addrPlaceholder'));
    el.addrSearchBtn.textContent = mt('addrSearchBtn');
    el.gpsBtn.title = mt('useGpsBtn');
    el.gpsBtn.setAttribute('aria-label', mt('useGpsBtn'));
    el.closeBtn.textContent = mt('mapClose');
    renderOriginStatus();
    if (el.sheet.open) {
      if (viewMode === 'list') renderResultsList();
      else if (viewMode === 'route') renderRoutePanel();
      else if (viewMode === 'need-origin') renderNeedOriginPrompt();
      else if (viewMode === 'offline') renderOfflineState();
    }
  }

  window.WCMap = {
    init: function (config) {
      opts = config;
      el.addrForm = document.getElementById('addr-form');
      el.addrInput = document.getElementById('addr-input');
      el.addrSearchBtn = document.getElementById('addr-search-btn');
      el.gpsBtn = document.getElementById('addr-gps-btn');
      el.originStatus = document.getElementById('origin-status');
      el.addrMsg = document.getElementById('addr-msg');
      el.addrChoices = document.getElementById('addr-choices');
      el.sheet = document.getElementById('map-sheet');
      el.sheetTitle = document.getElementById('map-sheet-title');
      el.sheetSub = document.getElementById('map-sheet-sub');
      el.closeBtn = document.getElementById('map-close');
      el.mapOverlay = document.getElementById('map-overlay-msg');
      el.body = document.getElementById('map-body-inner');

      el.addrForm.addEventListener('submit', function (e) {
        e.preventDefault();
        searchAddress(el.addrInput.value);
      });
      el.gpsBtn.addEventListener('click', function () {
        originCustom = null;
        el.addrInput.value = '';
        hideAddrUI();
        if (navigator.geolocation) {
          showAddrMsg(mt('gettingGps'));
          requestGpsOnce().then(function (g) {
            hideAddrUI();
            if (opts.onOriginChanged) opts.onOriginChanged({ lat: g.lat, lon: g.lon, label: g.label, isCustom: false });
          }).catch(function () {
            showAddrMsg(opts.trCore('denied'));
          });
        } else {
          showAddrMsg(opts.trCore('noGeo'));
        }
        renderOriginStatus();
      });
      el.closeBtn.addEventListener('click', closeSheet);
      el.sheet.addEventListener('close', stopFollowGps);

      var btns = document.querySelectorAll('[data-cat]');
      for (var i = 0; i < btns.length; i++) {
        (function (node) {
          node.addEventListener('click', function (e) {
            if (node.tagName === 'A') e.preventDefault();
            var cat = node.getAttribute('data-cat');
            var fallback = node.tagName === 'A' ? node.href : node.getAttribute('data-gmaps');
            openCategory(cat, fallback);
          });
        })(btns[i]);
      }
      updateCardGmapsLinks();

      applyStaticI18n();
    },
    openCategory: openCategory,
    onLanguageChange: applyStaticI18n,
    getActiveOrigin: getActiveOrigin,
    setGpsOrigin: function (lat, lon, label) {
      originGps = { lat: lat, lon: lon, label: label || (originGps && originGps.label) || '' };
      if (!originCustom) renderOriginStatus();
    },
    updateGpsLabel: function (label) {
      if (originGps) {
        originGps.label = label;
        if (!originCustom) renderOriginStatus();
      }
    },
    updateCardGmapsLinks: updateCardGmapsLinks,
    setCustomOrigin: function (pl) {
      if (!pl || pl.lat == null || pl.lon == null) return;
      originCustom = { lat: Number(pl.lat), lon: Number(pl.lon), label: pl.label || '', sub: pl.sub || '' };
      if (el.addrInput) el.addrInput.value = originCustom.label;
      hideAddrUI();
      renderOriginStatus();
      updateCardGmapsLinks();
      if (opts && opts.onOriginChanged) opts.onOriginChanged({ lat: originCustom.lat, lon: originCustom.lon, label: originCustom.label, isCustom: true });
    }
  };
})();
