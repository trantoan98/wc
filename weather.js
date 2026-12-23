/* Thời tiết nâng cao: dự báo theo giờ, mưa 1–3h tới, cảnh báo nắng nóng/sốc nhiệt, chỉ số UV, gió, cảnh báo tuyết (Open-Meteo, 10 ngôn ngữ) */
(function () {
  'use strict';

  var I18N = {
    vi: {
      hourlyTitle: 'Dự báo 24 giờ tới',
      rainNextTitle: 'Dự báo mưa 1–3 giờ tiếp theo',
      rainNone: 'Ít khả năng mưa trong 3 giờ tới',
      rainLikely: 'Có khả năng mưa lúc {t} ({p}%, {mm} mm)',
      uvLabel: 'Chỉ số UV',
      uvLow: 'Thấp', uvMod: 'Trung bình', uvHigh: 'Cao', uvVery: 'Rất cao',
      heatDangerTitle: 'Nguy cơ sốc nhiệt cao!',
      heatDangerBody: 'Cảm giác {t}°C. Hạn chế ra ngoài nắng, nghỉ nơi mát và uống nước điện giải ngay.',
      heatWarnTitle: 'Cảnh báo nắng nóng',
      heatWarnBody: 'Cảm giác {t}°C. Mang mũ/ô, thường xuyên uống nước và tránh nắng gắt.',
      heatCautionTitle: 'Chú ý giữ nước',
      heatCautionBody: 'Trời khá oi ({t}°C). Uống nước đều đặn khi đi bộ.',
      snowAlertTitle: 'Cảnh báo tuyết rơi',
      snowAlertBody: 'Có tuyết hiện tại hoặc trong vài giờ tới ({mm} cm). Đường có thể trơn trượt, chú ý giữ ấm.',
      nowLabel: 'Hiện tại'
    },
    ja: {
      hourlyTitle: '24時間予報',
      rainNextTitle: '今後1〜3時間の雨予報',
      rainNone: '今後3時間は雨の可能性が低いです',
      rainLikely: '{t}頃に雨の可能性（{p}%、{mm} mm）',
      uvLabel: 'UV指数',
      uvLow: '弱い', uvMod: '中程度', uvHigh: '強い', uvVery: '非常に強い',
      heatDangerTitle: '熱中症の危険が非常に高い！',
      heatDangerBody: '体感 {t}°C。無理な外出を避け、涼しい場所で水分・塩分を補給してください。',
      heatWarnTitle: '猛暑・熱中症に警戒',
      heatWarnBody: '体感 {t}°C。日傘や帽子を使い、こまめに水分補給をしてください。',
      heatCautionTitle: '水分補給に注意',
      heatCautionBody: 'やや蒸し暑い（体感 {t}°C）。移動中は定期的に水分を摂りましょう。',
      snowAlertTitle: '雪の注意報',
      snowAlertBody: '現在または数時間以内に降雪予報（{mm} cm）。路面の凍結・転倒と防寒に注意してください。',
      nowLabel: '現在'
    },
    en: {
      hourlyTitle: 'Next 24 hours',
      rainNextTitle: 'Rain in the next 1–3 hours',
      rainNone: 'Low chance of rain over the next 3 hours',
      rainLikely: 'Rain likely around {t} ({p}%, {mm} mm)',
      uvLabel: 'UV Index',
      uvLow: 'Low', uvMod: 'Moderate', uvHigh: 'High', uvVery: 'Very High',
      heatDangerTitle: 'Severe heatstroke risk!',
      heatDangerBody: 'Feels like {t}°C. Stay indoors or in shade and drink water with electrolytes.',
      heatWarnTitle: 'Heat advisory',
      heatWarnBody: 'Feels like {t}°C. Wear a hat/use shade and hydrate regularly.',
      heatCautionTitle: 'Stay hydrated',
      heatCautionBody: 'Warm conditions ({t}°C feels like). Drink water regularly while walking.',
      snowAlertTitle: 'Snow warning',
      snowAlertBody: 'Snow now or within the next few hours ({mm} cm). Watch for slippery roads and stay warm.',
      nowLabel: 'Now'
    },
    zh: {
      hourlyTitle: '未来 24 小时预报',
      rainNextTitle: '未来 1–3 小时降雨预报',
      rainNone: '未来 3 小时降雨概率较低',
      rainLikely: '预计 {t} 左右可能降雨（{p}%，{mm} mm）',
      uvLabel: '紫外线 UV',
      uvLow: '弱', uvMod: '中等', uvHigh: '强', uvVery: '极强',
      heatDangerTitle: '中暑风险极高！',
      heatDangerBody: '体感 {t}°C。请尽量避免烈日外出，在阴凉处休息并补充电解质水。',
      heatWarnTitle: '高温预警',
      heatWarnBody: '体感 {t}°C。请做好防晒并勤喝水。',
      heatCautionTitle: '注意补水',
      heatCautionBody: '天气较闷热（体感 {t}°C）。步行时请定时饮水。',
      snowAlertTitle: '降雪提醒',
      snowAlertBody: '当前或未来几小时有降雪（{mm} cm）。注意路面湿滑及防寒保暖。',
      nowLabel: '现在'
    },
    ko: {
      hourlyTitle: '향후 24시간 예보',
      rainNextTitle: '향후 1~3시간 강수 예보',
      rainNone: '향후 3시간 동안 비 올 가능성이 낮습니다',
      rainLikely: '{t}경 비 가능성 ({p}%, {mm} mm)',
      uvLabel: '자외선 UV',
      uvLow: '낮음', uvMod: '보통', uvHigh: '높음', uvVery: '매우 높음',
      heatDangerTitle: '온열질환 위험 매우 높음!',
      heatDangerBody: '체감 {t}°C. 야외 활동을 줄이고 그늘에서 수분과 전해질을 섭취하세요.',
      heatWarnTitle: '폭염 주의',
      heatWarnBody: '체감 {t}°C. 모자나 양산을 쓰고 수분을 자주 섭취하세요.',
      heatCautionTitle: '수분 섭취 유의',
      heatCautionBody: '다소 후덥지근합니다(체감 {t}°C). 이동 중 물을 자주 마시세요.',
      snowAlertTitle: '눈 경보',
      snowAlertBody: '현재 또는 곧 눈이 예상됩니다({mm} cm). 미끄러운 길과 보온에 주의하세요.',
      nowLabel: '현재'
    },
    fil: {
      hourlyTitle: 'Susunod na 24 oras',
      rainNextTitle: 'Ulan sa susunod na 1–3 oras',
      rainNone: 'Mababa ang tsansa ng ulan sa susunod na 3 oras',
      rainLikely: 'Posibleng umulan bandang {t} ({p}%, {mm} mm)',
      uvLabel: 'UV Index',
      uvLow: 'Mababa', uvMod: 'Katamtaman', uvHigh: 'Mataas', uvVery: 'Napakataas',
      heatDangerTitle: 'Mataas na panganib sa heatstroke!',
      heatDangerBody: 'Parang {t}°C. Manatili sa lilim/loob at uminom agad ng tubig at electrolytes.',
      heatWarnTitle: 'Babala sa matinding init',
      heatWarnBody: 'Parang {t}°C. Gumamit ng sumbrero/payong at uminom nang madalas.',
      heatCautionTitle: 'Uminom ng tubig',
      heatCautionBody: 'Medyo mainit ({t}°C). Regular na uminom habang naglalakad.',
      snowAlertTitle: 'Babala sa niyebe',
      snowAlertBody: 'May niyebe ngayon o sa ilang oras ({mm} cm). Mag-ingat sa madulas na daan.',
      nowLabel: 'Ngayon'
    },
    ne: {
      hourlyTitle: 'आगामी २४ घण्टाको पूर्वानुमान',
      rainNextTitle: 'आगामी १–३ घण्टामा वर्षा',
      rainNone: 'आगामी ३ घण्टामा वर्षाको सम्भावना कम छ',
      rainLikely: '{t} तिर वर्षाको सम्भावना ({p}%, {mm} mm)',
      uvLabel: 'UV सूचकाङ्क',
      uvLow: 'कम', uvMod: 'मध्यम', uvHigh: 'उच्च', uvVery: 'अति उच्च',
      heatDangerTitle: 'लु/हिटस्ट्रोकको उच्च जोखिम!',
      heatDangerBody: 'महसुस {t}°C। छायाँ/भित्र बस्नुहोस् र पानी तथा नुनपानी पिउनुहोस्।',
      heatWarnTitle: 'गर्मीको चेतावनी',
      heatWarnBody: 'महसुस {t}°C। छाता/टोपी प्रयोग गर्नुहोस् र बारम्बार पानी पिउनुहोस्।',
      heatCautionTitle: 'पानी पिउन ध्यान दिनुहोस्',
      heatCautionBody: 'मौसम अलि गर्मी छ ({t}°C)। हिँड्दा नियमित पानी पिउनुहोस्।',
      snowAlertTitle: 'हिमपात चेतावनी',
      snowAlertBody: 'अहिले वा केही घण्टामा हिउँ पर्न सक्छ ({mm} cm)। चिप्लो बाटो र चिसोबाट बच्नुहोस्।',
      nowLabel: 'अहिले'
    },
    id: {
      hourlyTitle: 'Prakiraan 24 jam ke depan',
      rainNextTitle: 'Prakiraan hujan 1–3 jam lagi',
      rainNone: 'Peluang hujan rendah dalam 3 jam ke depan',
      rainLikely: 'Berpotensi hujan sekitar {t} ({p}%, {mm} mm)',
      uvLabel: 'Indeks UV',
      uvLow: 'Rendah', uvMod: 'Sedang', uvHigh: 'Tinggi', uvVery: 'Sangat tinggi',
      heatDangerTitle: 'Risiko heatstroke tinggi!',
      heatDangerBody: 'Terasa {t}°C. Berteduh/masuk ruangan dan minum air beserta elektrolit.',
      heatWarnTitle: 'Peringatan cuaca panas',
      heatWarnBody: 'Terasa {t}°C. Pakai topi/payung dan rutin minum air.',
      heatCautionTitle: 'Jaga hidrasi',
      heatCautionBody: 'Cuaca agak gerah ({t}°C). Minum air secara teratur saat berjalan.',
      snowAlertTitle: 'Peringatan salju',
      snowAlertBody: 'Ada salju saat ini atau beberapa jam lagi ({mm} cm). Hati-hati jalan licin dan jaga kehangatan.',
      nowLabel: 'Kini'
    },
    my: {
      hourlyTitle: 'လာမည့် ၂၄ နာရီ ခန့်မှန်းချက်',
      rainNextTitle: 'လာမည့် ၁–၃ နာရီ မိုးရွာနိုင်ခြေ',
      rainNone: 'လာမည့် ၃ နာရီအတွင်း မိုးရွာနိုင်ခြေ နည်းပါသည်',
      rainLikely: '{t} ခန့်တွင် မိုးရွာနိုင်သည် ({p}%, {mm} mm)',
      uvLabel: 'UV အညွှန်းကိန်း',
      uvLow: 'နည်း', uvMod: 'အလယ်အလတ်', uvHigh: 'မြင့်', uvVery: 'အလွန်မြင့်',
      heatDangerTitle: 'အပူရှပ်နိုင်ခြေ အလွန်မြင့်!',
      heatDangerBody: 'ခံစားအပူချိန် {t}°C။ အရိပ်ထဲ/အတွင်းတွင်နားပြီး ဓာတ်ဆားရည်သောက်ပါ။',
      heatWarnTitle: 'အပူပြင်း သတိပေးချက်',
      heatWarnBody: 'ခံစားအပူချိန် {t}°C။ ဦးထုပ်/ထီးဆောင်ပြီး ရေမကြာခဏသောက်ပါ။',
      heatCautionTitle: 'ရေဓာတ်ဖြည့်ရန် သတိပြုပါ',
      heatCautionBody: 'အနည်းငယ်ပူအိုက်သည် ({t}°C)။ လမ်းလျှောက်စဉ် ရေပုံမှန်သောက်ပါ။',
      snowAlertTitle: 'နှင်းကျ သတိပေးချက်',
      snowAlertBody: 'လက်ရှိ သို့မဟုတ် နာရီအနည်းငယ်အတွင်း နှင်းကျနိုင်သည် ({mm} cm)။ လမ်းချော်တတ်သဖြင့် သတိထားပါ။',
      nowLabel: 'ယခု'
    },
    'pt-BR': {
      hourlyTitle: 'Próximas 24 horas',
      rainNextTitle: 'Chuva nas próximas 1–3 horas',
      rainNone: 'Baixa chance de chuva nas próximas 3 horas',
      rainLikely: 'Chuva provável por volta de {t} ({p}%, {mm} mm)',
      uvLabel: 'Índice UV',
      uvLow: 'Baixo', uvMod: 'Moderado', uvHigh: 'Alto', uvVery: 'Muito alto',
      heatDangerTitle: 'Alto risco de insolação!',
      heatDangerBody: 'Sensação de {t}°C. Fique na sombra/ambiente fechado e beba água com eletrólitos.',
      heatWarnTitle: 'Alerta de calor',
      heatWarnBody: 'Sensação de {t}°C. Use chapéu/sombra e hidrate-se com frequência.',
      heatCautionTitle: 'Mantenha-se hidratado',
      heatCautionBody: 'Clima abafado ({t}°C). Beba água regularmente ao caminhar.',
      snowAlertTitle: 'Alerta de neve',
      snowAlertBody: 'Neve agora ou nas próximas horas ({mm} cm). Cuidado com pisos escorregadios e agasalhe-se.',
      nowLabel: 'Agora'
    }
  };

  function wt(lang, key, vars) {
    var d = I18N[lang] || I18N.vi;
    var s = d[key] || I18N.vi[key] || key;
    if (vars) {
      Object.keys(vars).forEach(function (k) { s = s.replace('{' + k + '}', String(vars[k])); });
    }
    return s;
  }

  function isSnowCode(c) {
    return (c >= 71 && c <= 77) || c === 85 || c === 86;
  }

  function uvInfo(lang, val) {
    var v = val == null ? 0 : val;
    if (v >= 8) return { cls: 'uv-very', label: wt(lang, 'uvVery') };
    if (v >= 6) return { cls: 'uv-high', label: wt(lang, 'uvHigh') };
    if (v >= 3) return { cls: 'uv-mod', label: wt(lang, 'uvMod') };
    return { cls: 'uv-low', label: wt(lang, 'uvLow') };
  }

  function findStartHourIdx(d) {
    var H = d.hourly;
    if (!H || !Array.isArray(H.time) || !H.time.length) return -1;
    var cur = d.current && d.current.time ? String(d.current.time).slice(0, 13) : '';
    if (cur) {
      for (var i = 0; i < H.time.length; i++) {
        if (String(H.time[i]).slice(0, 13) === cur) return i;
      }
    }
    return 0;
  }

  function renderExtras(d, lang, iconFn) {
    var c = d.current || {};
    var H = d.hourly || {};
    var startIdx = findStartHourIdx(d);

    /* 1. UV stat */
    var uvEl = document.getElementById('uv');
    if (uvEl) {
      var uvVal = c.uv_index != null ? c.uv_index : (startIdx >= 0 && H.uv_index ? H.uv_index[startIdx] : null);
      uvEl.textContent = '';
      if (uvVal != null) {
        var num = document.createTextNode(uvVal.toFixed(1).replace(/\.0$/, ''));
        var info = uvInfo(lang, uvVal);
        var tag = document.createElement('span');
        tag.className = 'uv-tag ' + info.cls;
        tag.textContent = info.label;
        uvEl.appendChild(num);
        uvEl.appendChild(tag);
      } else {
        uvEl.textContent = '--';
      }
    }

    /* 2. Cảnh báo nắng nóng / sốc nhiệt & cảnh báo tuyết */
    var alertsEl = document.getElementById('weather-alerts');
    if (alertsEl) {
      alertsEl.textContent = '';
      var appT = c.apparent_temperature != null ? Math.round(c.apparent_temperature) : Math.round(c.temperature_2m || 0);
      var realT = c.temperature_2m || 0;
      var hum = c.relative_humidity_2m || 0;

      function addAlert(cls, ico, title, body) {
        var box = document.createElement('div');
        box.className = 'w-alert ' + cls;
        var spI = document.createElement('span'); spI.className = 'w-alert-ico'; spI.setAttribute('aria-hidden', 'true'); spI.textContent = ico;
        var txt = document.createElement('div');
        var st = document.createElement('strong'); st.textContent = title;
        var bd = document.createElement('span'); bd.textContent = body;
        txt.appendChild(st); txt.appendChild(bd);
        box.appendChild(spI); box.appendChild(txt);
        alertsEl.appendChild(box);
      }

      if (appT >= 35 || (realT >= 33 && hum >= 65)) {
        addAlert('danger', '🚨', wt(lang, 'heatDangerTitle'), wt(lang, 'heatDangerBody', { t: appT }));
      } else if (appT >= 31 || (realT >= 30 && hum >= 60)) {
        addAlert('heat', '🌡️', wt(lang, 'heatWarnTitle'), wt(lang, 'heatWarnBody', { t: appT }));
      } else if (appT >= 28) {
        addAlert('caution', '💧', wt(lang, 'heatCautionTitle'), wt(lang, 'heatCautionBody', { t: appT }));
      }

      var snowSum = c.snowfall || 0;
      var hasSnow = isSnowCode(c.weather_code) || snowSum > 0;
      if (startIdx >= 0 && Array.isArray(H.time)) {
        for (var s = startIdx; s < Math.min(startIdx + 12, H.time.length); s++) {
          var sAmt = (H.snowfall && H.snowfall[s]) || 0;
          snowSum += sAmt;
          if (sAmt > 0 || (H.weather_code && isSnowCode(H.weather_code[s]))) hasSnow = true;
        }
      }
      if (hasSnow) {
        addAlert('snow', '❄️', wt(lang, 'snowAlertTitle'), wt(lang, 'snowAlertBody', { mm: snowSum.toFixed(1) }));
      }
      alertsEl.hidden = alertsEl.children.length === 0;
    }

    /* 3. Dự báo mưa 1–3 giờ tới */
    var rainBox = document.getElementById('rain-next');
    if (rainBox && startIdx >= 0 && Array.isArray(H.time)) {
      rainBox.textContent = '';
      var slots = [];
      var peak = null;
      for (var k = 1; k <= 3; k++) {
        var idx = startIdx + k;
        if (idx >= H.time.length) break;
        var timeStr = String(H.time[idx]).slice(11, 16);
        var prob = (H.precipitation_probability && H.precipitation_probability[idx]) || 0;
        var mm = (H.precipitation && H.precipitation[idx]) || 0;
        var sl = { time: timeStr, prob: prob, mm: mm };
        slots.push(sl);
        if ((prob >= 40 || mm >= 0.2) && (!peak || prob > peak.prob || mm > peak.mm)) peak = sl;
      }
      var head = document.createElement('p');
      head.className = 'rain-next-head';
      head.textContent = peak
        ? ('🌧️ ' + wt(lang, 'rainLikely', { t: peak.time, p: peak.prob, mm: peak.mm.toFixed(1) }))
        : ('✓ ' + wt(lang, 'rainNextTitle') + ' · ' + wt(lang, 'rainNone'));
      rainBox.appendChild(head);

      var grid = document.createElement('div');
      grid.className = 'rain-next-grid';
      slots.forEach(function (sl) {
        var cell = document.createElement('div');
        cell.className = 'rain-slot' + ((sl.prob >= 40 || sl.mm >= 0.2) ? ' wet' : '');
        var rt = document.createElement('span'); rt.className = 'r-time'; rt.textContent = sl.time;
        var rp = document.createElement('span'); rp.className = 'r-prob'; rp.textContent = sl.prob + '%';
        var rm = document.createElement('span'); rm.className = 'r-mm'; rm.textContent = sl.mm.toFixed(1) + ' mm';
        cell.appendChild(rt); cell.appendChild(rp); cell.appendChild(rm);
        grid.appendChild(cell);
      });
      rainBox.appendChild(grid);
      rainBox.hidden = slots.length === 0;
    }

    /* 4. Dự báo theo giờ (24 giờ tới) */
    var hTitle = document.getElementById('hourly-title');
    if (hTitle) hTitle.textContent = wt(lang, 'hourlyTitle');
    var hList = document.getElementById('hourly');
    if (hList && startIdx >= 0 && Array.isArray(H.time)) {
      hList.textContent = '';
      var endIdx = Math.min(startIdx + 24, H.time.length);
      for (var h = startIdx; h < endIdx; h++) {
        var li = document.createElement('li');
        var ht = document.createElement('span'); ht.className = 'h-time';
        ht.textContent = h === startIdx ? wt(lang, 'nowLabel') : String(H.time[h]).slice(11, 16);
        var hi = document.createElement('span'); hi.className = 'h-ico'; hi.setAttribute('aria-hidden', 'true');
        hi.textContent = iconFn(H.weather_code ? H.weather_code[h] : 0)[0];
        var htmp = document.createElement('span'); htmp.className = 'h-temp';
        htmp.textContent = Math.round(H.temperature_2m ? H.temperature_2m[h] : 0) + '°';
        var hp = document.createElement('span'); hp.className = 'h-prob';
        hp.textContent = '💧' + ((H.precipitation_probability && H.precipitation_probability[h]) || 0) + '%';
        var hw = document.createElement('span'); hw.className = 'h-wind';
        hw.textContent = Math.round((H.wind_speed_10m && H.wind_speed_10m[h]) || 0) + ' km/h';
        li.appendChild(ht); li.appendChild(hi); li.appendChild(htmp); li.appendChild(hp); li.appendChild(hw);
        hList.appendChild(li);
      }
      var wrap = document.getElementById('hourly-wrap');
      if (wrap) wrap.hidden = false;
    }
  }

  window.WCWeather = {
    renderExtras: renderExtras,
    uvLabel: function (lang) { return wt(lang, 'uvLabel'); },
    API_PARAMS: 'current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,snowfall,weather_code,wind_speed_10m,uv_index&hourly=temperature_2m,precipitation_probability,precipitation,snowfall,weather_code,uv_index,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max,snowfall_sum&timezone=auto&forecast_days=4'
  };
})();
