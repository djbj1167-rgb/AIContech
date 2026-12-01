// 작업자·관리자 화면이 함께 쓰는 앱 뼈대: 헤더, 해시 라우팅, 화면 교체, 현장 선택, 로그아웃.
import { post } from './api.js';
import { initModal, closeModal } from './components/modal.js';
import { cfg, loadConfig } from './config.js';
import { $, $$, esc, h, render, toast } from './dom.js';

const SITE_KEY = 'fsp.siteId';

/**
 * @param {{ title: string, subtitle: string, nav: {key: string, label: string}[], views: Record<string, () => Promise<{mount: Function}>>, siteSelector?: boolean }} opts
 */
export async function bootApp({ title, subtitle, nav, views, siteSelector = false }) {
  initModal();
  try {
    await loadConfig();
  } catch (e) {
    $('#view').innerHTML = `<div class="page"><div class="banner">${esc(e.message)}</div></div>`;
    return;
  }

  let siteId = sessionStorage.getItem(SITE_KEY) || '';
  if (!cfg.sites.some((s) => s.id === siteId)) siteId = '';
  let current = null;
  let token = 0;

  const ctx = {
    cfg,
    get siteId() { return siteId; },
    get sites() { return siteId ? cfg.sites.filter((s) => s.id === siteId) : cfg.sites; },
    params: [],
    navigate(path) { location.hash = `#/${path}`; },
    /** 같은 화면을 다시 그린다. */
    reload() { show(); },
  };

  render($('#hdr'), h`
    <div class="logo">${title}<small>${subtitle}</small></div>
    <nav id="nav">${nav.map((n) => h`<button data-tab="${n.key}">${n.label}</button>`)}</nav>
    ${siteSelector ? h`<select id="siteSel" aria-label="현장 선택" class="sitesel"><option value="">전체 권한 현장</option>${cfg.sites.map((s) => h`<option value="${s.id}" ${s.id === siteId ? 'selected' : ''}>${s.name}</option>`)}</select>` : ''}
    <div class="userbox"><span>${cfg.user.name}</span><button class="btn" id="logoutBtn">로그아웃</button></div>`);

  $('#nav').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) ctx.navigate(b.dataset.tab);
  });
  $('#logoutBtn').addEventListener('click', async () => {
    try { await post('/api/auth/logout'); } finally { location.href = '/login'; }
  });
  $('#siteSel')?.addEventListener('change', (e) => {
    siteId = e.target.value;
    sessionStorage.setItem(SITE_KEY, siteId);
    show(); // 현장을 바꾸면 선택한 문서와 필터를 모두 초기화한다.
  });

  async function show() {
    const [key = nav[0].key, ...params] = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
    const route = views[key] ? key : nav[0].key;
    ctx.params = views[key] ? params : [];
    const my = ++token;
    closeModal();
    if (current) { try { current(); } catch { /* 해제 중 오류는 무시 */ } current = null; }
    $$('#nav button').forEach((b) => b.classList.toggle('on', b.dataset.tab === route));
    const root = $('#view');
    root.innerHTML = '';
    window.scrollTo(0, 0);
    try {
      const mod = await views[route]();
      if (my !== token) return;
      const un = await mod.mount(root, ctx);
      if (my !== token) { un?.(); return; }
      current = un || null;
    } catch (e) {
      if (my !== token) return;
      console.error(e);
      root.innerHTML = `<div class="page"><div class="banner">화면을 불러오지 못했습니다. ${esc(e.message)}</div></div>`;
      toast('화면을 불러오지 못했습니다');
    }
  }

  window.addEventListener('hashchange', show);
  await show();
  return ctx;
}
