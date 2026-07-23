(async function(){
  // Static-mode detection: when running from a static server without backend, fall back to mock data
  let WRC_STATIC_MODE = false;
  try{
    const probe = await fetch('/api/_health', { credentials: 'include' });
    if (!probe.ok) WRC_STATIC_MODE = true;
  }catch(e){ WRC_STATIC_MODE = true; }

  // Minimal in-memory mock store used only in static mode
  if (WRC_STATIC_MODE) {
    window.__wrcMockStore = window.__wrcMockStore || {};
    const now = new Date().toISOString();
    window.__wrcMockStore.settings = window.__wrcMockStore.settings || { id:1, email: 'hello@wahrunclub.pk', phone: '+92 326 2292447' };
    window.__wrcMockStore.events = window.__wrcMockStore.events || [
      { id: 'evt1', title: 'Sunday Community Run', datetime: now, description: 'A friendly 5K/10K run', location: 'Wah Cantt', imageUrl: '', totalSlots: 200, registeredSlots: 24, enableCountdown: false }
    ];
    window.__wrcMockStore.merch = window.__wrcMockStore.merch || [ { id:'m1', name:'Club Tee', description:'Soft cotton tee', price:1200, stockVolume:10, imageUrl:'' } ];
    window.__wrcMockStore.memberships = window.__wrcMockStore.memberships || [];
    window.__wrcMockStore.orders = window.__wrcMockStore.orders || [];
    window.__wrcMockStore.audit = window.__wrcMockStore.audit || [];
  }

  async function fetchJson(path, opts){
    if (WRC_STATIC_MODE) {
      // route known read endpoints to mock store
      if (path === '/api/public/settings') return window.__wrcMockStore.settings;
      if (path === '/api/events' || path === '/api/events/') return window.__wrcMockStore.events;
      if (path === '/api/admin/protected/merchandise' || path === '/api/public/merchandise' || path === '/api/merchandise') return window.__wrcMockStore.merch;
      if (path.startsWith('/api/events/') && path.endsWith('/export')) return [];
      if (path.startsWith('/api/admin/protected') && path.includes('audit-logs')) return window.__wrcMockStore.audit;
      if (path.startsWith('/api/admin/protected/memberships')) return window.__wrcMockStore.memberships;
      // default: return empty array/object
      return {};
    }
    const res = await fetch(path, Object.assign({ credentials: 'include' }, opts));
    if (!res.ok) throw new Error('Fetch error '+res.status);
    return res.json();
  }

  // Helper to fetch CSRF token - in static mode return null
  async function getCsrf(){
    if (WRC_STATIC_MODE) return null;
    try{
      const r = await fetch('/api/csrf-token', { credentials: 'include' });
      if (!r.ok) return null;
      const j = await r.json();
      return j.csrfToken;
    }catch(e){ return null; }
  }

  // Load site-wide settings and update footer/contact (best-effort)
  try{
    const s = await fetchJson('/api/public/settings');
    if(s){
      const footEmail = document.querySelector('footer a[href^="mailto:"]') || null;
      if(footEmail && s.email) footEmail.href = 'mailto:'+s.email; // best-effort
      // also update text nodes that match default contact
      document.querySelectorAll('footer').forEach(f=>{
        if(s.email) f.innerHTML = f.innerHTML.replace(/hello@wahrunclub.pk/g, s.email);
        if(s.phone) f.innerHTML = f.innerHTML.replace(/\+92 326 2292447/g, s.phone);
      });
    }
  }catch(e){ console.warn('Could not load settings', e); }

  // Helper to fetch CSRF token
  async function getCsrf(){
    try{
      const r = await fetch('/api/csrf-token', { credentials: 'include' });
      if (!r.ok) return null;
      const j = await r.json();
      return j.csrfToken;
    }catch(e){ return null; }
  }

  // Helper to populate events list when on events page
  function mountEventsFromApi(){
    try{
      // find a container used by prototype — #eventsList is used by the prototype markup
      const container = document.getElementById('eventsList');
      if(!container) return;
      fetchJson('/api/events').then(events=>{
        container.innerHTML = '';
        events.forEach(e => {
          const html = window.eventCard ? window.eventCard({ id:e.id, title:e.title, date:e.datetime, desc:e.description||'', location:e.location||'', distances:'', img:e.imageUrl||'', total:e.totalSlots||0, registered:e.registeredSlots||0, countdown:e.enableCountdown||false }) : `<div>${e.title}</div>`;
          const wrapper = document.createElement('div'); wrapper.innerHTML = html; container.appendChild(wrapper.firstElementChild);
        });
      }).catch(err=>console.error(err));
    }catch(err){console.warn(err)}
  }

  // If runPageScripts exists, wrap it to refresh events after page render
  if(window.runPageScripts){
    const original = window.runPageScripts;
    window.runPageScripts = function(page,param){
      const ret = original(page,param);
      if(page === 'events') setTimeout(mountEventsFromApi, 120);
      if(page === 'admin') setTimeout(()=>{ loadAdminOverview(); }, 160);
      return ret;
    }
  } else {
    // attempt to mount on load
    document.addEventListener('DOMContentLoaded', mountEventsFromApi);
  }

  // Override submit handlers to call backend endpoints
  window.submitRegistration = async function(id){
    const form = document.querySelector('#regForm');
    if(!form){ alert('Registration form not found'); return; }
    const body = {};
    new FormData(form).forEach((v,k)=> body[k]=v);
    try{
      const token = await getCsrf();
      const res = await fetch(`/api/events/${id}/register`, { method:'POST', headers:{'Content-Type':'application/json', 'x-csrf-token': token||''}, body:JSON.stringify(body), credentials:'include' });
      const j = await res.json();
      if(res.ok){ alert('Registration confirmed: ' + j.registration.registrationNumber); window.go && window.go('success'); }
      else alert(j.error||'Registration failed');
    }catch(e){ alert('Network error'); }
  };

  window.submitMembership = async function(){
    const form = document.querySelector('#membershipForm');
    if(!form){ alert('Membership form not found'); return; }
    const body = {};
    new FormData(form).forEach((v,k)=> body[k]=v);
    try{
      const token = await getCsrf();
      const res = await fetch('/api/public/membership', { method:'POST', headers:{'Content-Type':'application/json', 'x-csrf-token': token||''}, body:JSON.stringify(body), credentials:'include' });
      const j = await res.json();
      if(res.ok){ alert('Membership application received'); window.go && window.go('joinus'); }
      else alert(j.error||'Membership submission failed');
    }catch(e){ alert('Network error'); }
  };

  // --- Admin helpers: load admin overview, events, merch, orders, settings ---
  async function apiGet(path){
    if (typeof WRC_STATIC_MODE !== 'undefined' && WRC_STATIC_MODE) {
      try { return await fetchJson(path); } catch(e){ return {}; }
    }
    return fetchJson(path);
  }

  async function apiPost(path, body){
    if (typeof WRC_STATIC_MODE !== 'undefined' && WRC_STATIC_MODE) {
      // Simulate common POSTs locally
      if (path.startsWith('/api/events/') && path.endsWith('/register')) {
        // create fake registration
        const reg = { registrationNumber: 'MOCK-' + Math.floor(Math.random()*90000+10000) };
        return { ok:true, registration: reg };
      }
      if (path === '/api/public/membership') {
        window.__wrcMockStore.memberships.push(Object.assign({ id: 'memb-'+Date.now(), createdAt: new Date().toISOString() }, body));
        return { ok:true };
      }
      // default mock response
      return { ok:true };
    }
    const token = await getCsrf();
    const res = await fetch(path, { method:'POST', headers:{'Content-Type':'application/json','x-csrf-token': token||''}, body:JSON.stringify(body), credentials:'include' });
    return res.json();
  }

  async function apiPatch(path, body){
    if (typeof WRC_STATIC_MODE !== 'undefined' && WRC_STATIC_MODE) {
      // Simulate patches on mock store
      if (path.startsWith('/api/admin/protected/memberships/')){
        const id = path.split('/').pop();
        const m = window.__wrcMockStore.memberships.find(x=>x.id===id);
        if (m) Object.assign(m, body);
        return { ok:true, membership: m };
      }
      return { ok:true };
    }
    const token = await getCsrf();
    const res = await fetch(path, { method:'PATCH', headers:{'Content-Type':'application/json','x-csrf-token': token||''}, body:JSON.stringify(body), credentials:'include' });
    return res.json();
  }

  async function apiDel(path, body){
    if (typeof WRC_STATIC_MODE !== 'undefined' && WRC_STATIC_MODE) {
      // simulate deletion
      return { ok:true };
    }
    const token = await getCsrf();
    const res = await fetch(path, { method:'DELETE', headers:{'Content-Type':'application/json','x-csrf-token': token||''}, body: JSON.stringify(body||{}), credentials:'include' });
    return res.json();
  }

  async function loadAdminOverview(){
    try{
      // refresh admin events table if present
      if(window.adminEvents && typeof window.adminEvents === 'function'){
        const events = await apiGet('/api/events');
        // call the original adminEvents with fresh data by temporarily replacing the mock 'events' array
        window.__adminEventsData = events;
        window.adminEvents();
      }
      // refresh inventory
      if(window.adminInventory && typeof window.adminInventory === 'function'){
        const merch = await apiGet('/api/admin/protected/merchandise');
        window.__adminMerchData = merch;
        window.adminInventory();
      }
      // refresh memberships
      if(window.adminMemberships && typeof window.adminMemberships === 'function'){
        const membershipData = await apiGet('/api/admin/protected/memberships');
        window.__adminMembershipsData = membershipData;
        window.adminMemberships();
      }
      // refresh orders table if present
      if(window.adminOrders && typeof window.adminOrders === 'function'){
        const orders = await apiGet('/api/admin/protected/orders');
        window.__adminOrdersData = orders;
        window.adminOrders();
      }
      // settings
      if(window.adminSettings && typeof window.adminSettings === 'function'){
        const settings = await apiGet('/api/public/settings');
        window.__adminSettingsData = settings;
        window.adminSettings();
      }
      // audit logs
      if(window.adminLogs && typeof window.adminLogs === 'function'){
        const logs = await apiGet('/api/admin/protected/audit-logs');
        window.__adminLogsData = logs;
        window.adminLogs();
      }
    }catch(e){ console.warn('admin load failed', e); }
  }

  // Expose for manual calls
  window.loadAdminOverview = loadAdminOverview;

  // Inject SEO meta tags and JSON-LD for organization and events
  async function injectSeo() {
    try {
      // Basic site metadata
      const title = 'Wah Run Club — Official Running Community of Wah Cantt';
      const desc = 'Wah Run Club: events, community runs, merchandise, and membership for runners of Wah Cantt.';
      document.title = document.title && document.title.includes('Wah Run Club') ? document.title : title;

      function setMeta(name, content) {
        let m = document.querySelector(`meta[name="${name}"]`) || document.createElement('meta');
        m.setAttribute('name', name);
        m.setAttribute('content', content);
        if (!m.parentNode) document.head.appendChild(m);
      }
      function setOg(prop, content) {
        let m = document.querySelector(`meta[property="og:${prop}"]`) || document.createElement('meta');
        m.setAttribute('property', `og:${prop}`);
        m.setAttribute('content', content);
        if (!m.parentNode) document.head.appendChild(m);
      }
      setMeta('description', desc);
      setMeta('twitter:card', 'summary_large_image');
      setMeta('twitter:site', '@wahrunclub');
      setOg('title', title);
      setOg('description', desc);
      setOg('type', 'website');
      setOg('locale', 'en_US');

      // JSON-LD Organization
      const base = window.location.origin;
      const orgLd = {
        "@context": "https://schema.org",
        "@type": "SportsOrganization",
        "name": "Wah Run Club",
        "url": base,
        "logo": `${base}/logo.png`,
        "contactPoint": [{
          "@type": "ContactPoint",
          "contactType": "Customer Service",
          "email": "hello@wahrunclub.pk",
          "telephone": "+92 326 2292447"
        }]
      };
      const s = document.createElement('script');
      s.type = 'application/ld+json';
      s.text = JSON.stringify(orgLd);
      document.head.appendChild(s);

      // Event structured data (if events available)
      try {
        const events = await fetchJson('/api/events');
        if (events && events.length) {
          const eventLd = events.slice(0,5).map(e => ({
            "@context": "https://schema.org",
            "@type": "SportsEvent",
            "name": e.title,
            "startDate": e.datetime,
            "location": { "@type": "Place", "name": e.location || 'Wah Cantt' },
            "url": `${base}/events/${e.id}`
          }));
          const se = document.createElement('script');
          se.type = 'application/ld+json';
          se.text = JSON.stringify(eventLd);
          document.head.appendChild(se);
        }
      } catch (e) { /* non-fatal */ }

      // Visible focus styles to improve accessibility without altering design
      const style = document.createElement('style');
      style.innerHTML = `:focus{outline:3px solid rgba(100,214,106,0.35);outline-offset:2px;}
        a:focus,button:focus,input:focus,select:focus,textarea:focus{box-shadow:0 0 0 3px rgba(100,214,106,0.12);} `;
      document.head.appendChild(style);
    } catch (e) { console.warn('SEO inject failed', e); }
  }
  injectSeo();

  // Helper to ensure images have alt and lazy loading; sets srcset if pattern found
  function enhanceImage(img, altText) {
    try {
      if (!img) return;
      if (!img.getAttribute('loading')) img.setAttribute('loading', 'lazy');
      if (!img.alt) img.alt = altText || 'Wah Run Club image';
      // Attempt to craft srcset from naming convention base-w1200.webp
      const src = img.getAttribute('src') || '';
      if (src.includes('-w1200')) {
        const src320 = src.replace('-w1200', '-w320');
        const src640 = src.replace('-w1200', '-w640');
        img.setAttribute('srcset', `${src320} 320w, ${src640} 640w, ${src} 1200w`);
        img.setAttribute('sizes', '(max-width: 600px) 100vw, 600px');
      }
    } catch (e) { /* no-op */ }
  }

  // Wrap existing mount functions to enhance images after render
  const origMount = window.mountEventsFromApi;
  if (origMount && typeof origMount === 'function') {
    window.mountEventsFromApi = function(){
      const ret = origMount();
      setTimeout(() => { document.querySelectorAll('img').forEach(img => enhanceImage(img)); }, 200);
      return ret;
    }
  } else {
    setTimeout(()=>{ document.querySelectorAll('img').forEach(img=>enhanceImage(img)); }, 400);
  }

  // Ensure that when the admin overview loads, images in admin tables are lazy-loaded and have alt text
  const origLoadAdminOverview = window.loadAdminOverview;
  if (origLoadAdminOverview) {
    window.loadAdminOverview = async function(){
      const ret = await origLoadAdminOverview();
      setTimeout(()=>{ document.querySelectorAll('#adminMain img, .adminMain img').forEach(img=>enhanceImage(img)); }, 250);
      return ret;
    }
  }

  console.log('Wah Run Club frontend integration loaded');
})();
