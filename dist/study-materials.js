(function (root) {
  'use strict';
  const L = typeof module !== 'undefined' && module.exports ? require('./library') : root.StudyLibrary;
  const MAX_MATERIALS = 1000, MAX_CONTENT = 100000, MAX_TIMESTAMP = 8640000000000000;
  const clone = value => L.clone(value);
  const fold = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();
  const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function checked(library, subjectId) {
    L.validate(library);
    if (!library.subjects.some(subject => subject.id === subjectId)) throw new Error('Môn học không còn tồn tại.');
    return library.materials || [];
  }
  function get(library, subjectId, id) {
    const item = checked(library, subjectId).find(material => material.id === id && material.subjectId === subjectId);
    return item ? clone(item) : null;
  }
  function save(library, subjectId, input, id, now = Date.now()) {
    const materials = checked(library, subjectId);
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Nội dung tài liệu không hợp lệ.');
    if (!Number.isSafeInteger(now) || now < 0 || now > MAX_TIMESTAMP) throw new Error('Thời điểm lưu tài liệu không hợp lệ.');
    const editing = id !== undefined && id !== null;
    const previous = editing ? materials.find(material => material.id === id && material.subjectId === subjectId) : null;
    if (editing && !previous) throw new Error('Tài liệu không còn tồn tại trong môn này. Hãy tải lại danh sách.');
    if (previous && previous.updatedAt >= MAX_TIMESTAMP) throw new Error('Thời điểm cập nhật tài liệu đã đạt giới hạn ngày hợp lệ. Không thể lưu phiên bản mới.');
    if (!editing && materials.length >= MAX_MATERIALS) throw new Error('Thư viện có tối đa 1000 tài liệu lý thuyết.');
    let tags = input.tags === undefined ? [] : input.tags;
    if (!Array.isArray(tags) || !Array.from(tags).every(tag => typeof tag === 'string')) throw new Error('Nhãn tài liệu cần là danh sách chữ.');
    tags = [...new Set(tags.map(tag => tag.trim()).filter(Boolean))];
    let materialId = previous?.id;
    if (!editing) {
      if (typeof root.crypto?.randomUUID !== 'function') throw new Error('Trình duyệt chưa hỗ trợ tạo mã tài liệu an toàn.');
      const used = new Set([...library.subjects, ...library.questions, ...library.exams, ...materials].map(item => item.id));
      for (let tries = 0; tries < 10 && !materialId; tries++) {
        const candidate = 'material-' + root.crypto.randomUUID();
        if (!used.has(candidate)) materialId = candidate;
      }
      if (!materialId) throw new Error('Chưa tạo được mã tài liệu riêng. Hãy thử lại.');
    }
    const material = {
      id: materialId, subjectId,
      title: typeof input.title === 'string' ? input.title.trim() : input.title,
      chapter: input.chapter === undefined ? null : input.chapter,
      content: input.content,
      tags,
      createdAt: previous ? previous.createdAt : now,
      updatedAt: previous ? Math.max(now, previous.updatedAt + 1) : now
    };
    const next = clone(library);
    next.materials = clone(materials);
    if (previous) next.materials[next.materials.findIndex(item => item.id === previous.id)] = material;
    else next.materials.push(material);
    L.validate(next);
    return next;
  }
  function remove(library, subjectId, id) {
    const materials = checked(library, subjectId);
    if (!materials.some(material => material.id === id && material.subjectId === subjectId)) throw new Error('Tài liệu không còn tồn tại trong môn này. Hãy tải lại danh sách.');
    const next = clone(library);
    next.materials = materials.filter(material => material.id !== id).map(clone);
    L.validate(next);
    return next;
  }
  function list(library, {subjectId, query = '', chapter = '', tag = '', sort = 'updated'} = {}) {
    const materials = checked(library, subjectId);
    if (!['updated','title'].includes(sort)) throw new Error('Cách sắp xếp tài liệu không hợp lệ.');
    const terms = fold(query).trim().split(/\s+/).filter(Boolean), selectedTag = fold(tag).trim();
    const hasChapter = chapter !== '' && chapter !== undefined;
    const selectedChapter = chapter === null || chapter === '~none' ? null : Number(chapter);
    return materials.map((material, index) => ({material, index})).filter(({material}) => {
      if (material.subjectId !== subjectId || hasChapter && material.chapter !== selectedChapter) return false;
      if (selectedTag && !(material.tags || []).some(value => fold(value) === selectedTag)) return false;
      const haystack = fold(material.title + '\n' + material.content + '\n' + (material.tags || []).join(' '));
      return terms.every(term => haystack.includes(term));
    }).sort((a, b) => (sort === 'title' ? fold(a.material.title).localeCompare(fold(b.material.title), 'vi') : b.material.updatedAt - a.material.updatedAt) || a.index - b.index).map(({material}) => clone(material));
  }
  function count(library, subjectId) { return checked(library, subjectId).filter(material => material.subjectId === subjectId).length; }
  function tags(library, subjectId) { return [...new Set(checked(library, subjectId).filter(material => material.subjectId === subjectId).flatMap(material => material.tags || []))].sort((a, b) => fold(a).localeCompare(fold(b), 'vi')); }
  function wordCount(text) { return String(text ?? '').trim().split(/\s+/u).filter(Boolean).length; }
  function readingMinutes(text) { return Math.max(1, Math.ceil(wordCount(text) / 200)); }
  function excerpt(text, max = 180) {
    if (!Number.isInteger(max) || max < 1 || max > MAX_CONTENT) throw new Error('Độ dài tóm tắt không hợp lệ.');
    const value = String(text ?? '').replace(/\s+/g, ' ').trim();
    return value.length > max ? value.slice(0, Math.max(0, max - 1)).trimEnd() + '…' : value;
  }
  function inline(text, depth = 0) {
    let html = '', index = 0;
    while (index < text.length) {
      if (text[index] === '`') {
        const run = /^`+/.exec(text.slice(index))[0], end = text.indexOf(run, index + run.length);
        if (end !== -1) { html += '<code>' + escape(text.slice(index + run.length, end)) + '</code>'; index = end + run.length; continue; }
        html += escape(run); index += run.length; continue;
      }
      if (depth < 4 && (text.startsWith('**', index) || text.startsWith('__', index))) {
        const mark = text.slice(index, index + 2), end = text.indexOf(mark, index + 2);
        if (end > index + 2) { html += '<strong>' + inline(text.slice(index + 2, end), depth + 1) + '</strong>'; index = end + 2; continue; }
      }
      html += escape(text[index++]);
    }
    return html;
  }
  function renderContent(text) {
    if (typeof text !== 'string' || text.length > MAX_CONTENT) throw new Error('Nội dung hiển thị cần là chữ, tối đa 100000 ký tự.');
    const lines = text.replace(/\r\n?/g, '\n').split('\n'), html = [], headings = [], usedIds = new Set();
    const block = line => /^\s*$/.test(line) || /^ {0,3}(?:#{1,6}[ \t]+|`{3,}|~{3,}|>[ \t]?|[-+*][ \t]+|\d{1,9}[.)][ \t]+)/.test(line);
    let index = 0;
    while (index < lines.length) {
      const line = lines[index];
      if (!line.trim()) { index++; continue; }
      const fence = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
      if (fence) {
        const code = [], mark = fence[1][0], minimum = fence[1].length;
        index++;
        while (index < lines.length) {
          const closing = /^ {0,3}(`+|~+)[ \t]*$/.exec(lines[index]);
          if (closing && closing[1][0] === mark && closing[1].length >= minimum) { index++; break; }
          code.push(lines[index++]);
        }
        html.push('<pre><code>' + escape(code.join('\n')) + '</code></pre>');
        continue;
      }
      const heading = /^ {0,3}(#{1,6})[ \t]+(.+?)[ \t]*$/.exec(line);
      if (heading) {
        const title = heading[2].replace(/[ \t]+#+[ \t]*$/, ''), level = Math.min(4, heading[1].length + 1);
        const base = 'material-heading-' + (fold(title).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'section');
        let id = base, suffix = 2;
        while (usedIds.has(id)) id = base + '-' + suffix++;
        usedIds.add(id); headings.push({id, text:title, level});
        html.push('<h' + level + ' id="' + id + '">' + inline(title) + '</h' + level + '>'); index++; continue;
      }
      if (/^ {0,3}>/.test(line)) {
        const quote = [];
        while (index < lines.length && /^ {0,3}>/.test(lines[index])) quote.push(lines[index++].replace(/^ {0,3}>[ \t]?/, ''));
        html.push('<blockquote><p>' + quote.map(value => inline(value)).join('<br>') + '</p></blockquote>'); continue;
      }
      const item = /^ {0,3}(?:([-+*])|(\d{1,9})[.)])[ \t]+(.+)$/.exec(line);
      if (item) {
        const ordered = Boolean(item[2]), type = ordered ? 'ol' : 'ul', items = [];
        while (index < lines.length) {
          const match = /^ {0,3}(?:([-+*])|(\d{1,9})[.)])[ \t]+(.+)$/.exec(lines[index]);
          if (!match || Boolean(match[2]) !== ordered) break;
          items.push('<li>' + inline(match[3]) + '</li>'); index++;
        }
        html.push('<' + type + (ordered && Number(item[2]) !== 1 ? ' start="' + Number(item[2]) + '"' : '') + '>' + items.join('') + '</' + type + '>'); continue;
      }
      const paragraph = [line]; index++;
      while (index < lines.length && !block(lines[index])) paragraph.push(lines[index++]);
      html.push('<p>' + paragraph.map(value => inline(value)).join('<br>') + '</p>');
    }
    return {html:html.join('\n'), headings};
  }
  const api = {MAX_MATERIALS, MAX_CONTENT, MAX_TIMESTAMP, save, remove, get, list, count, tags, fold, wordCount, readingMinutes, excerpt, renderContent};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.StudyMaterials = api;
})(globalThis);
