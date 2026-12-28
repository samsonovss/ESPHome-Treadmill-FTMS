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

  const headerFlags={"🇺🇸": "<path fill=\"#254677\" d=\"M0 0h30v20H0z\"/><path stroke=\"#fff\" stroke-width=\"4\" d=\"M0 0l30 20M30 0L0 20\"/><path stroke=\"#d52d40\" stroke-width=\"1.5\" d=\"M0 0l30 20M30 0L0 20\"/><path stroke=\"#fff\" stroke-width=\"7\" d=\"M15 0v20M0 10h30\"/><path stroke=\"#d52d40\" stroke-width=\"4\" d=\"M15 0v20M0 10h30\"/>", "🇷🇺": "<path fill=\"#fff\" d=\"M0 0h30v7H0z\"/><path fill=\"#2556b7\" d=\"M0 7h30v6H0z\"/><path fill=\"#db343e\" d=\"M0 13h30v7H0z\"/>", "🇪🇸": "<path fill=\"#aa151b\" d=\"M0 0h30v20H0z\"/><path fill=\"#f1bf00\" d=\"M0 5h30v10H0z\"/><path fill=\"#aa151b\" d=\"M7 8h3v5H7z\"/><path fill=\"#f8e6ab\" d=\"M7.5 8.5h2v2h-2z\"/>", "🇯🇵": "<rect width=\"30\" height=\"20\" fill=\"white\"/><circle cx=\"15\" cy=\"10\" r=\"6\" fill=\"#bc002d\"/>", "🇧🇷": "<rect width=\"30\" height=\"20\" fill=\"#009c3b\"/><path fill=\"#ffdf00\" d=\"M15 2 27 10 15 18 3 10z\"/><circle cx=\"15\" cy=\"10\" r=\"4.7\" fill=\"#002776\"/><path fill=\"none\" stroke=\"white\" stroke-width=\"1\" d=\"M10.6 9Q15 8.2 19.4 11\"/>", "🇻🇳": "<rect width=\"30\" height=\"20\" fill=\"#da251d\"/><path fill=\"#ffff00\" d=\"M15 4l1.5 4.2h4.5l-3.6 2.7 1.4 4.3-3.8-2.7-3.8 2.7 1.4-4.3L9 8.2h4.5z\"/>", "🇨🇳": "<rect width=\"30\" height=\"20\" fill=\"#de2910\"/><path fill=\"#ffde00\" d=\"M5 2l1 2.8h3L6.6 6.5l.9 2.8L5 7.6 2.5 9.3l.9-2.8L1 4.8h3z\"/><g fill=\"#ffde00\"><circle cx=\"10\" cy=\"2\" r=\".8\"/><circle cx=\"12\" cy=\"4\" r=\".8\"/><circle cx=\"12\" cy=\"7\" r=\".8\"/><circle cx=\"10\" cy=\"9\" r=\".8\"/></g>"};
  function showFlag(node,flag){const art=headerFlags[flag];if(art){node.innerHTML='<svg viewBox="0 0 30 20" aria-hidden="true" focusable="false">'+art+'</svg>';}else node.textContent=flag||'🌐';}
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
    const r=button.getBoundingClientRect(), edge=8, gap=6, width=Math.max(1,Math.min((innerWidth<=743||matchMedia('(orientation:landscape) and (max-height:500px) and (any-pointer:coarse)').matches)?208:256,innerWidth-edge*2));
    const rightToLeft=document.documentElement.dir==='rtl';
    const desired=rightToLeft?r.left:r.right-width;
    menu.style.width=width+'px';
    menu.style.left=Math.max(edge,Math.min(desired,innerWidth-width-edge))+'px';
    const below=Math.max(0,innerHeight-r.bottom-gap-edge),above=Math.max(0,r.top-gap-edge),up=below<120&&above>below;
    menu.style.maxHeight=(up?above:below)+'px';menu.style.top=(up?Math.max(edge,r.top-gap-Math.min(above,menu.scrollHeight)):Math.max(edge,r.bottom+gap))+'px';
  }
  function open(which) {
    menu.hidden=false;button.setAttribute('aria-expanded','true');place();
    const item=which==='first'?menu.firstElementChild:which==='last'?menu.lastElementChild:items.get(lang);
    if(item){try{item.focus({preventScroll:true});}catch{item.focus();}}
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
  document.addEventListener('pointerdown',e=>{const path=typeof e.composedPath==='function'?e.composedPath():[];if(!path.includes(button)&&!path.includes(menu)&&!button.contains(e.target)&&!menu.contains(e.target))close(false);});
  window.addEventListener('resize',place);
  return {render(code){
    if(lang===code)return;lang=code;
    const {label,preview}=catalogs[code], name=UIStrings.text(code,'shell.language_menu');
    showFlag(button,catalogs[code].flag);button.lang=code;button.dir='ltr';button.title=label;
    button.setAttribute('aria-label',name+': '+label);
    menu.setAttribute('aria-label',name);
    note.hidden=!preview;note.textContent=preview?UIStrings.text(code,'shell.partial_locale'):'';
    if(preview)button.setAttribute('aria-describedby',note.id);else button.removeAttribute('aria-describedby');
    for(const [key,item] of items)item.setAttribute('aria-checked',String(key===code));
    place();
  }};
}
