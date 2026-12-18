// Product copy lives in one place: the <article data-id> blocks in /index.html (the
// "about" sheet, which is also the text version of the page). This module reads them, so
// the room panels can never drift from what the page says.
// `who` / `doing` describe the person in the house; `icon` names ../assets/icon-<id>.png.
export const PRODUCTS = {};
export const ORDER = [];
for (const el of document.querySelectorAll('#about article[data-id]')) {
  const id = el.dataset.id, a = el.querySelector('a.site');
  const txt = (s) => el.querySelector(s)?.textContent.trim() ?? '';
  PRODUCTS[id] = {
    name: txt('h3'), tag: txt('.tag'), icon: id, who: el.dataset.who, doing: el.dataset.doing,
    desc: [...el.querySelectorAll('p.d')].map((p) => p.textContent.trim()),
    specs: [...el.querySelectorAll('.specs li')].map((li) => li.textContent.trim()),
    url: a ? a.href : null, urlText: a ? a.textContent.trim() : '',
  };
  ORDER.push(id);
}
