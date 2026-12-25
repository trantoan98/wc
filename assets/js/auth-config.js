/* WC gần đây – Auth configuration (Supabase: Google + Apple + Passkey)
 * Paste your public Supabase project URL and anon/publishable key below,
 * OR configure them in the app UI (Cá nhân → Tài khoản → Cấu hình).
 * Never put a service_role key in client-side code.
 */
(function (root) {
  'use strict';

  var cfg = {
    provider: 'supabase',
    supabaseUrl: '',
    supabaseAnonKey: '',
    enableGoogle: true,
    enableApple: false, // Requires Apple Developer Program ($99/yr) in Supabase Dashboard
    enablePasskey: true, // Enable Authentication → Passkeys in Supabase Dashboard
    enableMagicLink: true,
    vapidPublicKey: 'BOSJ4VEItw2P7EEXuoScdG7DJcCyWttnlxnqHCMqmhKoP7_lrWteWi0kas9cbq0tNKeLMeZ1rE93nurYcScWiNA', // Public VAPID key for Web Push earthquake/tsunami alerts (never put private key here)
    pushFunctionPath: '/functions/v1/quake-push'
  };

  if (root) root.WCAuthConfig = cfg;
  if (typeof module !== 'undefined' && module.exports) module.exports = cfg;
})(typeof window !== 'undefined' ? window : globalThis);
