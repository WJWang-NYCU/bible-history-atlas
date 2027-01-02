/* Bible History Atlas — language-aware, browser-native text-to-speech. */
(() => {
  'use strict';
  const page = document.getElementById('page');
  if (!page || page.dataset.atlasTts) return;
  page.dataset.atlasTts = '1';
  const synth = window.speechSynthesis;
  const supported = !!(synth && window.SpeechSynthesisUtterance);
  const han = /\p{Script=Han}/u;
  const latin = /\p{Script=Latin}/u;
  const skip = '.atlas-tts,.atlas-study-tools,nav,footer,button,select,input,script,style,svg,figure,table,.source-note,.reading-credit,.chapter-turn,.go,[hidden],[aria-hidden="true"]';
  const blocks = 'p,blockquote,h1,h2,h3,h4,li,dd,dt';
  const prefs = { zh: '', en: '', rate: '1', mode: 'both' };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem('atlas-tts-v1') || '{}')); } catch (_) {}
  const save = () => { try { localStorage.setItem('atlas-tts-v1', JSON.stringify(prefs)); } catch (_) {} };
  // Apply the new English voice policy once, without changing Chinese voice or reading settings.
  if (prefs.enPolicy !== 'natural-v1') { prefs.en = ''; prefs.enPolicy = 'natural-v1'; save(); }
  const locale = value => String(value || '').toLowerCase().replace(/_/g, '-');
  function language(tag) {
    const l = locale(tag);
    if (/^(zh|cmn)(-|$)/.test(l)) return 'zh';
    if (/^en(-|$)/.test(l)) return 'en';
    return l ? 'other' : '';
  }
  function voiceLanguage(v) {
    const l = locale(v.lang);
    if (/^yue(-|$)|^zh-hk(?:-|$)/.test(l) || /cantonese|粵語|粤语/i.test(v.name)) return 'other';
    return language(l);
  }
  // Apple/macOS and some other engines expose sound-effect/novelty voices as en-US.
  // These are not suitable for scripture reading, even though the language tag is correct.
  function isNovelty(v) {
    const id = `${v.name || ''} ${v.voiceURI || ''}`.replace(/%20/g,' ');
    return /\b(?:novelty|albert|bad[\s._-]*news|good[\s._-]*news|bahh|bells|boing|bubbles|cellos|deranged|hysterical|pipe[\s._-]*organ|superstar|trinoids|whisper|zarvox|wobble|jester|juni?or|princess|organ|robot|monster|ghost|demon|devil)\b/i.test(id);
  }
  function voiceRank(v, kind) {
    const l = locale(v.lang), n = v.name || '';
    if (kind === 'zh') {
      return (/natural|neural|premium|enhanced|google|online/i.test(n) ? 20 : 0) +
        (/^(zh|cmn)-(tw|hant)(-|$)/.test(l) ? 40 : 0) + (v.default ? 1 : 0);
    }
    // Prefer natural, clear voices (including enhanced on-device voices).
    // Use known speech voices as defaults before legacy or unspecified voices.
    const quality = /natural|neural|premium|enhanced/i.test(n) ? 45 : /google|online/i.test(n) ? 28 : 0;
    const human = /\b(?:ava|samantha|allison|susan|zoe|nicky|aria|jenny|zira|emma|sonia|karen|moira|serena|alex|daniel|tom|nathan|evan|oliver|siri)\b/i.test(n) ? 45 : /google\s+(?:us|uk|english)|microsoft\s+.*(?:english|united states|united kingdom)/i.test(n) ? 32 : 0;
    const regional = l === 'en-us' ? 24 : l === 'en-gb' ? 20 : /^en-(?:au|ca|nz|ie)(-|$)/.test(l) ? 12 : 0;
    const classic = /eloquence|\b(?:fred|ralph|bruce|kathy|grandpa|grandma|rocko|reed|sandy|shelley|flo)\b/i.test(n) ? -30 : 0;
    // Slight preference for a gentle American-English narrator when equally qualified.
    const preferred = /\bava\b/i.test(n) ? 12 : /\bsamantha\b/i.test(n) ? 11 : /\b(?:allison|susan|zoe|aria|jenny)\b/i.test(n) ? 9 : 0;
    return quality + human + regional + classic + preferred + (v.default ? 3 : 0);
  }
  const matchingVoices = kind => (supported ? synth.getVoices() : [])
    .filter(v => voiceLanguage(v) === kind && (kind !== 'en' || !isNovelty(v)))
    .sort((a,b) => voiceRank(b,kind) - voiceRank(a,kind) || a.name.localeCompare(b.name));
  const voiceKey = v => v.voiceURI || `${v.name}|${v.lang}`;
  function chooseVoice(kind) {
    const list = matchingVoices(kind);
    return list.find(v => voiceKey(v) === prefs[kind]) || list[0];
  }
  function addRun(runs, text, kind) {
    if (!text) return;
    const last = runs[runs.length - 1];
    if (last && last.kind === kind) last.text += text;
    else runs.push({text,kind});
  }
  // Respect explicit language tags; use script detection for older unmarked paragraphs.
  // A Chinese sentence with a Latin personal name stays Chinese unless markup or a clear bilingual delimiter says otherwise.
  function classify(text, declared, inherited) {
    if (!han.test(text) && !latin.test(text)) return inherited || declared || 'zh';
    if (declared === 'other') return 'other';
    if (declared === 'en' && !han.test(text)) return 'en';
    if (han.test(text)) return 'zh';
    if (latin.test(text)) return declared === 'zh' && inherited === 'zh' && text.trim().split(/\s+/).length < 3 ? 'zh' : 'en';
    return inherited || declared || 'zh';
  }
  function readRuns(root, inheritedTag = '', scripture = false) {
    const runs = [];
    const base = language(inheritedTag);
    function walk(node, declared, surrounding) {
      if (node.nodeType === Node.TEXT_NODE) {
        const raw = node.nodeValue || '';
        for (const part of raw.split(/([｜|])/u)) {
          if (part === '|' || part === '｜') { addRun(runs, ' ', surrounding || declared || 'zh'); continue; }
          addRun(runs, part, classify(part,declared,surrounding));
        }
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE && node.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;
      if (node.nodeType === Node.ELEMENT_NODE && (node.matches(skip) || (node.tagName === 'A' && node.textContent.includes('↗')))) return;
      if (scripture && node.nodeType === Node.ELEMENT_NODE &&
          node.matches('cite,sup,.stanza > b,.verse > b,.line8 > b,.jverse > small,blockquote > small')) return;
      const own = node.nodeType === Node.ELEMENT_NODE && node.hasAttribute('lang') ? language(node.getAttribute('lang')) : declared;
      const whole = node.textContent || '';
      const near = own || (han.test(whole) ? 'zh' : latin.test(whole) ? 'en' : surrounding);
      if (node.nodeType === Node.ELEMENT_NODE && node.tagName === 'BR') { addRun(runs, ' ', near || 'zh'); return; }
      for (const child of node.childNodes) walk(child, own, near);
      if (node.nodeType === Node.ELEMENT_NODE && node.matches(blocks)) addRun(runs, ' ', near || 'zh');
    }
    walk(root, base, base);
    return runs.map(r => ({kind:r.kind,text:r.text.replace(/\s+/g,' ').trim()}))
      .filter(r => (r.kind === 'zh' || r.kind === 'en') && (han.test(r.text) || latin.test(r.text)));
  }
  function inClosedDetails(el) {
    for (let p = el; p && p !== page; p = p.parentElement) if (p.tagName === 'DETAILS' && !p.open) return true;
    return false;
  }
  const isReadable = el => !el.closest(skip) && !inClosedDetails(el);
  // A passage consists of adjacent bilingual verse units, not the entire section.
  // Support the original chapter layouts as well as the current stanza layout.
  const verseUnit = '.stanza,.verse,.line8,.jverse,.verse5,.creation-intro,.day-text,.bilingual2,.promise-text,blockquote';
  const explicitVerseUnit = '.stanza,.verse,.line8,.jverse,.verse5,.creation-intro,.day-text,.bilingual2,.promise-text';
  const studySection = 'section[id$="english"],section[id="english2"],section[id="english3"],section[id$="-english2"],section[id$="-english3"]';
  function scriptureRuns(root) {
    return readRuns(root,'',true);
  }
  function isBilingualVerse(el) {
    if (el.closest(skip) || el.closest(studySection)) return false;
    if (!el.matches(explicitVerseUnit)) {
      // Older chapters use unclassified blockquotes with verse numbers or a
      // scripture citation. Avoid mistaking translated theologian quotations for scripture.
      const citation = [...el.querySelectorAll('cite,small')].map(n=>n.textContent).join(' ');
      const previous = el.previousElementSibling;
      const precedingCitation = previous?.matches('small,h2,h3,h4') ? previous.textContent : '';
      if (!(el.closest('[id="verses"],.part-verses') || el.querySelector('sup') ||
          /\d\s*[:：]\s*\d/.test(citation+' '+precedingCitation))) return false;
    }
    const runs=scriptureRuns(el);
    const zh=runs.some(r=>r.kind==='zh'&&han.test(r.text)),en=runs.some(r=>r.kind==='en'&&latin.test(r.text));
    // Single-language excerpts are also playable, but avoid treating quoted commentators as verses.
    return zh&&en || (zh||en) && (el.matches(explicitVerseUnit)||el.closest('[id="verses"],.part-verses')||[...el.querySelectorAll('cite')].some(c=>/(?:創世記|出埃及記|詩篇|箴言|以賽亞書|約伯記|路加福音|馬太福音|馬可福音|約翰福音|希伯來書|羅馬書|使徒行傳|加拉太書|哥林多|啟示錄|Genesis|Exodus|Psalm|Proverbs|Isaiah|Job|Luke|Matthew|Mark|John|Hebrews|Romans)\s*\d/i.test(c.textContent)));
  }
  function scriptureGroups(article) {
    const entries=[...article.querySelectorAll(verseUnit)].filter(isBilingualVerse);
    const units=entries.filter(el=>!entries.some(parent=>parent!==el && parent.contains(el)));
    const groups=[];
    for (const el of units) {
      const last=groups[groups.length-1];
      // Adjacent verse rows share a toolbar. A separate heading, paragraph,
      // illustration or wrapper starts its own independently playable passage.
      if (last && last[last.length-1].nextElementSibling===el &&
          el.matches('.stanza,.verse,.line8') && last[last.length-1].matches('.stanza,.verse,.line8')) last.push(el);
      else groups.push([el]);
    }
    return groups;
  }
  // Split legacy multi-verse quotations by their actual verse labels.
  function verseSegments(units) {
    const out=[];
    for(const unit of units) {
      const children=[...unit.children];
      const numbered=children.some(el=>el.matches('p')&&el.querySelector('sup'));
      const named=unit.matches('.jverse')&&children.some(el=>el.matches('small'));
      if(numbered||named) {
        let current=null;
        for(const el of children) {
          const marker=(numbered&&el.matches('p')&&el.querySelector('sup')) || (named&&el.matches('small')&&el);
          if(marker) {
            current={label:marker.textContent.trim(),nodes:[],anchor:null};out.push(current);
          }
          if(current&&!el.matches('small,cite')) {
            current.nodes.push(el);if(!current.anchor)current.anchor=el;
          }
        }
      } else {
        const number=unit.querySelector(':scope > b,:scope > sup,:scope > cite');
        out.push({label:number?.textContent.trim()||'',nodes:[unit],anchor:unit.querySelector(':scope > p,:scope > blockquote')||unit});
      }
    }
    return out.filter(s=>s.nodes.length&&s.anchor).map((s,i)=>({...s,label:s.label||('第 '+(i+1)+' 段')}));
  }
  function queueSegments(segments, mode, getRuns) {
    return segments.flatMap((seg,segment)=>getRuns(seg).filter(r=>mode==='both'||r.kind===mode)
      .flatMap(r=>splitLong(r.text).map(text=>({kind:r.kind,text,segment}))));
  }
  function playFromSegment(study, queue) {
    const n=Number(study.start?.value)||0;
    const index=queue.findIndex(x=>x.segment>=n);
    if(index<0){stop('此段沒有所選語言的文字。');return;}
    playAt(index,true);
  }
  function jumpSegment(study, direction) {
    if(active?.study!==study)return;
    const a=active, current=a.queue[a.index].segment;
    if(current==null){playAt(a.index+direction);return;}
    const segments=[...new Set(a.queue.map(x=>x.segment))];
    const target=segments[segments.indexOf(current)+direction];
    if(target!=null)playAt(a.queue.findIndex(x=>x.segment===target));
  }
  // Small inline start buttons keep the original verse and paragraph layout intact.
  function mountStartPoints(study,segments,play) {
    study.segments=segments;
    study.start.replaceChildren(...segments.map((s,i)=>new Option(s.label,String(i))));
    for(const [i,s] of segments.entries()){
      const button=document.createElement('button');
      button.type='button';button.className='atlas-start-here';button.textContent='▶';
      button.title='從此處開始朗讀';button.setAttribute('aria-label','從 '+s.label+' 開始朗讀');
      button.disabled=!supported;
      s.anchor.prepend(button);
      button.addEventListener('click',()=>{study.start.value=String(i);play();});
    }
    study.start.addEventListener('change',()=>{if(active?.study===study)play();scheduleDock();});
    study.previous.addEventListener('click',()=>jumpSegment(study,-1));
    study.next.addEventListener('click',()=>jumpSegment(study,1));
    if(!supported)study.start.disabled=true;
  }
  function verseRoots(article) {
    return scriptureGroups(article).flat().filter(isReadable);
  }
  function extract(root, includeHeadings) {
    const selectors = includeHeadings ? blocks : 'p,blockquote';
    const candidates = [...root.querySelectorAll(selectors)].filter(el => !el.parentElement.closest(skip) && !el.querySelector(selectors) && isReadable(el));
    if (!candidates.length && root.matches(selectors) && isReadable(root)) candidates.push(root);
    // A stanza has verse-number labels as siblings; only read the actual text.
    return candidates.flatMap(el => readRuns(el, el.closest('[lang]')?.getAttribute('lang') === document.documentElement.lang ? '' : el.closest('[lang]')?.getAttribute('lang')));
  }
  function splitLong(text) {
    // Chrome and some mobile engines may stall on very long utterances.
    const sentences = text.match(/[^。！？.!?]+[。！？.!?]*|[。！？.!?]+/gu) || [text];
    const out = []; let part = '';
    for (const s of sentences) {
      if (part && part.length + s.length > 230) { out.push(part.trim()); part = ''; }
      if (s.length > 230) {
        let rest = s;
        while (rest.length > 230) {
          let cut = Math.max(rest.lastIndexOf(' ',230),rest.lastIndexOf('，',230),rest.lastIndexOf('、',230),rest.lastIndexOf(',',230));
          if (cut < 90) cut = 230; else cut += 1;
          out.push(rest.slice(0,cut).trim()); rest = rest.slice(cut);
        }
        part = rest;
      } else part += s;
    }
    if (part.trim()) out.push(part.trim());
    return out.filter(Boolean);
  }
  const allControls = new Set();
  let active = null, token = 0, currentUtterance = null;
  function setStatus(control,text) {
    control.status.textContent = text;
    if (active?.control === control && active.study) active.study.status.textContent = text;
    scheduleDock();
  }
  const bilingualStudy = study => study?.type === 'verse' || study?.type === 'section';
  function resetStudy(a, message = '') {
    if (!a?.study) return;
    const s = a.study;
    s.play.textContent = bilingualStudy(s) ? '▶ 朗讀本段' : '▶ 朗讀英文短文';
    if(s.previous) s.previous.disabled=true; if(s.next) s.next.disabled=true;
    s.pause.disabled = true; s.pause.textContent = '暫停'; s.stop.disabled = true;
    s.status.textContent = message;
    if (a.studyButton) { a.studyButton.classList.remove('atlas-word-speaking'); a.studyButton.setAttribute('aria-pressed','false'); }
  }
  function syncStudy(a) {
    if (!a?.study) return;
    const s = a.study;
    s.play.textContent = bilingualStudy(s) ? '↻ 重讀本段' : a.studyKind === 'reading' ? '↻ 重讀英文短文' : '▶ 朗讀英文短文';
    const segment=a.queue[a.index].segment;
    if(s.start && segment!=null)s.start.value=String(segment);
    if(s.previous) s.previous.disabled=segment==null?a.index===0:!a.queue.some(x=>x.segment<segment);
    if(s.next) s.next.disabled=segment==null?a.index+1>=a.queue.length:!a.queue.some(x=>x.segment>segment);
    s.pause.disabled = false; s.pause.textContent = a.paused ? '繼續' : '暫停'; s.stop.disabled = false;
    if (a.studyButton) { a.studyButton.classList.add('atlas-word-speaking'); a.studyButton.setAttribute('aria-pressed','true'); }
  }
  function resetButtons(control) { control.play.textContent = '▶ 朗讀'; control.pause.disabled = true; control.pause.textContent = '暫停'; control.stop.disabled = true; control.previous.disabled = true; control.next.disabled = true; }
  function stop(message = '') {
    ++token;
    const old = active; active = null; currentUtterance = null;
    if (supported) synth.cancel();
    if (old) { resetStudy(old,message); resetButtons(old.control); setStatus(old.control,message); }
  }
  function playAt(index, continuing = false) {
    const a = active;
    if (!a) return;
    const myToken = ++token;
    if (!continuing) synth.cancel();
    if (index >= a.queue.length) { stop('朗讀完畢'); return; }
    a.index = Math.max(0,index); a.paused = false;
    const item = a.queue[a.index];
    const voice = a.voices[item.kind];
    if (!voice) { stop(item.kind==='en'?'找不到英文語音，請安裝或啟用 English 語音。':'找不到國語語音，請安裝或啟用中文（國語）語音。'); return; }
    const utt = new SpeechSynthesisUtterance(item.text);
    utt.voice = voice; utt.lang = voice.lang; utt.rate = a.rate; utt.pitch = 1; utt.volume = 1;
    currentUtterance = utt;
    const c = a.control;
    c.play.textContent = a.study ? '▶ 朗讀' : '↻ 重新朗讀'; c.pause.disabled = false; c.pause.textContent = '暫停'; c.stop.disabled = false;
    c.previous.disabled = a.index === 0; c.next.disabled = a.index + 1 >= a.queue.length;
    syncStudy(a);
    setStatus(c, `朗讀中・${item.kind === 'zh' ? '中文' : 'English'}・${voice.name}・${a.index + 1}/${a.queue.length}`);
    utt.onend = () => { if (active === a && token === myToken) playAt(a.index + 1, true); };
    utt.onerror = e => { if (active === a && token === myToken) stop(`語音未能播放（${e.error || '未知錯誤'}），請改選另一個${item.kind === 'en' ? '英文' : '中文'}語音後重試。`); };
    if(synth.paused)synth.resume();
    synth.speak(utt);
  }
  let selection = null;
  function captureSelection() {
    const s = window.getSelection();
    if (!s || s.isCollapsed || !s.rangeCount) return;
    const range = s.getRangeAt(0);
    const start = range.startContainer.parentElement || range.startContainer;
    const end = range.endContainer.parentElement || range.endContainer;
    const article = start.closest('article[data-chapter]');
    if (!article || !article.contains(end) || start.closest('.atlas-tts') || end.closest('.atlas-tts')) return;
    const inherited = start.closest('[lang]');
    selection = {article,fragment:range.cloneContents(),tag:inherited && inherited !== document.documentElement && inherited.contains(end) ? inherited.getAttribute('lang') : ''};
    scheduleDock();
  }
  document.addEventListener('selectionchange',()=>{captureSelection();scheduleDock();});
  function start(control, selected = false) {
    if (!supported) return;
    stop();
    const mode = control.mode.value;
    let runs;
    if (selected) {
      captureSelection();
      if (selection?.article !== control.article) { setStatus(control,'請先在本章反白選取要讀的文字，再按「朗讀選取文字」。'); return; }
      runs = readRuns(selection.fragment,selection.tag);
    } else if (control.scope.value === 'verses') {
      runs = (control.verseStudies || []).flatMap(s=>s.units).filter(isReadable).flatMap(scriptureRuns);
    } else runs = extract(control.article,true);
    const queue = runs.filter(r => mode === 'both' || r.kind === mode).flatMap(r => splitLong(r.text).map(text => ({kind:r.kind,text})));
    if (!queue.length) { setStatus(control,'此範圍沒有可朗讀的所選語言文字。'); return; }
    const voices = {zh:chooseVoice('zh'),en:chooseVoice('en')};
    const missing = [...new Set(queue.map(r => r.kind))].filter(kind => !voices[kind]);
    if (missing.length) {
      setStatus(control,`裝置尚未提供${missing.map(k=>k==='zh'?'中文（國語）':'英文').join('及')}語音。請開啟瀏覽器或系統的對應語音後再試；不會改用其他語言。`);
      return;
    }
    active = {control,queue,voices,index:0,paused:false,rate:Number(control.rate.value) || 1};
    playAt(0, true);
  }
  function previewEnglish(control) {
    if (!supported) return;
    stop();
    const voice = chooseVoice('en');
    if (!voice) { setStatus(control,'裝置尚未提供一般英文朗讀語音。'); return; }
    active = {control,queue:[{kind:'en',text:'Welcome. This is the English reading voice. Jesus said, Follow me.'}],voices:{en:voice},index:0,paused:false,rate:Number(control.rate.value) || 1};
    playAt(0, true);
  }
  function updateVoiceMenus(control) {
    for (const kind of ['zh','en']) {
      const select = control[kind];
      const voices = matchingVoices(kind);
      const defaultVoice = voices[0];
      select.replaceChildren(new Option(defaultVoice ? `自動・${defaultVoice.name}` : '尚未取得語音',''));
      for (const v of voices) select.add(new Option(`${v.name} (${v.lang})`,voiceKey(v)));
      select.value = voices.some(v => voiceKey(v) === prefs[kind]) ? prefs[kind] : '';
      select.disabled = !voices.length;
      if (kind === 'en') control.preview.disabled = !voices.length;
    }
  }
  function placeToolbar(article,box,roots) {
    // Put the full controls immediately before the first scripture text, not at the chapter title.
    const first = roots[0];
    const scripture = first;
    const earlier = [...article.querySelectorAll('.verse,.jverse,.bilingual2,blockquote')].find(isReadable);
    const adjacent = scripture || earlier;
    if (adjacent) adjacent.before(box);
    else {
      const anchor = article.querySelector('.reading-credit') || article.querySelector('h1');
      if (anchor) anchor.after(box); else article.prepend(box);
    }
  }
  // Dedicated English study controls. These reuse the same voice, speech queue,
  // and stop/pause handlers as the main reader, but never read the whole chapter.
  const cleanEnglish = el => {const copy=el?.cloneNode(true);copy?.querySelectorAll('.atlas-start-here,.atlas-word-icon').forEach(n=>n.remove());return String(copy?.textContent||'').replace(/\s+/g,' ').trim();};
  const pureEnglish = text => latin.test(text) && !han.test(text);
  function studyReading(section) {
    return [...section.querySelectorAll('p,blockquote')].filter(el =>
      !el.closest('table,dl,.atlas-study-tools,.source-note') && !el.querySelector('p,blockquote') &&
      (language(el.getAttribute('lang')) === 'en' || pureEnglish(cleanEnglish(el))) &&
      latin.test(cleanEnglish(el)) && !han.test(cleanEnglish(el)));
  }
  function startStudy(control, study, kind, texts, button = null) {
    if (!supported) return;
    stop();
    const voice = chooseVoice('en');
    if (!voice) {
      const msg = '裝置尚未提供一般英文朗讀語音。';
      study.status.textContent = msg; setStatus(control,msg); return;
    }
    const queue = texts.flatMap((t,segment) => splitLong(t).map(text => ({kind:'en',text,...(kind==='reading'?{segment}:{})})));
    if (!queue.length) return;
    const rate = Number(control.rate.value) || 1;
    active = {control, study, studyKind:kind, studyTexts:texts, studyButton:button, queue, voices:{en:voice}, index:0, paused:false, rate:kind === 'word' ? Math.min(rate,0.9) : rate};
    if(kind==='reading')playFromSegment(study,queue);else playAt(0,true);
  }
  function mountEnglishStudy(control) {
    control.studies = [];
    const sections = [...control.article.querySelectorAll('section[id]')].filter(section => /(?:^|-)english\d*$/i.test(section.id));
    for (const section of sections) {
      if (section.dataset.atlasEnglish) continue;
      const paragraphs = studyReading(section);
      if (!paragraphs.length) continue;
      section.dataset.atlasEnglish = '1';
      const panel = document.createElement('div');
      panel.className = 'atlas-study-tools';
      panel.setAttribute('role','group');
      panel.setAttribute('aria-label','英文短文朗讀');
      panel.innerHTML = '<div class="atlas-study-actions"><select data-start aria-label="英文短文起讀段落"></select><button type="button" data-study-read>▶ 朗讀英文短文</button><button type="button" data-study-prev disabled>上一段</button><button type="button" data-study-next disabled>下一段</button><button type="button" data-study-pause disabled>暫停</button><button type="button" data-study-stop disabled>停止</button></div><div class="atlas-study-status" role="status" aria-live="polite"></div>';
      const study = {section,panel,start:panel.querySelector('[data-start]'),previous:panel.querySelector('[data-study-prev]'),next:panel.querySelector('[data-study-next]'),play:panel.querySelector('[data-study-read]'),pause:panel.querySelector('[data-study-pause]'),stop:panel.querySelector('[data-study-stop]'),status:panel.querySelector('[role="status"]')};
      control.studies.push(study);
      const first = paragraphs[0].closest('.babel-pair') || paragraphs[0];
      first.before(panel);
      const play=()=>startStudy(control,study,'reading',paragraphs.map(cleanEnglish));
      study.play.addEventListener('click',play);
      mountStartPoints(study,paragraphs.map((anchor,i)=>({anchor,label:'第 '+(i+1)+' 段'})),play);
      study.pause.addEventListener('click',()=>{if (active?.study===study) control.pause.click();});
      study.stop.addEventListener('click',()=>{if (active?.study===study) stop('已停止');});
      if (!supported) { study.play.disabled=true; }
      const targets = new Set();
      // Two-column vocabulary tables and older three-column example tables.
      for (const td of section.querySelectorAll('table td')) {
        const value = td.querySelector('.atlas-cell-value') || td;
        if (pureEnglish(cleanEnglish(value))) targets.add(value);
      }
      // Definition lists include both plain English terms and English nested in a mixed label.
      for (const dt of section.querySelectorAll('dl dt')) {
        if (pureEnglish(cleanEnglish(dt))) targets.add(dt);
        else {
          for (const span of dt.querySelectorAll('span,b,strong,i,em')) {
            if (pureEnglish(cleanEnglish(span)) && ![...targets].some(el=>el.contains(span))) targets.add(span);
          }
        }
      }
      // Older Isaiah 10 has a series of Chinese headings with English term spans.
      for (const span of section.querySelectorAll('strong > span[lang="en"]')) {
        if (!span.closest('p,table,dl,h1,h2,h3,h4') && pureEnglish(cleanEnglish(span))) targets.add(span);
      }
      for (const el of targets) {
        if (el.closest('button,a') || el.querySelector('button,a') || [...targets].some(parent=>parent!==el&&parent.contains(el))) continue;
        const label = cleanEnglish(el);
        if (!label) continue;
        const word = document.createElement('button');
        word.type = 'button'; word.className = 'atlas-tts-word'; word.lang='en';
        word.setAttribute('data-study-word','');
        word.setAttribute('aria-label',`發音：${label}`);
        word.setAttribute('aria-pressed','false');
        word.title='點選英文發音';
        // Keep existing inline markup, colours, and table layout; the English term itself is clickable.
        while (el.firstChild) word.appendChild(el.firstChild);
        const icon = document.createElement('span');
        icon.className='atlas-word-icon'; icon.setAttribute('aria-hidden','true'); icon.textContent='🔊';
        word.append(icon); el.append(word);
        word.disabled = !supported;
        const utterance = label.replace(/\s*(?:\/|／|;|；)\s*/g,', ');
        word.addEventListener('click',()=>startStudy(control,study,'word',[utterance],word));
      }
    }
  }
  // Read an explicitly marked bilingual supplementary study in document order.
  // Read table cells separately; read nested Chinese/English paragraphs only once.
  function sectionRuns(section) {
    const selector='h2,h3,h4,p,blockquote,dt,dd,th,td,li';
    const exclude='.atlas-tts,.atlas-study-tools,.source-note,.faith-ref,nav,footer,figure,[hidden],[aria-hidden="true"]';
    const candidates=[...section.querySelectorAll(selector)].filter(el=>!el.closest(exclude)&&!inClosedDetails(el));
    const roots=candidates.filter(el=>!candidates.some(parent=>parent!==el&&parent.contains(el)));
    return roots.flatMap(el=>readRuns(el,el.getAttribute('lang')||''));
  }
  function startVerse(control, study) {
    if (!supported) return;
    stop();
    const mode=study.mode.value;
    const queue=study.segments ? queueSegments(study.segments,mode,seg=>seg.nodes.flatMap(el=>study.type==='verse'?scriptureRuns(el):readRuns(el,el.getAttribute('lang')||''))) : sectionRuns(study.section).filter(r=>mode==='both'||r.kind===mode).flatMap(r=>splitLong(r.text).map(text=>({kind:r.kind,text})));
    if (!queue.length) { study.status.textContent=study.type==='section'?'本專題沒有可朗讀的所選語言文字。':'此段沒有所選語言的經文。'; return; }
    const voices={zh:chooseVoice('zh'),en:chooseVoice('en')};
    const missing=[...new Set(queue.map(r=>r.kind))].filter(kind=>!voices[kind]);
    if (missing.length) {
      const msg=`裝置尚未提供${missing.map(k=>k==='zh'?'中文（國語）':'英文').join('及')}語音。`;
      study.status.textContent=msg; setStatus(control,msg); return;
    }
    active={control,study,studyKind:study.type,queue,voices,index:0,paused:false,rate:Number(control.rate.value)||1};
    if(study.start)playFromSegment(study,queue);else playAt(0,true);
  }
  function mountVerseStudy(control, groups) {
    control.verseStudies=[];
    for (const units of groups) {
      const first=units[0];
      if (first.dataset.atlasVerse) continue;
      for(const unit of units)unit.dataset.atlasVerse='1';
      const panel=document.createElement('div');
      panel.className='atlas-study-tools atlas-verse-tools';
      panel.setAttribute('role','group');
      panel.setAttribute('aria-label','本段中英文經文朗讀');
      panel.innerHTML='<div class="atlas-study-actions"><select data-verse-mode aria-label="本段朗讀語言"><option value="both">中英交替</option><option value="zh">中文</option><option value="en">English</option></select><select data-start aria-label="經文起讀節次"></select><button type="button" data-verse-read>▶ 朗讀本段</button><button type="button" data-study-prev disabled>上一節</button><button type="button" data-study-next disabled>下一節</button><button type="button" data-verse-pause disabled>暫停</button><button type="button" data-verse-stop disabled>停止</button></div><div class="atlas-study-status" role="status" aria-live="polite"></div>';
      const study={type:'verse',units,panel,start:panel.querySelector('[data-start]'),previous:panel.querySelector('[data-study-prev]'),next:panel.querySelector('[data-study-next]'),mode:panel.querySelector('[data-verse-mode]'),play:panel.querySelector('[data-verse-read]'),pause:panel.querySelector('[data-verse-pause]'),stop:panel.querySelector('[data-verse-stop]'),status:panel.querySelector('[role="status"]')};
      control.verseStudies.push(study);
      study.mode.value=control.mode.value;
      first.before(panel);
      const play=()=>startVerse(control,study);
      study.play.addEventListener('click',play);
      mountStartPoints(study,verseSegments(units),play);
      study.mode.addEventListener('change',()=>{for(const other of control.verseStudies)other.mode.value=study.mode.value;control.mode.value=study.mode.value;prefs.mode=study.mode.value;save();if(active?.study===study)play();scheduleDock();});
      study.pause.addEventListener('click',()=>{if(active?.study===study)control.pause.click();});
      study.stop.addEventListener('click',()=>{if(active?.study===study)stop('已停止');});
      if(!supported){study.play.disabled=true;study.mode.disabled=true;}
    }
  }
  function supplementarySegments(section) {
    if(section.matches(studySection)||/(?:^|-)english\d*$/i.test(section.id)||section.querySelector('section,[data-atlas-bilingual-study]')||section.closest('[data-atlas-bilingual-study]'))return [];
    const candidates=[...section.querySelectorAll('p[lang="en"],p[lang^="en-"]')].filter(p=>!p.closest(verseUnit+',table,dl,.source-note,.faith-ref,figure,.atlas-study-tools')&&cleanEnglish(p).length>=65);
    const segments=[];
    for(const p of candidates) {
      const previous=p.previousElementSibling;
      const paired=previous?.matches('p')&&han.test(previous.textContent)&&!previous.closest(skip);
      segments.push({nodes:paired?[previous,p]:[p],anchor:paired?previous:p,label:'第 '+(segments.length+1)+' 段'});
    }
    // Supplementary paragraphs with actual bilingual prose, not short titles or captions.
    return segments.length>=2&&segments.some(s=>s.nodes.length===2)?segments:[];
  }
  function mountBilingualStudies(control) {
    control.bilingualStudies=[];
    const explicit=[...control.article.querySelectorAll('[data-atlas-bilingual-study]')].map(section=>({section,segments:null}));
    const automatic=[...control.article.querySelectorAll('section[id]')].map(section=>({section,segments:supplementarySegments(section)})).filter(s=>s.segments.length);
    for (const {section,segments} of [...explicit,...automatic]) {
      if (section.dataset.atlasBilingualMounted) continue;
      section.dataset.atlasBilingualMounted='1';
      const panel=document.createElement('div');
      panel.className='atlas-study-tools atlas-verse-tools';
      panel.setAttribute('role','group');
      panel.setAttribute('aria-label','本段中英文朗讀');
      panel.innerHTML='<div class="atlas-study-actions"><select data-verse-mode aria-label="本段朗讀語言"><option value="both">中英交替</option><option value="zh">中文</option><option value="en">English</option></select><button type="button" data-verse-read>▶ 朗讀本段</button><button type="button" data-study-prev disabled aria-label="上一小段">上一段</button><button type="button" data-study-next disabled aria-label="下一小段">下一段</button><button type="button" data-verse-pause disabled>暫停</button><button type="button" data-verse-stop disabled>停止</button></div><div class="atlas-study-status" role="status" aria-live="polite"></div>';
      const study={type:'section',section,units:[section],panel,previous:panel.querySelector('[data-study-prev]'),next:panel.querySelector('[data-study-next]'),mode:panel.querySelector('[data-verse-mode]'),play:panel.querySelector('[data-verse-read]'),pause:panel.querySelector('[data-verse-pause]'),stop:panel.querySelector('[data-verse-stop]'),status:panel.querySelector('[role="status"]')};
      study.mode.value=control.mode.value;
      control.bilingualStudies.push(study);
      const heading=section.querySelector('h2,h3,h4');
      const play=()=>startVerse(control,study);
      if(segments){const select=document.createElement('select');select.setAttribute('aria-label','補充資料起讀段落');select.dataset.start='';study.start=select;study.mode.after(select);segments[0].anchor.before(panel);mountStartPoints(study,segments,play);}
      else if(heading)heading.after(panel);else section.prepend(panel);
      study.play.addEventListener('click',play);
      study.mode.addEventListener('change',()=>{for(const other of control.bilingualStudies)other.mode.value=study.mode.value;if(active?.study===study)startVerse(control,study);scheduleDock();});
      if(!segments){study.previous.addEventListener('click',()=>{if(active?.study===study&&active.index>0)playAt(active.index-1);});
      study.next.addEventListener('click',()=>{if(active?.study===study&&active.index+1<active.queue.length)playAt(active.index+1);});}
      study.pause.addEventListener('click',()=>{if(active?.study===study)control.pause.click();});
      study.stop.addEventListener('click',()=>{if(active?.study===study)stop('已停止');});
      if(!supported){study.play.disabled=true;study.mode.disabled=true;}
    }
  }
  function mount(article) {
    if (article.querySelector('.atlas-tts')) return;
    const box = document.createElement('aside');
    box.className='atlas-tts'; box.setAttribute('aria-label','查經朗讀');
    box.innerHTML = `<div class="atlas-tts-main"><strong>整章朗讀</strong><div class="atlas-tts-actions"><label>語言 <select data-mode><option value="both">中英交替</option><option value="zh">中文</option><option value="en">English</option></select></label><label>範圍 <select data-scope><option value="chapter">本章內文</option></select></label><button data-play type="button">▶ 朗讀</button><button data-prev type="button" aria-label="上一段">◀</button><button data-pause type="button">暫停</button><button data-next type="button" aria-label="下一段">▶</button><button data-stop type="button">停止</button></div><div class="atlas-tts-actions"><button data-selected type="button">朗讀選取文字</button><label>速度 <select data-rate><option value="0.8">0.8×</option><option value="0.9">0.9×</option><option value="1">1×</option><option value="1.15">1.15×</option></select></label></div></div><details><summary>語音設定</summary><div class="atlas-tts-voices"><label>中文（國語）<select data-zh></select></label><label>English<select data-en></select><button type="button" data-preview>▶ 試聽英文</button></label></div></details><div class="atlas-tts-status" role="status" aria-live="polite"></div>`;
    const q = name => box.querySelector(`[data-${name}]`);
    const c = {article,box,mode:q('mode'),scope:q('scope'),play:q('play'),pause:q('pause'),stop:q('stop'),previous:q('prev'),next:q('next'),selected:q('selected'),rate:q('rate'),zh:q('zh'),en:q('en'),preview:q('preview'),status:box.querySelector('[role="status"]')};
    c.mode.value = ['both','zh','en'].includes(prefs.mode) ? prefs.mode : 'both';
    c.rate.value = ['0.8','0.9','1','1.15'].includes(prefs.rate) ? prefs.rate : '1';
    const groups = scriptureGroups(article);
    const roots = groups.flat().filter(isReadable);
    if (roots.length) { c.scope.insertBefore(new Option('本章經文選段','verses'),c.scope.firstChild); c.scope.value='verses'; }
    placeToolbar(article,box,roots);
    allControls.add(c); resetButtons(c);
    mountVerseStudy(c,groups);
    mountEnglishStudy(c);
    mountBilingualStudies(c);
    if (!supported) { box.querySelectorAll('button,select').forEach(el=>el.disabled=true); setStatus(c,'此瀏覽器未支援網頁朗讀。'); return; }
    updateVoiceMenus(c);
    for (const kind of ['zh','en']) c[kind].addEventListener('change',()=>{prefs[kind]=c[kind].value;save();if(active)stop();for(const control of allControls)updateVoiceMenus(control);});
    c.preview.addEventListener('click',()=>previewEnglish(c));
    c.mode.addEventListener('change',()=>{prefs.mode=c.mode.value;for(const s of [...c.verseStudies,...c.bilingualStudies])s.mode.value=c.mode.value;save();scheduleDock();});
    c.rate.addEventListener('change',()=>{prefs.rate=c.rate.value;save();scheduleDock();});
    c.play.addEventListener('click',()=>start(c));
    c.selected.addEventListener('pointerdown',captureSelection);
    c.selected.addEventListener('click',()=>start(c,true));
    c.stop.addEventListener('click',()=>stop('已停止'));
    c.previous.addEventListener('click',()=>{if(active?.control===c)playAt(active.index-1);});
    c.next.addEventListener('click',()=>{if(active?.control===c)playAt(active.index+1);});
    c.pause.addEventListener('click',()=>{
      if (active?.control!==c) return;
      if (active.paused) { synth.resume(); active.paused=false; c.pause.textContent='暫停'; syncStudy(active); setStatus(c,`朗讀中・${active.voices[active.queue[active.index].kind]?.name || ''}・${active.index+1}/${active.queue.length}`); }
      else { synth.pause(); active.paused=true; c.pause.textContent='繼續'; syncStudy(active); setStatus(c,'已暫停'); }
    });
  }
  // Compact controls follow the visible chapter while its full panel is off-screen.
  // Keep a single speech queue and mirror the chapter controls; there is no second player.
  const dock = document.createElement('aside');
  dock.className = 'atlas-tts atlas-tts-dock';
  dock.hidden = true;
  dock.setAttribute('aria-label','隨頁朗讀');
  dock.innerHTML = `<div class="atlas-tts-dock-row"><label class="atlas-tts-dock-mode"><span class="atlas-tts-visually-hidden">朗讀語言</span><select data-dock-mode><option value="both">中英交替</option><option value="zh">中文</option><option value="en">English</option></select></label><button type="button" data-dock-play data-play>▶ 朗讀</button><button type="button" data-dock-selected>讀選取文字</button><button type="button" data-dock-pause>暫停</button><button type="button" data-dock-stop>停止</button></div><div class="atlas-tts-dock-status"></div>`;
  document.body.append(dock);
  const dq = name => dock.querySelector(`[data-dock-${name}]`);
  const controls = {mode:dq('mode'),play:dq('play'),selected:dq('selected'),pause:dq('pause'),stop:dq('stop'),status:dock.querySelector('.atlas-tts-dock-status')};
  let dockOwner = null, dockStudy = null, dockFrame = 0;
  function visibleControl() {
    if (active?.control.article.isConnected) return active.control;
    const live = window.getSelection();
    if (live && !live.isCollapsed && selection?.article.isConnected) {
      const chosen = [...allControls].find(c => c.article === selection.article);
      if (chosen) return chosen;
    }
    const h = window.innerHeight;
    const visible = [...allControls].filter(c => c.article.isConnected).map(c=>({c,r:c.article.getBoundingClientRect()}))
      .filter(({r})=>r.top<h && r.bottom>0);
    return visible.find(({r})=>r.top<=h*0.38 && r.bottom>=h*0.38)?.c ||
      visible.sort((a,b)=>Math.min(h,b.r.bottom)-Math.max(0,b.r.top)-(Math.min(h,a.r.bottom)-Math.max(0,a.r.top)))[0]?.c || null;
  }
  function syncDock() {
    dockFrame=0;
    const c = supported ? visibleControl() : null;
    const hasSelection = !!(c && selection?.article === c.article);
    // When the reader is within a passage, the floating play control refers
    // to that passage, rather than silently starting over at the chapter top.
    const visibleVerse = !active && !hasSelection && [...(c?.verseStudies||[]),...(c?.bilingualStudies||[])].find(s=>{
      const first=s.units[0].getBoundingClientRect(),last=s.units[s.units.length-1].getBoundingClientRect();
      const mid=window.innerHeight*0.42;
      return first.height>0 && last.height>0 && first.top<=mid && last.bottom>=mid;
    });
    const visibleEnglish=!active&&!hasSelection&&c?.studies?.find(s=>s.segments?.some(seg=>{const r=seg.anchor.getBoundingClientRect();return r.top<=window.innerHeight*.42&&r.bottom>=window.innerHeight*.42;}));
    const study = active?.control===c ? active?.study : visibleVerse || visibleEnglish || null;

    const panel = study?.panel || c?.box.querySelector('.atlas-tts-actions');
    const rect = panel?.getBoundingClientRect();
    const panelVisible = rect && rect.top >= 0 && rect.bottom <= window.innerHeight;
    const visibleStudy = !active && c?.studies?.some(s => { const r=s.panel.getBoundingClientRect(); return r.top>=0&&r.bottom<=window.innerHeight&&r.height>0; });
    const visibleVersePanel = !active && [...(c?.verseStudies||[]),...(c?.bilingualStudies||[])].some(s=>{const r=s.panel.getBoundingClientRect();return r.top>=0&&r.bottom<=window.innerHeight&&r.height>0;});
    const show = !!(c && !panelVisible && !((visibleStudy||visibleVersePanel) && !hasSelection) && (active?.control===c || hasSelection || rect?.top < window.innerHeight));
    dockOwner = show ? c : null;
    dockStudy = show ? study : null;
    dock.hidden = !show;
    if (!show) return;
    controls.mode.value = bilingualStudy(study) ? study.mode.value : study ? 'en' : c.mode.value;
    controls.mode.disabled = !!(study && (!bilingualStudy(study)||active?.study===study));
    controls.play.textContent = study ? (active?.study===study ? '↻ 重新朗讀' : '▶ 朗讀本段') : c.play.textContent;
    controls.pause.textContent = c.pause.textContent;
    controls.pause.disabled = c.pause.disabled;
    controls.stop.disabled = c.stop.disabled;
    controls.selected.disabled = selection?.article !== c.article;
    controls.status.textContent = c.status.textContent;
  }
  function scheduleDock() {
    if (!dockFrame) dockFrame=requestAnimationFrame(syncDock);
  }
  controls.mode.addEventListener('change',()=>{
    if (!dockOwner) return;
    if(bilingualStudy(dockStudy)){dockStudy.mode.value=controls.mode.value;scheduleDock();return;}
    dockOwner.mode.value=controls.mode.value;
    dockOwner.mode.dispatchEvent(new Event('change'));
  });
  controls.play.addEventListener('click',()=>{if(!dockOwner)return;if(active?.control===dockOwner && active.study){const a=active;if(bilingualStudy(a.study))startVerse(dockOwner,a.study);else startStudy(dockOwner,a.study,a.studyKind,a.studyTexts,a.studyButton);}else if(dockStudy){const at=dockStudy.segments?.findIndex(seg=>{const r=seg.anchor.getBoundingClientRect();return r.top<=window.innerHeight*.42&&r.bottom>=window.innerHeight*.42;});if(at>=0&&dockStudy.start)dockStudy.start.value=String(at);if(bilingualStudy(dockStudy))startVerse(dockOwner,dockStudy);else dockStudy.play.click();}else start(dockOwner);});
  controls.selected.addEventListener('pointerdown',captureSelection);
  controls.selected.addEventListener('mousedown',e=>e.preventDefault());
  controls.selected.addEventListener('click',()=>{if(dockOwner)start(dockOwner,true);});
  controls.pause.addEventListener('click',()=>dockOwner?.pause.click());
  controls.stop.addEventListener('click',()=>dockOwner?.stop.click());
  window.addEventListener('scroll',scheduleDock,{passive:true});
  window.addEventListener('resize',scheduleDock,{passive:true});
  const style=document.createElement('style');
  style.textContent=`.atlas-tts{margin:14px 0 22px;padding:12px 15px;background:#f2ecdf;border:1px solid #cdbda1;border-radius:9px;color:#314c42;font:15px/1.5 system-ui,sans-serif}.atlas-tts strong{font-size:16px}.atlas-tts-actions,.atlas-tts-voices{display:flex;flex-wrap:wrap;align-items:center;gap:7px;margin-top:7px}.atlas-tts label{display:inline-flex;align-items:center;gap:5px;font-size:14px;max-width:100%}.atlas-tts button,.atlas-tts select{font:inherit;color:inherit;background:#fffdf7;border:1px solid #b8aa92;border-radius:5px;padding:5px 8px;min-height:34px;max-width:100%;cursor:pointer}.atlas-tts button[data-play]{background:#365e51;color:white;border-color:#365e51}.atlas-tts button:disabled,.atlas-tts select:disabled{opacity:.5;cursor:default}.atlas-tts details{padding:0;border:0;margin:9px 0 0;background:transparent}.atlas-tts summary{cursor:pointer;color:#735333;font-size:14px}.atlas-tts-voices label{flex:1 1 240px;display:flex;flex-direction:column;align-items:stretch;gap:3px}.atlas-tts-voices select{width:100%;min-width:0}.atlas-tts-status:not(:empty){color:#76512d;margin-top:7px;font-size:14px}.atlas-tts :focus-visible{outline:2px solid #467a6b;outline-offset:2px}.atlas-tts-dock{position:fixed;z-index:1000;bottom:max(8px,env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);margin:0;padding:7px 9px;max-width:calc(100vw - 16px);width:max-content;box-sizing:border-box;box-shadow:0 2px 12px #302a2033}.atlas-tts-dock[hidden]{display:none!important}.atlas-tts-dock-row{display:flex;gap:5px;align-items:center;justify-content:center;flex-wrap:wrap}.atlas-tts-dock button,.atlas-tts-dock select{font-size:14px;min-height:34px;padding:4px 7px;white-space:nowrap}.atlas-tts-dock-status:not(:empty){font-size:12px;text-align:center;color:#76512d;margin:3px 0 0;max-width:min(70vw,500px)}.atlas-tts-visually-hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}`;
  style.textContent += `
  .atlas-study-tools{margin:12px 0 15px;padding:0;color:#314c42;font:14px/1.5 system-ui,sans-serif}
  .atlas-study-actions{display:flex;flex-wrap:wrap;align-items:center;gap:7px}
  .atlas-study-actions button{font:inherit;color:#314c42;background:#fffdf7;border:1px solid #c9b99e;border-radius:6px;padding:7px 10px;min-height:36px;cursor:pointer}
   .atlas-study-actions button[data-study-read],.atlas-study-actions button[data-verse-read]{background:#365e51;color:white;border-color:#365e51}
  .atlas-verse-tools{margin:8px 0 12px}
  .atlas-study-actions select{font:inherit;color:#314c42;background:#fffdf7;border:1px solid #c9b99e;border-radius:6px;padding:7px 8px;min-height:36px;max-width:100%;cursor:pointer}
  button.atlas-start-here{display:inline-flex;align-items:center;justify-content:center;vertical-align:middle;font:12px/1 system-ui,sans-serif;color:#365e51;background:#f4f1e7;border:1px solid #c9b99e;border-radius:5px;min-width:28px;min-height:30px;padding:4px 6px;margin:0 .35em .15em 0;cursor:pointer}
  button.atlas-start-here:focus-visible{outline:2px solid #467a6b;outline-offset:2px}
  button.atlas-start-here:disabled{opacity:.42;cursor:default}
  .atlas-study-actions button:disabled{opacity:.42;cursor:default}
  .atlas-study-status:not(:empty){margin:5px 0 0;color:#795839;font-size:13px}
  button.atlas-tts-word{font:inherit;color:inherit;background:transparent;border:0;border-radius:4px;display:inline;padding:4px 0;margin:0;text-align:left;cursor:pointer;white-space:normal;overflow-wrap:anywhere;min-height:34px}
  button.atlas-tts-word .atlas-word-icon{display:inline-block;margin-left:.38em;font:0.76em/1.2 system-ui,sans-serif;vertical-align:middle;color:#825132;white-space:nowrap}
  button.atlas-tts-word:hover,button.atlas-tts-word.atlas-word-speaking{color:#285b4b;background:#e6ebdf}
  button.atlas-tts-word:disabled{cursor:default}
  button.atlas-tts-word:disabled .atlas-word-icon{opacity:.45}
  .atlas-study-tools button:focus-visible,button.atlas-tts-word:focus-visible{outline:2px solid #467a6b;outline-offset:2px}
  `;
  document.head.append(style);
  function refresh() {
    if (active && !active.control.article.isConnected) stop();
    if (selection && !selection.article.isConnected) selection=null;
    for (const c of allControls) if (!c.article.isConnected) allControls.delete(c);
    page.querySelectorAll('article[data-chapter]').forEach(mount);
    scheduleDock();
  }
  if (supported) synth.addEventListener('voiceschanged',()=>{for (const c of allControls) updateVoiceMenus(c);});
  new MutationObserver(records=>{if(records.some(r=>[...r.addedNodes,...r.removedNodes].some(n=>n.nodeType===Node.ELEMENT_NODE&&(n.matches('article[data-chapter]')||n.querySelector('article[data-chapter]')))))refresh();}).observe(page,{childList:true,subtree:true});
  window.addEventListener('pagehide',()=>stop());
  refresh();
})();
