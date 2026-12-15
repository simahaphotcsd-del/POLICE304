/* ตัวเชื่อมข้อมูล: Google Apps Script (Google Sheet) หรือโหมดสาธิตในหน่วยความจำ */
window.Api = (function () {
  let demo = null;
  const conf = () => ({
    url: localStorage.getItem('api_url') || (window.APP_CONFIG && window.APP_CONFIG.API_URL) || '',
    token: localStorage.getItem('api_token') || ''
  });
  const isDemo = () => !conf().url;

  async function call(body) {
    const { url, token } = conf();
    // text/plain เพื่อเลี่ยง CORS preflight ของ Apps Script
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ token }, body)) });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || 'เกิดข้อผิดพลาดจากเซิร์ฟเวอร์');
    return j;
  }
  async function load() {
    if (isDemo()) {
      if (!demo) demo = await (await fetch('demo-data.json')).json();
      return JSON.parse(JSON.stringify(demo));
    }
    return (await call({ action: 'all' })).data;
  }
  async function write(ops) {
    if (isDemo()) { Engine.applyOps(demo, ops); return; }
    await call({ action: 'write', ops });
  }
  function save(url, token) { localStorage.setItem('api_url', url.trim()); localStorage.setItem('api_token', token.trim()); }
  function clear() { localStorage.removeItem('api_url'); localStorage.removeItem('api_token'); demo = null; }
  return { load, write, save, clear, isDemo, conf };
})();
