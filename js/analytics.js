/* MachXel: Google Analytics 4 (included by tools/build.py only when site.json has a ga_id).
   Key events for leads: WhatsApp, booking, email clicks and contact form sends. */
(() => {
  'use strict';
  const id = document.currentScript.dataset.ga;
  window.dataLayer = window.dataLayer || [];
  function gtag() {
    window.dataLayer.push(arguments);
  }
  window.gtag = gtag;
  gtag('js', new Date());
  gtag('config', id);

  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (!a) return;
    const href = a.getAttribute('href');
    if (href.includes('wa.me/')) gtag('event', 'whatsapp_click');
    else if (href.startsWith('mailto:')) gtag('event', 'email_click');
    else if (/book a/i.test(a.textContent)) gtag('event', 'book_call_click');
  });
  addEventListener('mx:contact-sent', () => gtag('event', 'contact_form_submit'));
})();
