(function (root) {
  'use strict';
  const L = typeof module !== 'undefined' && module.exports ? require('./library') : root.StudyLibrary;
  const PAGE_SIZE = 12, MAX_QUERY = 300, MAX_WORDS = 20, MAX_EXCERPT = 240;
  const own = (value, key) => Object.hasOwn(value, key);
  const fold = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();
  function plainObject(value) {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
    const prototype = Object.getPrototypeOf(value);
    // Also accept an ordinary object from another realm (for example, an iframe).
    return prototype === null || Object.getPrototypeOf(prototype) === null && Object.prototype.toString.call(value) === '[object Object]';
  }
  function checkedOptions(library, input) {
    L.validate(library);
    if (!plainObject(input)) throw new Error('Bộ lọc tìm kiếm thư viện không hợp lệ.');
    const allowed = ['query', 'subjectId', 'kind', 'chapter', 'page'];
    if (Reflect.ownKeys(input).some(key => !allowed.includes(key))) throw new Error('Có bộ lọc tìm kiếm thư viện không được hỗ trợ.');
    const query = own(input, 'query') ? input.query : '';
    const subjectId = own(input, 'subjectId') ? input.subjectId : '';
    const kind = own(input, 'kind') ? input.kind : 'all';
    const chapter = own(input, 'chapter') ? input.chapter : '';
    const page = own(input, 'page') ? input.page : 1;
    if (typeof query !== 'string' || query.length > MAX_QUERY) throw new Error('Từ khóa tìm kiếm cần là chữ, tối đa 300 ký tự.');
    const trimmed = query.trim(), words = trimmed ? trimmed.split(/\s+/u) : [];
    if (words.length > MAX_WORDS) throw new Error('Từ khóa tìm kiếm có tối đa 20 từ.');
    if (typeof subjectId !== 'string' || subjectId.length > 100) throw new Error('Mã môn học tìm kiếm không hợp lệ.');
    const subject = subjectId === '' ? null : library.subjects.find(item => item.id === subjectId);
    if (subjectId !== '' && !subject) throw new Error('Môn học tìm kiếm không còn tồn tại.');
    if (!['all', 'question', 'material'].includes(kind)) throw new Error('Loại kết quả tìm kiếm không hợp lệ.');
    if (typeof chapter !== 'string' || chapter !== '' && chapter !== 'general' && (!/^[1-9]\d*$/.test(chapter) || !Number.isSafeInteger(Number(chapter)))) throw new Error('Bộ lọc chương tìm kiếm không hợp lệ.');
    if (chapter !== '' && !subject) throw new Error('Hãy chọn một môn học trước khi lọc chương.');
    if (chapter !== '' && chapter !== 'general' && !subject.chapters.some(item => item.id === Number(chapter))) throw new Error('Chương tìm kiếm không còn tồn tại trong môn học này.');
    if (!Number.isSafeInteger(page) || page < 1) throw new Error('Trang kết quả cần là số nguyên dương an toàn.');
    return { query: trimmed, subjectId, kind, chapter, page, terms: [...new Set(words.map(fold).filter(Boolean))] };
  }
  const field = (value, label, tier) => ({ value, label, tier, folded: fold(value) });
  function fieldsFor(entity, kind, subject, chapter) {
    const fields = kind === 'question' ? [
      field(entity.question, 'Nội dung', 0),
      ...entity.options.map(option => field(option, 'Lựa chọn', 2)),
      field(entity.explanation || '', 'Lời giải', 2),
      field(entity.source || '', 'Nguồn', 2),
      field(entity.topic || '', 'Chủ đề', 1)
    ] : [
      field(entity.title, 'Tiêu đề', 0),
      field(entity.content, 'Nội dung lý thuyết', 2),
      ...(entity.tags || []).map(tag => field(tag, 'Thẻ', 1))
    ];
    fields.push(field(entity.id, 'Mã', 2), field(subject.name, 'Môn học', 3));
    if (subject.code) fields.push(field(subject.code, 'Môn học', 3));
    if (chapter) {
      fields.push(field(chapter.title, 'Chương', 3));
      if (chapter.short) fields.push(field(chapter.short, 'Chương', 3));
      fields.push(field('Chương ' + chapter.id, 'Chương', 3));
    } else fields.push(field('Tài liệu chung', 'Chương', 3));
    return fields;
  }
  function originalOffset(value, foldedOffset) {
    let original = 0, normalized = 0;
    for (const character of value) {
      const length = fold(character).length;
      if (normalized + length > foldedOffset) return original;
      original += character.length; normalized += length;
    }
    return original;
  }
  const highSurrogate = code => code >= 0xd800 && code <= 0xdbff;
  const lowSurrogate = code => code >= 0xdc00 && code <= 0xdfff;
  function excerpt(value, terms) {
    const plain = value.replace(/\s+/gu, ' ').trim();
    if (plain.length <= MAX_EXCERPT) return plain;
    const normalized = fold(plain);
    const indices = terms.map(term => normalized.indexOf(term)).filter(index => index >= 0);
    const match = indices.length ? originalOffset(plain, Math.min(...indices)) : 0;
    let start = Math.max(0, match - 60);
    if (start > 0 && lowSurrogate(plain.charCodeAt(start)) && highSurrogate(plain.charCodeAt(start - 1))) start++;
    const leading = start > 0 ? '…' : '';
    let end = Math.min(plain.length, start + MAX_EXCERPT - leading.length);
    if (end < plain.length) end--;
    if (end > start && highSurrogate(plain.charCodeAt(end - 1)) && lowSurrogate(plain.charCodeAt(end))) end--;
    return leading + plain.slice(start, end).trim() + (end < plain.length ? '…' : '');
  }
  function search(library, input = {}) {
    const options = checkedOptions(library, input), rows = [];
    const counts = { question: 0, material: 0, total: 0 };
    const subjects = new Map(library.subjects.map((subject, index) => [subject.id, {
      subject, index, chapters: new Map(subject.chapters.map(chapter => [chapter.id, chapter]))
    }]));
    function visit(entity, kind, sourceIndex) {
      if (options.subjectId && entity.subjectId !== options.subjectId) return;
      if (options.chapter && (options.chapter === 'general' ? kind !== 'material' || entity.chapter !== null : entity.chapter !== Number(options.chapter))) return;
      const context = subjects.get(entity.subjectId), chapter = context.chapters.get(entity.chapter);
      const fields = fieldsFor(entity, kind, context.subject, chapter);
      // Count each distinct word in its strongest matching tier. One prompt/title
      // match outranks any number of topic/tag matches, then body/source, then labels.
      const relevance = [0, 0, 0, 0];
      for (const term of options.terms) {
        let best = 4;
        for (const entry of fields) if (entry.folded.includes(term)) best = Math.min(best, entry.tier);
        if (best === 4) return;
        relevance[best]++;
      }
      counts[kind]++; counts.total++;
      if (options.kind !== 'all' && options.kind !== kind) return;
      rows.push({ entity, kind, context, chapter, fields, relevance, sourceIndex });
    }
    library.questions.forEach((question, index) => visit(question, 'question', index));
    (library.materials || []).forEach((material, index) => visit(material, 'material', index));
    // Ties follow subjects[] order, then questions[] order followed by materials[]
    // order within each subject. Never depend on locale, timestamps, or array.sort stability.
    rows.sort((a, b) => {
      for (let tier = 0; tier < 4; tier++) if (a.relevance[tier] !== b.relevance[tier]) return b.relevance[tier] - a.relevance[tier];
      return a.context.index - b.context.index || (a.kind === b.kind ? a.sourceIndex - b.sourceIndex : a.kind === 'question' ? -1 : 1);
    });
    const total = rows.length, pages = Math.max(1, Math.ceil(total / PAGE_SIZE)), page = Math.min(pages, options.page);
    const items = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(row => {
      const matching = options.terms.length ? row.fields.filter(entry => options.terms.some(term => entry.folded.includes(term))) : [];
      const fallback = row.kind === 'question' ? row.entity.question : row.entity.content;
      return {
        kind: row.kind, id: row.entity.id, subjectId: row.entity.subjectId, subjectName: row.context.subject.name,
        chapter: row.entity.chapter, chapterTitle: row.chapter ? row.chapter.title : 'Tài liệu chung',
        title: row.kind === 'question' ? row.entity.question : row.entity.title,
        excerpt: excerpt(matching.length ? matching[0].value : fallback, options.terms),
        matchedFields: [...new Set(matching.map(entry => entry.label))]
      };
    });
    return { query: options.query, subjectId: options.subjectId, kind: options.kind, chapter: options.chapter, page, pages, pageSize: PAGE_SIZE, total, counts, items };
  }
  const api = { search };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.StudyLibrarySearch = api;
})(globalThis);
