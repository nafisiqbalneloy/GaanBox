// Asking to be told when a song lands: the line under the turntable, the card after copying the link, and the way there on an iPhone.
import { ask } from './record.mjs';

const $ = id => document.getElementById(id);
const agent = navigator.userAgent;
const android = /Android/.test(agent);
const apple = /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1); // an iPad says it is a Mac
const inApp = /Instagram|FBAN|FBAV|FB_IAB/.test(agent);
const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const able = !inApp && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const guided = !able && !installed && (apple || (inApp && android)); // not here, but we can say where

const memory = {
  get(key) { try { return localStorage.getItem(key); } catch (_) { return null; } },
  set(key, value) { try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch (_) { /* no storage */ } },
};
const bytes = text => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

/** @returns what the page needs: ready() once the box is open, offer() after the link is copied, forget() before locking. */
export function setBell({ box, toast }) {
  const flag = `bell-${box}`;
  const path = `/api/bell?box=${box}`;
  let on = false;

  function paint() {
    $('bell').hidden = on || !(able || guided);
    $('bell-off').hidden = !on;
    if (on) $('bell-card').hidden = true;
  }

  async function listen() {
    const registration = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    const key = bytes((await ask('GET', path)).key);
    let address = await registration.pushManager.getSubscription();
    const old = address?.options?.applicationServerKey;
    if (old && String(new Uint8Array(old)) !== String(key)) { await address.unsubscribe(); address = null; }
    address ||= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    await ask('POST', path, address.toJSON());
    memory.set(flag, '1');
    on = true;
  }

  async function turnOn(button) {
    memory.set('bell-asked', '1');
    $('bell-card').hidden = true;
    if (guided) return $('bell-help').showModal();
    button.disabled = true;
    try {
      const answer = await Notification.requestPermission(); // first, while the tap still counts
      if (answer === 'granted') {
        await listen();
        toast('Done. We’ll tell you when a song lands.');
      } else if (answer === 'denied') toast('Notifications are blocked here. Allow them for this site in your browser’s settings.');
    } catch (err) {
      toast(err.status || !navigator.onLine ? err.message : 'This browser couldn’t turn them on. Try Chrome or Safari.');
    }
    button.disabled = false;
    paint();
  }

  /** Stops them for this box in this browser. */
  async function forget() {
    if (!memory.get(flag)) return;
    const address = await (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription();
    if (address) await ask('DELETE', path, { endpoint: address.endpoint });
    memory.set(flag, null);
    on = false;
    let others = true;
    try { others = Object.keys(localStorage).some(k => /^bell-(?!asked$)/.test(k)); } catch (_) { /* leave it */ }
    if (address && !others) await address.unsubscribe();
  }

  function offer(title) {
    if (on || !(able || guided) || memory.get('bell-asked') || (able && Notification.permission === 'denied')) return false;
    $('bell-title').textContent = title;
    $('bell-card').hidden = false;
    return true;
  }

  const no = () => { memory.set('bell-asked', '1'); $('bell-card').hidden = true; };
  $('bell-on').addEventListener('click', e => turnOn(e.currentTarget));
  $('bell-yes').addEventListener('click', e => turnOn(e.currentTarget));
  $('bell-no').addEventListener('click', no);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('bell-card').hidden) no(); });
  $('bell-off').addEventListener('click', async e => {
    const button = e.currentTarget;
    button.disabled = true;
    try { await forget(); toast('Notifications are off for this box.'); } catch (err) { toast(err.message); }
    button.disabled = false;
    paint();
  });
  $('bell-help-close').addEventListener('click', () => $('bell-help').close());
  $('bell-help').addEventListener('click', e => { if (e.target === $('bell-help')) $('bell-help').close(); });
  $('help-chrome').href = `intent://${location.host}/${box}/box#Intent;scheme=https;package=com.android.chrome;end`;
  $('help-app').hidden = !inApp;
  $('help-app-iphone').hidden = !apple;
  $('help-chrome').hidden = !android;
  $('help-home').hidden = !apple;

  return {
    async ready() {
      on = able && !!memory.get(flag) && Notification.permission === 'granted';
      if (!on) memory.set(flag, null);
      paint();
      // The browser may have changed the address since last time, so it is sent again.
      if (on) await listen().catch(err => console.error(err));
      else if (installed) offer('Your box is on your Home Screen');
    },
    offer,
    forget,
  };
}
