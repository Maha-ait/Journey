(() => {
  const privateFields = 'script, style, noscript, [hidden], [inert], [aria-hidden="true"], input, textarea, select, [contenteditable]';
  const aliases = { 'c++': 'cpp', cxx: 'cpp', cplusplus: 'cpp', py: 'python', python3: 'python',
    rs: 'rust', kt: 'kotlin', kts: 'kotlin', js: 'javascript', mjs: 'javascript',
    ts: 'typescript', tsx: 'typescript', mts: 'typescript', cts: 'typescript',
    html5: 'html', htm: 'html' };
  const languagePattern = /(?:^|[\s:=_-])((?:c\+\+|cpp|cxx|cplusplus)(?:11|14|17|20|23|26)?|javascript|mjs|js|typescript|tsx?|mts|cts|python3?|py|java|rust|rs|flutter|dart|swift|kotlin|kts?|html5?|htm|css|c)(?=$|[\s;:_-])/i;
  function codeTag(parent) {
    const block = parent?.closest('pre, code');
    if (!block) return;
    for (const node of [block, block.parentElement, block.parentElement?.parentElement]) {
      if (!node) continue;
      const tag = [node.dataset.language, node.dataset.lang, node.lang, ...Array.from(node.classList).filter(name => name !== 'c')]
        .map(value => languagePattern.exec(value || '')?.[1].toLowerCase().replace(/^(c\+\+|cpp|cxx|cplusplus)\d+$/, '$1')).find(Boolean);
      if (tag) return aliases[tag] || tag;
    }
  }
  if (captureMode === 'page' || captureMode === 'visible') {
    const root = document.querySelector('main, [role="main"]') || document.body;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const pageMode = captureMode === 'page';
    const chunks = [];
    let size = 0;
    let codeLanguage;
    function allowedAt(rect, parent) {
      if (!rect.width || !rect.height || rect.bottom > innerHeight || rect.top >= innerHeight) return false;
      if (!pageMode && (rect.top < 0 || rect.left < 0 || rect.bottom > innerHeight || rect.right > innerWidth)) return false;
      if (rect.left >= innerWidth || rect.right <= 0) return false;
      for (let el = parent; el && el !== document.body; el = el.parentElement) {
        const style = getComputedStyle(el);
        if (/(auto|scroll|hidden|clip)/.test(`${style.overflowY} ${style.overflow}`)) {
          const box = el.getBoundingClientRect();
          if (rect.top >= box.bottom || rect.bottom > box.bottom ||
              (!pageMode && (rect.top < box.top || rect.left < box.left || rect.right > box.right))) return false;
        }
      }
      return true;
    }
    function collect(node, start, end, parent) {
      if (start >= end) return;
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, end);
      const rect = range.getBoundingClientRect();
      if (rect.top >= innerHeight || rect.left >= innerWidth || rect.right <= 0) return;
      if (!allowedAt(rect, parent) && end - start > 1) {
        const middle = Math.floor((start + end) / 2);
        collect(node, start, middle, parent);
        collect(node, middle, end, parent);
        return;
      }
      if (!allowedAt(rect, parent)) return;
      const chunk = node.data.slice(start, end);
      chunks.push(chunk);
      size += chunk.length;
    }
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!node.data.trim() || parent.closest(privateFields + ', nav, aside, [role="navigation"]') ||
          !parent.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const before = size;
      collect(node, 0, node.length, parent);
      if (size > before) {
        codeLanguage = codeTag(parent) || codeLanguage;
        chunks.push(node.nextSibling?.nodeName === 'BR' || !node.nextSibling && parent.matches('p,div,li,pre,h1,h2,h3') ? '\n' : ' ');
      }
    }
    let text = chunks.join('').replace(/[^\S\n]+/g, ' ').replace(/ *\n\s*/g, '\n').trim();
    if (text.length > 22000) text = text.slice(-22000);
    return pageMode
      ? { url: location.href, title: (document.title || location.hostname).slice(0, 200), text, codeLanguage }
      : { url: location.href, visible: text, codeLanguage };
  }
  const snippets = [];
  const title = document.title;
  const titleLanguage = /\bC\+\+(?=$|[^+])/i.test(title) ? 'cpp' :
    Object.keys(languages).filter(id => id !== 'c' && id !== 'cpp')
      .find(id => new RegExp(`\\b${id}\\b`, 'i').test(title));
  const patterns = [
    ['flutter', /package:flutter\/|\brunApp\s*\(/],
    ['cpp', /#\s*include\s*<(?:iostream|vector|string|bits\/stdc\+\+\.h)>|\bstd\s*::|\btemplate\s*</],
    ['java', /\bpublic\s+static\s+void\s+main\s*\(|\bSystem\.out\.print/],
    ['kotlin', /\bfun\s+main\s*\(|\bfun\s+\w+\s*\([^)]*:\s*\w+/],
    ['rust', /\bfn\s+main\s*\(|\b(?:print|println|vec)!\s*[([]/],
    ['python', /(?:^|\n)\s*def\s+\w+\s*\([^)]*\)\s*(?:->[^:]+)?:|\bif __name__\s*==/],
    ['swift', /\bimport (?:SwiftUI|Foundation)\b|\bfunc\s+\w+\s*\(/],
    ['typescript', /\b(?:interface\s+\w+|type\s+\w+\s*=|\w+\s*:\s*(?:string|number|boolean|unknown|any|void|never)\b|\bas\s+(?:const|string|number|boolean)\b|\bimplements\s+\w+)/],
    ['html', /<!doctype html|<\/?(?:html|body|main|div|section|p|h[1-6]|button|form|style)(?:\s|>)/i],
    ['css', /(?:^|\n)\s*[^{}<>]+\{\s*[\w-]+\s*:\s*[^{}]+[;}]/],
    ['javascript', /\bconsole\.log\s*\(|\bdocument\.(?:querySelector|getElementById)\b|\b(?:const|let)\s+\w+\s*=|\bfunction\s+\w+\s*\(/],
    ['c', /#\s*include\s*<(?:stdio|stdlib|string|stdint)\.h>/],
  ];
  for (const block of document.querySelectorAll('pre, code[class], code[data-language], code[data-lang], code[lang]')) {
    if (block.matches('code') && block.closest('pre')) continue;
    if (block.closest('[hidden], [inert], [aria-hidden="true"], [contenteditable]') ||
        !block.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const nodes = [block.parentElement, block, block.querySelector('code')];
    const code = block.innerText.trimEnd();
    if (!code.trim() || code.length > 22000 || snippets.some(item => item.code === code)) continue;
    const tag = [nodes[2], nodes[1], nodes[0]].flatMap(node => node ?
      [node.getAttribute('data-language'), node.getAttribute('data-lang'), node.getAttribute('lang'), ...Array.from(node.classList)
        .filter(name => name !== 'c')] : [])
      .map(value => languagePattern.exec(value || '')?.[1].toLowerCase().replace(/^(c\+\+|cpp|cxx|cplusplus)\d+$/, '$1')).find(Boolean);
    const inferred = patterns.find(([, syntax]) => syntax.test(code))?.[0];
    let language = aliases[tag] || tag || inferred;
    if (language === 'dart') language = titleLanguage === 'flutter' || inferred === 'flutter' ? 'flutter' : undefined;
    if (!tag && (language === 'c' || !language) && titleLanguage === 'cpp' && /\bmain\s*\(|#\s*include/.test(code)) language = 'cpp';
    if (!tag && !language && titleLanguage && /[{};]|\w\s*\([^)]*\)|<\w+[\s>]/.test(code)) language = titleLanguage;
    if (!language) continue;
    snippets.push({ language, code });
    if (snippets.length === 8) break;
  }

  const selection = window.getSelection();
  let selected = '';
  let codeLanguage;
  if (selection?.rangeCount && !selection.isCollapsed) {
    const range = selection.getRangeAt(0);
    const root = range.commonAncestorContainer;
    if (!(root.nodeType === 1 ? root : root.parentElement)?.closest(privateFields)) {
      const fragment = range.cloneContents();
      fragment.querySelectorAll(privateFields).forEach(node => node.remove());
      selected = fragment.textContent.trim().slice(0, 22000);
      codeLanguage = codeTag(root.nodeType === 1 ? root : root.parentElement);
    }
  }
  if (captureMode === 'selection') return { url: location.href, selected, codeLanguage };
  const clone = document.cloneNode(true);
  clone.querySelectorAll(privateFields).forEach(element => element.remove());
  const fallback = clone.querySelector('main, article, [role="main"]') || clone.body;
  let article;
  try { article = new Readability(clone, { charThreshold: 180 }).parse(); }
  catch { /* Fall back to the visible document text. */ }
  let text = article?.textContent?.trim() || '';
  if (text.length < 180) {
    text = fallback?.textContent?.trim() || text;
  }
  return {
    url: location.href,
    title: (article?.title || document.title || location.hostname).slice(0, 200),
    text: text.replace(/[^\S\r\n]+/g, ' ').replace(/\n\s*\n/g, '\n\n').trim().slice(0, 22000),
    language: snippets.find(item => item.language === titleLanguage)?.language || snippets[0]?.language,
    snippets, selected,
  };
})();
