// Shared page behaviour: the mobile menu, and opening an FAQ answer that a
// link points to (e.g. the footer's "Details").

// ---------- Mobile menu ----------
const menuBtn = document.querySelector('[data-menu-toggle]');
const menu = document.getElementById('mobile-menu');
if (menuBtn && menu) {
  menuBtn.addEventListener('click', () => {
    const open = menuBtn.getAttribute('aria-expanded') === 'true';
    menuBtn.setAttribute('aria-expanded', String(!open));
    menu.hidden = open;
  });
  menu.addEventListener('click', (e) => {
    if (e.target.closest('a')) {
      menu.hidden = true;
      menuBtn.setAttribute('aria-expanded', 'false');
    }
  });
}

// ---------- Linked FAQ answers ----------
function openLinkedAnswer() {
  const target = location.hash && document.getElementById(location.hash.slice(1));
  const details = target?.closest?.('details');
  if (details) details.open = true;
}
window.addEventListener('hashchange', openLinkedAnswer);
openLinkedAnswer();
