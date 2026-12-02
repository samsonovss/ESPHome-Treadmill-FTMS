'use strict';
// Render outside the header slot: a wide menu must not extend or clip the compact top bar.
function mountLanguageMenu(button, catalogs, onSelect) {
  const menu = document.createElement('div');
  menu.id = 'language-menu';
  menu.className = 'language-menu';
  menu.setAttribute('role', 'menu');
  menu.dir = 'ltr'; // Keep icon → label → check aligned across writing systems.
  menu.hidden = true;
  document.body.append(menu);
  const note = document.createElement('span');
  note.id = 'language-preview-note';
  note.className = 'language-preview-note';
  note.setAttribute('role', 'status');
  note.hidden = true;
  const header = button.closest('.header-tools');
  header.append(note);
  button.setAttribute('aria-haspopup', 'menu');
  button.setAttribute('aria-controls', menu.id);
  button.setAttribute('aria-expanded', 'false');
  let lang = '';
  const codes = Object.keys(catalogs).sort((a, b) => catalogs[a].order - catalogs[b].order);
  const items = new Map();
  for (const code of codes) {
    const {flag, label, dir, preview} = catalogs[code];
    const option = document.createElement('button');
    option.type = 'button';
    option.dataset.language = code;
    option.lang = code;
    option.setAttribute('role', 'menuitemradio');
    option.tabIndex = -1;
    const flagEl = document.createElement('span');flagEl.textContent = flag;
    flagEl.setAttribute('aria-hidden', 'true');
    const name = document.createElement('bdi');name.dir=dir;name.textContent=label;
    const check = document.createElement('span');check.className = 'language-check';check.textContent = '✓';
    check.setAttribute('aria-hidden', 'true');
    option.append(flagEl,name,check);
    if (preview) option.setAttribute('aria-description', UIStrings.text(code,'shell.partial_locale'));
    option.onclick = () => {close(true);if(code !== lang) onSelect(code);};
    items.set(code,option);
    menu.append(option);
  }
  function place() {
    if (menu.hidden) return;
    const r=button.getBoundingClientRect(), edge=8, gap=6, width=Math.max(1,Math.min(256,innerWidth-edge*2));
    const rightToLeft=document.documentElement.dir==='rtl';
    const desired=rightToLeft?r.left:r.right-width;
    menu.style.width=width+'px';
    menu.style.left=Math.max(edge,Math.min(desired,innerWidth-width-edge))+'px';
    menu.style.top=Math.max(edge,r.bottom+gap)+'px';
    menu.style.maxHeight=Math.max(0,innerHeight-r.bottom-gap-edge)+'px';
  }
  function open(which) {
    menu.hidden=false;button.setAttribute('aria-expanded','true');place();
    const item=which==='first'?menu.firstElementChild:which==='last'?menu.lastElementChild:items.get(lang);
    item?.focus();item?.scrollIntoView?.({block:'nearest'});
  }
  function close(restore) {
    if(menu.hidden)return;
    menu.hidden=true;button.setAttribute('aria-expanded','false');
    if(restore)button.focus();
  }
  button.onclick=()=>menu.hidden?open():close(false);
  button.addEventListener('keydown', e=>{
    if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();open(e.key==='End'||e.key==='ArrowUp'?'last':e.key==='Home'?'first':null);}
    if(e.key==='Escape')close(true);
  });
  menu.addEventListener('keydown',e=>{
    if(e.key==='Escape'){e.preventDefault();close(true);return;}
    if(e.key==='Tab'){close(true);return;}
    if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
    e.preventDefault();
    const buttons=[...items.values()],i=buttons.indexOf(document.activeElement);
    const next=e.key==='Home'?0:e.key==='End'?buttons.length-1:(i+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length;
    buttons[next]?.focus();buttons[next]?.scrollIntoView?.({block:'nearest'});
  });
  document.addEventListener('pointerdown',e=>{const path=e.composedPath();if(!path.includes(button)&&!path.includes(menu))close(false);});
  window.addEventListener('resize',place);
  return {render(code){
    if(lang===code)return;lang=code;
    const {label,preview}=catalogs[code], name=UIStrings.text(code,'shell.language_menu');
    button.textContent=(code==='zh-CN'?'ZH':code.toUpperCase())+' ▾';button.lang=code;button.dir='ltr';button.title=label;
    button.setAttribute('aria-label',name+': '+label);
    menu.setAttribute('aria-label',name);
    note.hidden=!preview;note.textContent=preview?UIStrings.text(code,'shell.partial_locale'):'';
    if(preview)button.setAttribute('aria-describedby',note.id);else button.removeAttribute('aria-describedby');
    for(const [key,item] of items)item.setAttribute('aria-checked',String(key===code));
    place();
  }};
}
