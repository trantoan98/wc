/* Thư viện câu giao tiếp tiếng Nhật theo chủ đề (19 câu × 10 ngôn ngữ, có nghe, phóng to & sao chép) */
(function () {
  'use strict';

  var UI = {
    vi: {
      tabAll: 'Tất cả', tabAsk: 'Xin dùng nhờ WC', tabWay: 'Hỏi đường', tabHelp: 'Nhờ giúp đỡ', tabIssue: 'Báo sự cố WC',
      copyBtn: 'Sao chép', copiedPhrase: 'Đã sao chép câu tiếng Nhật',
      tabFav: '★ Yêu thích'
    },
    ja: {
      tabAll: 'すべて', tabAsk: 'トイレを借りる', tabWay: '道を尋ねる', tabHelp: '助けを求める', tabIssue: 'トイレのトラブル',
      copyBtn: 'コピー', copiedPhrase: '日本語フレーズをコピーしました',
      tabFav: '★ お気に入り'
    },
    en: {
      tabAll: 'All', tabAsk: 'Borrow toilet', tabWay: 'Directions', tabHelp: 'Ask for help', tabIssue: 'Toilet issues',
      copyBtn: 'Copy', copiedPhrase: 'Japanese phrase copied',
      tabFav: '★ Favorites'
    },
    zh: {
      tabAll: '全部', tabAsk: '借用洗手间', tabWay: '问路', tabHelp: '寻求帮助', tabIssue: '厕所故障',
      copyBtn: '复制', copiedPhrase: '已复制日语短语',
      tabFav: '★ 收藏'
    },
    ko: {
      tabAll: '전체', tabAsk: '화장실 요청', tabWay: '길 묻기', tabHelp: '도움 요청', tabIssue: '화장실 문제',
      copyBtn: '복사', copiedPhrase: '일본어 문장이 복사되었습니다',
      tabFav: '★ 즐겨찾기'
    },
    fil: {
      tabAll: 'Lahat', tabAsk: 'Makigamit ng WC', tabWay: 'Direksyon', tabHelp: 'Humingi ng tulong', tabIssue: 'Problema sa WC',
      copyBtn: 'Kopyahin', copiedPhrase: 'Nakopya na ang pariralang Hapon',
      tabFav: '★ Paborito'
    },
    ne: {
      tabAll: 'सबै', tabAsk: 'शौचालय माग्न', tabWay: 'बाटो सोध्न', tabHelp: 'मद्दत माग्न', tabIssue: 'शौचालय समस्या',
      copyBtn: 'कपी', copiedPhrase: 'जापानी वाक्य कपी भयो',
      tabFav: '★ मनपर्ने'
    },
    id: {
      tabAll: 'Semua', tabAsk: 'Pinjam toilet', tabWay: 'Tanya arah', tabHelp: 'Minta bantuan', tabIssue: 'Masalah toilet',
      copyBtn: 'Salin', copiedPhrase: 'Frasa bahasa Jepang disalin',
      tabFav: '★ Favorit'
    },
    my: {
      tabAll: 'အားလုံး', tabAsk: 'အိမ်သာခွင့်တောင်း', tabWay: 'လမ်းမေး', tabHelp: 'အကူအညီတောင်း', tabIssue: 'အိမ်သာပြဿနာ',
      copyBtn: 'ကူးယူ', copiedPhrase: 'ဂျပန်စကား ကူးယူပြီးပါပြီ',
      tabFav: '★ အကြိုက်ဆုံး'
    },
    'pt-BR': {
      tabAll: 'Todas', tabAsk: 'Usar banheiro', tabWay: 'Pedir direção', tabHelp: 'Pedir ajuda', tabIssue: 'Problema no WC',
      copyBtn: 'Copiar', copiedPhrase: 'Frase em japonês copiada',
      tabFav: '★ Favoritas'
    }
  };

  var PHRASES = [
    /* --- Chủ đề 1: Xin dùng nhờ WC --- */
    {
      id: 'ask-borrow', topic: 'ask',
      ja: 'すみません、<wbr>トイレを<wbr>借りても<wbr>いいですか？',
      ro: 'Sumimasen, toire o karite mo ii desu ka?',
      t: {
        vi: '“Xin lỗi, cho tôi dùng nhờ nhà vệ sinh được không ạ?”',
        ja: '「すみません、トイレを借りてもいいですか？」',
        en: '“Excuse me, may I use the restroom?”',
        zh: '“不好意思，请问可以借用一下洗手间吗？”',
        ko: '“실례지만 화장실을 잠깐 써도 될까요?”',
        fil: '“Pasensya na po, puwede po bang makigamit ng banyo?”',
        ne: '“माफ गर्नुहोस्, के म शौचालय प्रयोग गर्न सक्छु?”',
        id: '“Permisi, boleh saya numpang ke toilet?”',
        my: '“ခွင့်လွှတ်ပါ၊ အိမ်သာခဏသုံးလို့ ရမလား။”',
        'pt-BR': '“Com licença, posso usar o banheiro?”'
      }
    },
    {
      id: 'ask-buy', topic: 'ask',
      ja: '何か<wbr>買いますので、<wbr>トイレを<wbr>お借りしても<wbr>いいですか？',
      ro: 'Nanika kaimasu node, toire o okarishite mo ii desu ka?',
      t: {
        vi: '“Tôi sẽ mua một món, cho tôi dùng nhờ nhà vệ sinh được không ạ?”',
        ja: '「何か買いますので、トイレをお借りしてもいいですか？」',
        en: '“I’ll buy something, may I please use the restroom?”',
        zh: '“我会买点东西，请问可以借用一下洗手间吗？”',
        ko: '“물건을 하나 살 테니 화장실을 써도 될까요?”',
        fil: '“Bibili po ako ng isang bagay, puwede po bang makigamit ng banyo?”',
        ne: '“म केही किन्छु, के म शौचालय प्रयोग गर्न सक्छु?”',
        id: '“Saya akan membeli sesuatu, boleh saya pinjam toiletnya?”',
        my: '“ပစ္စည်းတစ်ခုခု ဝယ်ပါမယ်၊ အိမ်သာသုံးလို့ ရမလား။”',
        'pt-BR': '“Vou comprar alguma coisa, posso usar o banheiro, por favor?”'
      }
    },
    {
      id: 'ask-key', topic: 'ask',
      ja: 'すみません、<wbr>トイレの鍵を<wbr>借りられますか？',
      ro: 'Sumimasen, toire no kagi o kariraremasu ka?',
      t: {
        vi: '“Xin lỗi, cho tôi mượn chìa khóa nhà vệ sinh được không ạ?”',
        ja: '「すみません、トイレの鍵を借りられますか？」',
        en: '“Excuse me, may I borrow the restroom key?”',
        zh: '“不好意思，可以借一下洗手间的钥匙吗？”',
        ko: '“실례지만 화장실 열쇠를 빌릴 수 있을까요?”',
        fil: '“Pasensya na po, puwede pong hiramin ang susi ng banyo?”',
        ne: '“माफ गर्नुहोस्, के म शौचालयको चाबी लिन सक्छु?”',
        id: '“Permisi, boleh saya pinjam kunci toiletnya?”',
        my: '“ခွင့်လွှတ်ပါ၊ အိမ်သာသော့ ခဏငှားလို့ ရမလား။”',
        'pt-BR': '“Com licença, posso pegar a chave do banheiro?”'
      }
    },
    {
      id: 'ask-wheelchair', topic: 'ask',
      ja: '車いす対応の<wbr>トイレ（多目的トイレ）は<wbr>ありますか？',
      ro: 'Kurumaisu taiō no toire (tamokuteki toire) wa arimasu ka?',
      t: {
        vi: '“Ở đây có WC cho người khuyết tật (đa năng) không ạ?”',
        ja: '「車いす対応のトイレ（多目的トイレ）はありますか？」',
        en: '“Do you have a wheelchair-accessible (multi-purpose) restroom?”',
        zh: '“请问这里有残障人士/多功能洗手间吗？”',
        ko: '“휠체어 이용 가능(다목적) 화장실이 있나요?”',
        fil: '“Mayroon po bang banyong pang-wheelchair (multi-purpose)?”',
        ne: '“के यहाँ ह्विलचेयर अनुकूल (बहुउद्देशीय) शौचालय छ?”',
        id: '“Apakah ada toilet ramah kursi roda (toilet serbaguna)?”',
        my: '“ဘီးတပ်ကုလားထိုင်သုံး အိမ်သာ (ဘက်စုံသုံးအိမ်သာ) ရှိပါသလား။”',
        'pt-BR': '“Tem banheiro acessível para cadeirante (multiuso)?”'
      }
    },
    {
      id: 'ask-baby', topic: 'ask',
      ja: 'おむつ交換台の<wbr>あるトイレは<wbr>ありますか？',
      ro: 'Omutsu kōkandai no aru toire wa arimasu ka?',
      t: {
        vi: '“Ở đây có WC có bàn thay tã trẻ em không ạ?”',
        ja: '「おむつ交換台のあるトイレはありますか？」',
        en: '“Is there a restroom with a diaper changing table?”',
        zh: '“请问这里有带婴儿换尿布台的洗手间吗？”',
        ko: '“기저귀 교환대가 있는 화장실이 있나요?”',
        fil: '“Mayroon po bang banyong may palitan ng diaper?”',
        ne: '“के यहाँ बच्चाको डाइपर फेर्ने टेबल भएको शौचालय छ?”',
        id: '“Apakah ada toilet dengan meja ganti popok bayi?”',
        my: '“ကလေးဒိုင်ပါလဲစားပွဲပါတဲ့ အိမ်သာ ရှိပါသလား။”',
        'pt-BR': '“Tem banheiro com trocador de fraldas?”'
      }
    },

    /* --- Chủ đề 2: Hỏi đường --- */
    {
      id: 'way-toilet', topic: 'way',
      ja: 'すみません、<wbr>トイレは<wbr>どこですか？',
      ro: 'Sumimasen, toire wa doko desu ka?',
      t: {
        vi: '“Xin lỗi, nhà vệ sinh ở đâu ạ?”',
        ja: '「すみません、トイレはどこですか？」',
        en: '“Excuse me, where is the restroom?”',
        zh: '“不好意思，请问洗手间在哪里？”',
        ko: '“실례지만 화장실이 어디에 있나요?”',
        fil: '“Pasensya na po, nasaan po ang banyo?”',
        ne: '“माफ गर्नुहोस्, शौचालय कहाँ छ?”',
        id: '“Permisi, toiletnya di mana ya?”',
        my: '“ခွင့်လွှတ်ပါ၊ အိမ်သာ ဘယ်မှာလဲ။”',
        'pt-BR': '“Com licença, onde fica o banheiro?”'
      }
    },
    {
      id: 'way-konbini', topic: 'way',
      ja: '一番近い<wbr>コンビニは<wbr>どこですか？',
      ro: 'Ichiban chikai konbini wa doko desu ka?',
      t: {
        vi: '“Cửa hàng tiện lợi (konbini) gần nhất ở đâu ạ?”',
        ja: '「一番近いコンビニはどこですか？」',
        en: '“Where is the nearest convenience store?”',
        zh: '“请问最近的便利店在哪里？”',
        ko: '“가장 가까운 편의점은 어디에 있나요?”',
        fil: '“Saan po ang pinakamalapit na convenience store?”',
        ne: '“सबैभन्दा नजिकको कोन्बिनी (स्टोर) कहाँ छ?”',
        id: '“Di mana minimarket (konbini) terdekat?”',
        my: '“အနီးဆုံး ကွန်ဘီနီဆိုင် ဘယ်မှာလဲ။”',
        'pt-BR': '“Onde fica a loja de conveniência mais próxima?”'
      }
    },
    {
      id: 'way-station', topic: 'way',
      ja: '一番近い<wbr>駅は<wbr>どこですか？',
      ro: 'Ichiban chikai eki wa doko desu ka?',
      t: {
        vi: '“Nhà ga gần nhất ở đâu ạ?”',
        ja: '「一番近い駅はどこですか？」',
        en: '“Where is the nearest train station?”',
        zh: '“请问最近的车站在哪里？”',
        ko: '“가장 가까운 역은 어디에 있나요?”',
        fil: '“Saan po ang pinakamalapit na istasyon ng tren?”',
        ne: '“सबैभन्दा नजिकको रेल स्टेसन कहाँ छ?”',
        id: '“Di mana stasiun kereta terdekat?”',
        my: '“အနီးဆုံး ဘူတာရုံ ဘယ်မှာလဲ။”',
        'pt-BR': '“Onde fica a estação de trem mais próxima?”'
      }
    },
    {
      id: 'way-minutes', topic: 'way',
      ja: '歩いて<wbr>何分くらい<wbr>かかりますか？',
      ro: 'Aruite nanpun kurai kakarimasu ka?',
      t: {
        vi: '“Đi bộ mất khoảng bao nhiêu phút ạ?”',
        ja: '「歩いて何分くらいかかりますか？」',
        en: '“About how many minutes does it take on foot?”',
        zh: '“请问步行大约需要几分钟？”',
        ko: '“걸어서 몇 분 정도 걸리나요?”',
        fil: '“Ilang minuto po kaya kung lalakarin?”',
        ne: '“हिँडेर कति मिनेट जति लाग्छ?”',
        id: '“Kira-kira berapa menit jika jalan kaki?”',
        my: '“လမ်းလျှောက်ရင် မိနစ်ဘယ်လောက်လောက် ကြာမလဲ။”',
        'pt-BR': '“Leva mais ou menos quantos minutos a pé?”'
      }
    },

    /* --- Chủ đề 3: Nhờ giúp đỡ --- */
    {
      id: 'help-general', topic: 'help',
      ja: 'すみません、<wbr>助けて<wbr>ください。',
      ro: 'Sumimasen, tasukete kudasai.',
      t: {
        vi: '“Xin lỗi, làm ơn giúp tôi với ạ.”',
        ja: '「すみません、助けてください。」',
        en: '“Excuse me, please help me.”',
        zh: '“不好意思，请帮帮我。”',
        ko: '“실례지만 도와주세요.”',
        fil: '“Pasensya na po, pakitulungan po ako.”',
        ne: '“माफ गर्नुहोस्, कृपया मलाई मद्दत गर्नुहोस्।”',
        id: '“Permisi, tolong bantu saya.”',
        my: '“ခွင့်လွှတ်ပါ၊ ကူညီပေးပါ။”',
        'pt-BR': '“Com licença, pode me ajudar, por favor?”'
      }
    },
    {
      id: 'help-sick', topic: 'help',
      ja: '気分が<wbr>悪いです。<wbr>少し<wbr>休めますか？',
      ro: 'Kibun ga warui desu. Sukoshi yasumemasu ka?',
      t: {
        vi: '“Tôi thấy không khỏe trong người. Cho tôi nghỉ một chút được không ạ?”',
        ja: '「気分が悪いです。少し休めますか？」',
        en: '“I feel unwell. May I rest for a moment?”',
        zh: '“我觉得身体不太舒服，可以稍微休息一下吗？”',
        ko: '“몸이 좀 안 좋습니다. 잠시 쉴 수 있을까요?”',
        fil: '“Masama po ang pakiramdam ko. Puwede po bang magpahinga sandali?”',
        ne: '“मलाई अलि सन्चो छैन। के म एकछिन आराम गर्न सक्छु?”',
        id: '“Saya merasa kurang enak badan. Bolehkah saya istirahat sebentar?”',
        my: '“နေမကောင်းသလို ခံစားရပါတယ်။ ခဏနားလို့ ရမလား။”',
        'pt-BR': '“Não estou me sentindo bem. Posso descansar um pouco?”'
      }
    },
    {
      id: 'help-ostomate', topic: 'help',
      ja: 'オストメイト対応の<wbr>トイレを<wbr>探しています。',
      ro: 'Osutomeito taiō no toire o sagashite imasu.',
      t: {
        vi: '“Tôi đang tìm WC có thiết bị hỗ trợ người dùng túi hậu môn (ostomate).”',
        ja: '「オストメイト対応のトイレを探しています。」',
        en: '“I am looking for an ostomate-accessible restroom.”',
        zh: '“我正在寻找造口人士专用洗手间。”',
        ko: '“장루·요루 보유자(오스토메이트)용 화장실을 찾고 있습니다.”',
        fil: '“Naghahanap po ako ng ostomate-accessible na banyo.”',
        ne: '“म ओस्टोमेट (दिसा/पिसाब थैली) सुविधा भएको शौचालय खोज्दैछु।”',
        id: '“Saya sedang mencari toilet khusus pengguna ostomate.”',
        my: '“အော်စတိုမိတ် (ဝမ်း/ဆီးအိတ်) သုံး အိမ်သာ ရှာနေပါတယ်။”',
        'pt-BR': '“Estou procurando um banheiro adaptado para ostomizados.”'
      }
    },
    {
      id: 'help-route', topic: 'help',
      ja: 'ここに<wbr>行きたいです。<wbr>道順を<wbr>教えて<wbr>いただけますか？',
      ro: 'Koko ni ikitai desu. Michijun o oshiete itadakemasu ka?',
      t: {
        vi: '“Tôi muốn đến chỗ này. Bạn chỉ đường giúp tôi được không ạ?”',
        ja: '「ここに行きたいです。道順を教えていただけますか？」',
        en: '“I want to go here. Could you please show me the way?”',
        zh: '“我想去这里，请问可以告诉我怎么走吗？”',
        ko: '“여기에 가고 싶습니다. 가는 길을 알려주실 수 있나요?”',
        fil: '“Gusto ko pong pumunta rito. Puwede po bang ituro ang daan?”',
        ne: '“म यहाँ जान चाहन्छु। बाटो देखाइदिन सक्नुहुन्छ?”',
        id: '“Saya ingin pergi ke sini. Bisa tolong tunjukkan jalannya?”',
        my: '“ဒီနေရာကို သွားချင်ပါတယ်။ လမ်းညွှန်ပေးလို့ ရမလား။”',
        'pt-BR': '“Quero ir até aqui. Pode me mostrar o caminho, por favor?”'
      }
    },

    /* --- Chủ đề 4: Báo sự cố WC --- */
    {
      id: 'issue-paper', topic: 'issue',
      ja: 'すみません、<wbr>トイレットペーパーが<wbr>ありません。',
      ro: 'Sumimasen, toiretto pēpā ga arimasen.',
      t: {
        vi: '“Xin lỗi, hết giấy vệ sinh rồi ạ.”',
        ja: '「すみません、トイレットペーパーがありません。」',
        en: '“Excuse me, there is no toilet paper.”',
        zh: '“不好意思，没有卫生纸了。”',
        ko: '“실례지만 휴지가 없습니다.”',
        fil: '“Pasensya na po, wala pong tissue paper.”',
        ne: '“माफ गर्नुहोस्, ट्वाइलेट पेपर सकिएको छ।”',
        id: '“Permisi, tisu toiletnya habis.”',
        my: '“ခွင့်လွှတ်ပါ၊ အိမ်သာသုံးစက္ကူ ကုန်နေပါတယ်။”',
        'pt-BR': '“Com licença, acabou o papel higiênico.”'
      }
    },
    {
      id: 'issue-noflush', topic: 'issue',
      ja: 'すみません、<wbr>トイレの水が<wbr>流れません。',
      ro: 'Sumimasen, toire no mizu ga nagaremasen.',
      t: {
        vi: '“Xin lỗi, bồn cầu không xả được nước ạ.”',
        ja: '「すみません、トイレの水が流れません。」',
        en: '“Excuse me, the toilet will not flush.”',
        zh: '“不好意思，马桶冲不了水。”',
        ko: '“실례지만 변기 물이 내려가지 않습니다.”',
        fil: '“Pasensya na po, hindi po bumababa ang flush ng banyo.”',
        ne: '“माफ गर्नुहोस्, शौचालयको पानी फ्लस भएन।”',
        id: '“Permisi, air toiletnya tidak mau menyiram.”',
        my: '“ခွင့်လွှတ်ပါ၊ အိမ်သာရေ ဆွဲမကျပါဘူး။”',
        'pt-BR': '“Com licença, a descarga do vaso não funciona.”'
      }
    },
    {
      id: 'issue-clogged', topic: 'issue',
      ja: 'すみません、<wbr>トイレが<wbr>詰まっています。',
      ro: 'Sumimasen, toire ga tsumatte imasu.',
      t: {
        vi: '“Xin lỗi, bồn cầu bị tắc rồi ạ.”',
        ja: '「すみません、トイレが詰まっています。」',
        en: '“Excuse me, the toilet is clogged.”',
        zh: '“不好意思，马桶堵住了。”',
        ko: '“실례지만 변기가 막혔습니다.”',
        fil: '“Pasensya na po, barado po ang inidoro.”',
        ne: '“माफ गर्नुहोस्, शौचालय जाम भएको छ।”',
        id: '“Permisi, toiletnya tersumbat.”',
        my: '“ခွင့်လွှတ်ပါ၊ အိမ်သာ ပိတ်နေပါတယ်။”',
        'pt-BR': '“Com licença, o vaso está entupido.”'
      }
    },
    {
      id: 'issue-lock', topic: 'issue',
      ja: 'すみません、<wbr>トイレの鍵が<wbr>壊れています。',
      ro: 'Sumimasen, toire no kagi ga kowarete imasu.',
      t: {
        vi: '“Xin lỗi, khóa cửa nhà vệ sinh bị hỏng ạ.”',
        ja: '「すみません、トイレの鍵が壊れています。」',
        en: '“Excuse me, the restroom lock is broken.”',
        zh: '“不好意思，洗手间的门锁坏了。”',
        ko: '“실례지만 화장실 문 잠금장치가 고장 났습니다.”',
        fil: '“Pasensya na po, sira po ang lock ng pinto ng banyo.”',
        ne: '“माफ गर्नुहोस्, शौचालयको ढोकाको चुकुल बिग्रिएको छ।”',
        id: '“Permisi, kunci pintu toiletnya rusak.”',
        my: '“ခွင့်လွှတ်ပါ၊ အိမ်သာတံခါးသော့ ပျက်နေပါတယ်။”',
        'pt-BR': '“Com licença, a tranca da porta do banheiro está quebrada.”'
      }
    },
    {
      id: 'issue-dirty', topic: 'issue',
      ja: 'すみません、<wbr>トイレが<wbr>汚れています。',
      ro: 'Sumimasen, toire ga yogorete imasu.',
      t: {
        vi: '“Xin lỗi, nhà vệ sinh đang bị bẩn ạ.”',
        ja: '「すみません、トイレが汚れています。」',
        en: '“Excuse me, the restroom is dirty.”',
        zh: '“不好意思，洗手间比较脏，需要清洁。”',
        ko: '“실례지만 화장실이 더럽습니다.”',
        fil: '“Pasensya na po, marumi po ang banyo.”',
        ne: '“माफ गर्नुहोस्, शौचालय फोहोर छ।”',
        id: '“Permisi, toiletnya kotor.”',
        my: '“ခွင့်လွှတ်ပါ၊ အိမ်သာ ညစ်ပတ်နေပါတယ်။”',
        'pt-BR': '“Com licença, o banheiro está sujo.”'
      }
    },
    {
      id: 'issue-trapped', topic: 'issue',
      ja: 'すみません、<wbr>中に<wbr>閉じ込められました！',
      ro: 'Sumimasen, naka ni tojikomeraremashita!',
      t: {
        vi: '“Xin lỗi, tôi bị kẹt cửa ở bên trong rồi ạ!”',
        ja: '「すみません、中に閉じ込められました！」',
        en: '“Excuse me, I am locked inside!”',
        zh: '“不好意思，我被反锁在里面了！”',
        ko: '“실례지만 안에 갇혔습니다!”',
        fil: '“Pasensya na po, na-lock po ako sa loob!”',
        ne: '“माफ गर्नुहोस्, म भित्र थुनिएँ!”',
        id: '“Permisi, saya terkunci di dalam!”',
        my: '“ခွင့်လွှတ်ပါ၊ အထဲမှာ ပိတ်မိနေပါတယ်!”',
        'pt-BR': '“Com licença, fiquei trancado(a) aqui dentro!”'
      }
    }
  ];

  var TOPICS = [
    { id: 'ask',   key: 'tabAsk' },
    { id: 'way',   key: 'tabWay' },
    { id: 'help',  key: 'tabHelp' },
    { id: 'issue', key: 'tabIssue' },
    { id: 'fav',   key: 'tabFav' },
    { id: 'all',   key: 'tabAll' }
  ];

  var opts = null;
  var activeTopic = 'ask';
  var tabsEl = null;
  var listEl = null;

  function uiText(key) {
    var lang = opts ? opts.getLang() : 'vi';
    var d = UI[lang] || UI.vi;
    return d[key] || UI.vi[key] || key;
  }

  function plainJa(jaHtml) {
    return jaHtml.replace(/<wbr>/g, '');
  }

  function fillJaWithWbr(el, jaHtml) {
    el.textContent = '';
    var parts = jaHtml.split('<wbr>');
    for (var i = 0; i < parts.length; i++) {
      if (i > 0) el.appendChild(document.createElement('wbr'));
      if (parts[i]) el.appendChild(document.createTextNode(parts[i]));
    }
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        if (opts.toast) opts.toast(uiText('copiedPhrase'));
      }, function () {
        fallbackCopy(text);
      });
    } else {
      fallbackCopy(text);
    }
  }

  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      if (opts.toast) opts.toast(uiText('copiedPhrase'));
    } catch (e) {
      if (opts.toast) opts.toast(text);
    }
  }

  function makeSvg(id) {
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('aria-hidden', 'true');
    var use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', '#' + id);
    svg.appendChild(use);
    return svg;
  }

  function renderTabs() {
    if (!tabsEl) return;
    tabsEl.textContent = '';
    TOPICS.forEach(function (tp) {
      var count = tp.id === 'all' ? PHRASES.length : tp.id === 'fav' ? PHRASES.filter(function (p) { return window.WCPersonal && WCPersonal.isFavPhrase(p.id); }).length : PHRASES.filter(function (p) { return p.topic === tp.id; }).length;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'topic-tab' + (activeTopic === tp.id ? ' active' : '');
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', activeTopic === tp.id ? 'true' : 'false');
      btn.textContent = uiText(tp.key) + ' (' + count + ')';
      btn.addEventListener('click', function () {
        activeTopic = tp.id;
        renderTabs();
        renderList();
      });
      tabsEl.appendChild(btn);
    });
  }

  function renderList() {
    if (!listEl) return;
    var lang = opts.getLang();
    var canSpeak = opts.canSpeak();
    listEl.textContent = '';

    var items = activeTopic === 'all' ? PHRASES : activeTopic === 'fav' ? PHRASES.filter(function (p) { return window.WCPersonal && WCPersonal.isFavPhrase(p.id); }) : PHRASES.filter(function (p) { return p.topic === activeTopic; });
    items.forEach(function (ph) {
      var art = document.createElement('article');
      art.className = 'phrase';

      var pJa = document.createElement('p');
      pJa.className = 'ja-big';
      pJa.setAttribute('lang', 'ja');
      fillJaWithWbr(pJa, ph.ja);

      var pRo = document.createElement('p');
      pRo.className = 'romaji';
      pRo.textContent = ph.ro;

      var pMean = document.createElement('p');
      pMean.className = 'meaning';
      pMean.textContent = ph.t[lang] || ph.t.vi;

      var actions = document.createElement('div');
      actions.className = 'actions';

      var bShow = document.createElement('button');
      bShow.type = 'button';
      bShow.className = 'btn btn-solid';
      bShow.appendChild(makeSvg('i-big'));
      var spShow = document.createElement('span');
      spShow.textContent = opts.trCore('showStaff');
      bShow.appendChild(spShow);
      bShow.addEventListener('click', function () {
        opts.openStage(ph);
      });
      actions.appendChild(bShow);

      if (canSpeak) {
        var bSay = document.createElement('button');
        bSay.type = 'button';
        bSay.className = 'btn btn-line';
        bSay.appendChild(makeSvg('i-sound'));
        var spSay = document.createElement('span');
        spSay.textContent = opts.trCore('listen');
        bSay.appendChild(spSay);
        bSay.addEventListener('click', function () {
          opts.say(plainJa(ph.ja));
        });
        actions.appendChild(bSay);
      }

      var bCopy = document.createElement('button');
      bCopy.type = 'button';
      bCopy.className = 'btn btn-line';
      bCopy.appendChild(makeSvg('i-copy'));
      var spCopy = document.createElement('span');
      spCopy.textContent = uiText('copyBtn');
      bCopy.appendChild(spCopy);
      bCopy.addEventListener('click', function () {
        copyText(plainJa(ph.ja));
      });
      actions.appendChild(bCopy);

      if (window.WCPersonal) {
        var bFav = document.createElement('button');
        bFav.type = 'button';
        var isF = WCPersonal.isFavPhrase(ph.id);
        bFav.className = 'btn btn-line btn-fav' + (isF ? ' on' : '');
        bFav.setAttribute('aria-pressed', isF ? 'true' : 'false');
        bFav.textContent = isF ? '★' : '☆';
        bFav.addEventListener('click', function () {
          var now = WCPersonal.toggleFavPhrase(ph.id);
          bFav.classList.toggle('on', now);
          bFav.setAttribute('aria-pressed', now ? 'true' : 'false');
          bFav.textContent = now ? '★' : '☆';
          renderTabs();
          if (activeTopic === 'fav' && !now) renderList();
        });
        actions.appendChild(bFav);
      }

      art.appendChild(pJa);
      art.appendChild(pRo);
      art.appendChild(pMean);
      art.appendChild(actions);
      listEl.appendChild(art);
    });
  }

  window.WCPhrases = {
    init: function (config) {
      opts = config;
      tabsEl = document.getElementById('phrase-tabs');
      listEl = document.getElementById('phrases-list');
      renderTabs();
      renderList();
    },
    onLanguageChange: function () {
      renderTabs();
      renderList();
    },
    copyText: copyText,
    plainJa: plainJa,
    fillJaWithWbr: fillJaWithWbr,
    getCopyLabel: function () { return uiText('copyBtn'); },
    PHRASES: PHRASES
  };
})();
