export default [
  {
    files: ['assets/js/**/*.js'],
    languageOptions: {
      ecmaVersion: 2020,
      sourceType: 'script',
      globals: {
        window: 'readonly',
        document: 'readonly',
        navigator: 'readonly',
        location: 'readonly',
        history: 'readonly',
        localStorage: 'readonly',
        sessionStorage: 'readonly',
        caches: 'readonly',
        fetch: 'readonly',
        Request: 'readonly',
        Response: 'readonly',
        URL: 'readonly',
        URLSearchParams: 'readonly',
        Blob: 'readonly',
        FileReader: 'readonly',
        Event: 'readonly',
        CustomEvent: 'readonly',
        Audio: 'readonly',
        AudioContext: 'readonly',
        webkitAudioContext: 'readonly',
        SpeechSynthesisUtterance: 'readonly',
        speechSynthesis: 'readonly',
        AbortController: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        requestAnimationFrame: 'readonly',
        cancelAnimationFrame: 'readonly',
        confirm: 'readonly',
        console: 'readonly',
        globalThis: 'readonly',
        module: 'readonly',
        L: 'readonly',
        Tesseract: 'readonly',
        WCFavorites: 'readonly',
        WCSpeech: 'readonly',
        WCPrefectures: 'readonly',
        WCWeather: 'readonly',
        WCJpAddr: 'readonly',
        WCCamera: 'readonly',
        WCLocate: 'readonly',
        WCHours: 'readonly',
        WCStations: 'readonly',
        WCGeocode: 'readonly',
        WCProviders: 'readonly',
        WCVoiceNav: 'readonly',
        WCNearby: 'readonly',
        WCMaps: 'readonly',
        WCEmergency: 'readonly',
        WCStationFloors: 'readonly',
        WCOfflinePacks: 'readonly',
        WCA11y: 'readonly',
        WCOfflineMap: 'readonly',
        WCShareTarget: 'readonly',
        WCAddrAutoClear: 'readonly',
        WCVoiceSearch: 'readonly'
      }
    },
    rules: {
      'no-unused-vars': ['warn', { args: 'none' }],
      'no-undef': 'error',
      'no-redeclare': 'error',
      'eqeqeq': ['warn', 'smart'],
      'no-eval': 'error',
      'no-implied-eval': 'error'
    }
  },
  {
    files: ['scripts/**/*.mjs', 'tests/**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        process: 'readonly',
        console: 'readonly',
        Buffer: 'readonly',
        URL: 'readonly',
        fetch: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly'
      }
    },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': ['warn', { args: 'none' }]
    }
  }
];
