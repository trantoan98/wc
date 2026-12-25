/* Japanese Speech Assistant: TTS playback, fullscreen #stage dialog, copy, and topic-filtered phrase library */
(function () {
  'use strict';

  var TOPICS = [
    { id: 'ask',   key: 'tabAsk' },
    { id: 'way',   key: 'tabWay' },
    { id: 'help',  key: 'tabHelp' },
    { id: 'issue', key: 'tabIssue' },
    { id: 'fav',   key: 'tabFav' },
    { id: 'all',   key: 'tabAll' }
  ];

  var canSpeak = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  var opts = null;
  var activeTopic = 'ask';
  var activePhrase = null;
  var tabsEl, listEl, stage, stJa, stRo, stMean, stSay, stCopy, stClose, stBody;

  function ui(key) { return (opts && opts.trSection('phrasesUi', key)) || key; }
  function plainJa(jaHtml) { return String(jaHtml || '').replace(/<wbr>/g, ''); }

  function fillJaWithWbr(el, jaHtml) {
    el.textContent = '';
    var parts = String(jaHtml || '').split('<wbr>');
    for (var i = 0; i < parts.length; i++) {
      if (i > 0) el.appendChild(document.createElement('wbr'));
      if (parts[i]) el.appendChild(document.createTextNode(parts[i]));
    }
  }

  var activeAudio = null;
  var missingAudio = Object.create(null);
  var AVAILABLE_AUDIO = {
    'ask-borrow': true,
    'ask-buy': true,
    'ask-key': true,
    'ask-wheelchair': true,
    'ask-baby': true,
    'way-toilet': true,
    'way-konbini': true,
    'way-station': true,
    'way-minutes': true,
    'help-general': true,
    'help-sick': true,
    'help-ostomate': true,
    'help-route': true,
    'issue-paper': true,
    'issue-noflush': true,
    'issue-clogged': true,
    'issue-lock': true,
    'issue-dirty': true,
    'issue-trapped': true
  };

  function speakTts(text) {
    if (!canSpeak) return;
    try {
      speechSynthesis.cancel();
      if (typeof speechSynthesis.resume === 'function') speechSynthesis.resume();
      var u = new SpeechSynthesisUtterance(text);
      u.lang = 'ja-JP';
      u.rate = 0.85;
      var voices = speechSynthesis.getVoices();
      var exactJa = null, fallbackJa = null;
      for (var i = 0; i < voices.length; i++) {
        var vl = String(voices[i].lang || '').replace('_', '-').toLowerCase();
        if (vl === 'ja-jp') { exactJa = voices[i]; break; }
        if (!fallbackJa && vl.indexOf('ja') === 0) fallbackJa = voices[i];
      }
      if (exactJa || fallbackJa) u.voice = exactJa || fallbackJa;
      speechSynthesis.speak(u);
    } catch (e) {}
  }

  function stopAudio() {
    if (activeAudio) {
      try { activeAudio.pause(); activeAudio.currentTime = 0; } catch (e) {}
      activeAudio = null;
    }
    if (canSpeak) {
      try { speechSynthesis.cancel(); } catch (e) {}
    }
  }

  function say(text, phraseId) {
    stopAudio();
    var hasPrebuilt = !!(phraseId && (AVAILABLE_AUDIO[phraseId] ||
      (typeof window !== 'undefined' && window.WCPhraseAudioIds && window.WCPhraseAudioIds[phraseId])));
    if (hasPrebuilt && typeof Audio === 'function' && !missingAudio[phraseId]) {
      try {
        var a = new Audio('assets/audio/phrases/' + encodeURIComponent(phraseId) + '.mp3');
        activeAudio = a;
        var fellBack = false;
        var fallback = function () {
          if (fellBack) return;
          fellBack = true;
          missingAudio[phraseId] = true;
          if (activeAudio === a) activeAudio = null;
          speakTts(text);
        };
        a.addEventListener('error', fallback, { once: true });
        a.addEventListener('ended', function () { if (activeAudio === a) activeAudio = null; }, { once: true });
        var p = a.play();
        if (p && typeof p.catch === 'function') p.catch(fallback);
        return;
      } catch (e) {}
    }
    speakTts(text);
  }
  if (canSpeak) {
    try { speechSynthesis.getVoices(); if ('onvoiceschanged' in speechSynthesis) speechSynthesis.addEventListener('voiceschanged', function () { speechSynthesis.getVoices(); }); } catch (e) {}
  }

  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      var host = (stage && stage.open) ? stage : document.body;
      host.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      host.removeChild(ta);
      if (opts && opts.toast) opts.toast(ok ? ui('copiedPhrase') : text, ok ? 'ok' : '');
    } catch (e) {
      if (opts && opts.toast) opts.toast(text);
    }
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        if (opts && opts.toast) opts.toast(ui('copiedPhrase'), 'ok');
      }, function () { fallbackCopy(text); });
    } else { fallbackCopy(text); }
  }

  function makeSvg(id) {
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('aria-hidden', 'true');
    var use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', 'assets/icons/sprite.svg#' + id);
    svg.appendChild(use);
    return svg;
  }

  function getPhrases() { return (opts && opts.getPhrases()) || []; }

  function openStage(ph) {
    activePhrase = ph;
    fillJaWithWbr(stJa, ph.ja);
    stRo.textContent = ph.ro;
    stMean.textContent = opts.getLang() === 'ja' ? '' : (ph.meaning || '');
    stage.setAttribute('aria-label', opts.trCore('stageLabel'));
    if (typeof stage.showModal === 'function') { if (!stage.open) stage.showModal(); }
    else stage.setAttribute('open', '');
  }

  function closeStage() {
    if (typeof stage.close === 'function') { if (stage.open) stage.close(); }
    else stage.removeAttribute('open');
  }

  function renderTabs() {
    if (!tabsEl) return;
    var all = getPhrases();
    tabsEl.textContent = '';
    TOPICS.forEach(function (tp) {
      var count = tp.id === 'all' ? all.length :
                  tp.id === 'fav' ? all.filter(function (p) { return window.WCFavorites && WCFavorites.isFavPhrase(p.id); }).length :
                  all.filter(function (p) { return p.topic === tp.id; }).length;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'topic-tab' + (activeTopic === tp.id ? ' active' : '');
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', activeTopic === tp.id ? 'true' : 'false');
      btn.textContent = ui(tp.key) + ' (' + count + ')';
      btn.addEventListener('click', function () { activeTopic = tp.id; renderTabs(); renderList(); });
      tabsEl.appendChild(btn);
    });
  }

  function renderList() {
    if (!listEl) return;
    var all = getPhrases();
    listEl.textContent = '';
    var items = activeTopic === 'all' ? all :
                activeTopic === 'fav' ? all.filter(function (p) { return window.WCFavorites && WCFavorites.isFavPhrase(p.id); }) :
                all.filter(function (p) { return p.topic === activeTopic; });

    if (!items.length && activeTopic === 'fav') {
      var empty = document.createElement('p');
      empty.className = 'p-empty';
      empty.textContent = opts.trCore('phrasesEmptyFav');
      listEl.appendChild(empty);
      return;
    }

    items.forEach(function (ph) {
      var art = document.createElement('article'); art.className = 'phrase';
      var pJa = document.createElement('p'); pJa.className = 'ja-big'; pJa.setAttribute('lang', 'ja'); fillJaWithWbr(pJa, ph.ja);
      var pRo = document.createElement('p'); pRo.className = 'romaji'; pRo.textContent = ph.ro;
      var pMean = document.createElement('p'); pMean.className = 'meaning'; pMean.textContent = ph.meaning || '';

      var actions = document.createElement('div'); actions.className = 'actions';
      var bShow = document.createElement('button'); bShow.type = 'button'; bShow.className = 'btn btn-solid';
      bShow.appendChild(makeSvg('i-big'));
      var spS = document.createElement('span'); spS.textContent = opts.trCore('showStaff'); bShow.appendChild(spS);
      bShow.addEventListener('click', function () { openStage(ph); });
      actions.appendChild(bShow);

      if (canSpeak) {
        var bSay = document.createElement('button'); bSay.type = 'button'; bSay.className = 'btn btn-line';
        bSay.appendChild(makeSvg('i-sound'));
        var spL = document.createElement('span'); spL.textContent = opts.trCore('listen'); bSay.appendChild(spL);
        bSay.addEventListener('click', function () { say(plainJa(ph.ja), ph.id); });
        actions.appendChild(bSay);
      }

      var bCopy = document.createElement('button'); bCopy.type = 'button'; bCopy.className = 'btn btn-line';
      bCopy.appendChild(makeSvg('i-copy'));
      var spC = document.createElement('span'); spC.textContent = ui('copyBtn'); bCopy.appendChild(spC);
      bCopy.addEventListener('click', function () { copyText(plainJa(ph.ja)); });
      actions.appendChild(bCopy);

      if (window.WCFavorites) {
        var bFav = document.createElement('button'); bFav.type = 'button';
        var isF = WCFavorites.isFavPhrase(ph.id);
        bFav.className = 'btn btn-line btn-fav' + (isF ? ' on' : '');
        bFav.setAttribute('aria-pressed', isF ? 'true' : 'false');
        bFav.setAttribute('aria-label', WCFavorites.saveBtnLabel(isF));
        bFav.textContent = isF ? '★' : '☆';
        bFav.addEventListener('click', function () {
          var now = WCFavorites.toggleFavPhrase(ph.id);
          bFav.classList.toggle('on', now);
          bFav.setAttribute('aria-pressed', now ? 'true' : 'false');
          bFav.setAttribute('aria-label', WCFavorites.saveBtnLabel(now));
          bFav.textContent = now ? '★' : '☆';
          renderTabs();
          if (activeTopic === 'fav' && !now) renderList();
        });
        actions.appendChild(bFav);
      }

      art.appendChild(pJa); art.appendChild(pRo); art.appendChild(pMean); art.appendChild(actions);
      listEl.appendChild(art);
    });
  }

  window.WCSpeech = {
    init: function (config) {
      opts = config;
      tabsEl = document.getElementById('phrase-tabs');
      listEl = document.getElementById('phrases-list');
      stage = document.getElementById('stage');
      stJa = document.getElementById('stage-ja');
      stRo = document.getElementById('stage-ro');
      stMean = document.getElementById('stage-meaning');
      stSay = document.getElementById('stage-say');
      stCopy = document.getElementById('stage-copy');
      stClose = document.getElementById('stage-close');
      stBody = document.getElementById('stage-body');

      if (!canSpeak && stSay) stSay.hidden = true;
      stage.addEventListener('close', function () { activePhrase = null; stopAudio(); });
      stBody.addEventListener('click', closeStage);
      stClose.addEventListener('click', closeStage);
      stSay.addEventListener('click', function () { say(stJa.textContent, activePhrase && activePhrase.id); });
      stCopy.addEventListener('click', function () { copyText(stJa.textContent); });

      renderTabs();
      renderList();
    },
    onLanguageChange: function () {
      if (activePhrase && activePhrase.id && stage.open) {
        var found = getPhrases().find(function (p) { return p.id === activePhrase.id; });
        if (found) { activePhrase = found; stMean.textContent = opts.getLang() === 'ja' ? '' : (found.meaning || ''); }
      }
      renderTabs();
      renderList();
    },
    showCard: function (ja, ro, meaning) {
      if (!stage) return;
      openStage({ id: null, ja: ja, ro: ro || '', meaning: meaning || '' });
    },
    copyText: copyText,
    say: say
  };
})();
