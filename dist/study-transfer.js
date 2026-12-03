(function (root) {
  'use strict';
  const L = typeof module !== 'undefined' && module.exports ? require('./library') : root.StudyLibrary;
  const MAX_BYTES = 5 * 1024 * 1024, MAX_ROWS = 2000;
  const REQUIRED = ['question', 'A', 'B', 'C', 'D', 'answer'];
  const COLUMNS = ['chapter', ...REQUIRED, 'explanation', 'source', 'topic', 'level', '__tram_format'];
  const SAFE_MARKER = 'safe-v1';
  const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const clone = value => L.clone(value);
  const normalized = value => value.normalize('NFC').replace(/\s+/gu, ' ').trim();
  const safeId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value) && !['__proto__', 'constructor', 'prototype'].includes(value);
  const dangerous = value => /^\s*[=+\-@']/u.test(value);

  function byteLength(value) {
    let bytes = 0;
    for (const char of value) {
      const code = char.codePointAt(0);
      bytes += code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4;
      if (bytes > MAX_BYTES) break;
    }
    return bytes;
  }
  function boundedText(value) {
    if (typeof value !== 'string') throw new Error('Nội dung nhập cần là văn bản CSV hoặc TSV.');
    if (value.length > MAX_BYTES || byteLength(value) > MAX_BYTES) throw new Error('Tệp nhập có kích thước tối đa 5 MiB.');
    if (value.includes('\0')) throw new Error('Nội dung nhập chứa ký tự NUL không hợp lệ.');
    return value.charCodeAt(0) === 0xfeff ? value.slice(1) : value;
  }
  function checked(library, subjectId) {
    L.validate(library);
    const subject = library.subjects.find(item => item.id === subjectId);
    if (!subject) throw new Error('Môn học không còn tồn tại.');
    return subject;
  }
  function delimiterValue(value, auto = false) {
    const names = { comma: ',', semicolon: ';', tab: '\t' };
    const delimiter = Object.hasOwn(names, value) ? names[value] : value;
    if (auto && delimiter === 'auto') return delimiter;
    if (![',', ';', '\t'].includes(delimiter)) throw new Error('Dấu phân cách cần là dấu phẩy, chấm phẩy hoặc tab.');
    return delimiter;
  }

  // Strict RFC 4180 quoting; line numbers refer to the physical start of each record.
  function parse(text, delimiter, firstOnly = false) {
    const records = [];
    let fields = [], field = '', state = 'start', line = 1, startLine = 1, touched = false;
    function finishField() {
      if (fields.length >= 64) throw new Error('Dòng ' + startLine + ': có quá nhiều cột (tối đa 64).');
      fields.push(field); field = ''; state = 'start';
    }
    function finishRecord() {
      finishField();
      if (!(fields.length === 1 && !fields[0].trim())) {
        records.push({ line: startLine, fields });
        if (records.length > MAX_ROWS + 1) throw new Error('Một lần nhập có tối đa 2000 dòng câu hỏi.');
      }
      fields = []; touched = false;
    }
    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      if (state === 'quoted') {
        if (char === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else state = 'closed';
        } else {
          field += char;
          if (char === '\r') { if (text[i + 1] === '\n') { field += '\n'; i++; } line++; }
          else if (char === '\n') line++;
        }
        continue;
      }
      if (char === delimiter) { finishField(); touched = true; continue; }
      if (char === '\r' || char === '\n') {
        finishRecord();
        if (firstOnly && records.length) return records;
        if (char === '\r' && text[i + 1] === '\n') i++;
        line++; startLine = line;
        continue;
      }
      if (state === 'closed') throw new Error('Dòng ' + line + ': có ký tự sau dấu nháy đóng.');
      if (char === '"') {
        if (state !== 'start') throw new Error('Dòng ' + line + ': dấu nháy phải bắt đầu một ô.');
        state = 'quoted'; touched = true;
      } else { field += char; state = 'plain'; touched = true; }
    }
    if (state === 'quoted') throw new Error('Dòng ' + startLine + ': ô có dấu nháy chưa được đóng.');
    if (touched || fields.length || field) finishRecord();
    return records;
  }
  function canonicalHeader(value) {
    const key = value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().trim().replace(/[\s_-]+/gu, '');
    const aliases = {
      chapter: 'chapter', chuong: 'chapter', bai: 'chapter',
      question: 'question', noidung: 'question', cauhoi: 'question',
      a: 'A', b: 'B', c: 'C', d: 'D',
      optiona: 'A', optionb: 'B', optionc: 'C', optiond: 'D',
      luachona: 'A', luachonb: 'B', luachonc: 'C', luachond: 'D',
      answer: 'answer', dapan: 'answer', dapandung: 'answer',
      explanation: 'explanation', giaithich: 'explanation',
      source: 'source', nguon: 'source', topic: 'topic', chude: 'topic',
      level: 'level', mucdo: 'level', dokho: 'level', tramformat: '__tram_format'
    };
    return Object.hasOwn(aliases, key) ? aliases[key] : null;
  }
  function chooseDelimiter(text, input) {
    const selected = delimiterValue(input, true);
    if (selected !== 'auto') return selected;
    let best = null, bestScore = -1, firstError;
    for (const delimiter of [',', ';', '\t']) {
      try {
        const header = parse(text, delimiter, true)[0];
        const columns = header ? header.fields.map(canonicalHeader) : [];
        const score = REQUIRED.filter(name => columns.includes(name)).length;
        if (score > bestScore) { best = delimiter; bestScore = score; }
      } catch (error) { if (!firstError) firstError = error; }
    }
    if (best === null && firstError) throw firstError;
    return best || ',';
  }
  function headerColumns(record) {
    if (!record) throw new Error('Tệp nhập chưa có dòng tiêu đề.');
    const columns = record.fields.map(canonicalHeader);
    if (columns.some(name => !name)) throw new Error('Tiêu đề có cột không được hỗ trợ. Hãy dùng mẫu CSV của Trạm ôn tập.');
    if (new Set(columns).size !== columns.length) throw new Error('Dòng tiêu đề có cột bị trùng.');
    const missing = REQUIRED.filter(name => !columns.includes(name));
    if (missing.length) throw new Error('Dòng tiêu đề thiếu cột bắt buộc: ' + missing.join(', ') + '.');
    return columns;
  }
  function decodeSafe(value, marked) {
    return marked && value.startsWith("'") && dangerous(value.slice(1)) ? value.slice(1) : value;
  }
  function duplicateKey(question) {
    return JSON.stringify([question.chapter, normalized(question.question), question.options.map(normalized).sort(), normalized(question.options[question.answer])]);
  }
  function questionRow(record, columns, subject, defaultChapter) {
    const errors = [], values = Object.create(null);
    if (record.fields.length !== columns.length) return { line: record.line, status: 'invalid', question: null, errors: ['Số ô không khớp dòng tiêu đề (' + record.fields.length + '/' + columns.length + ').'] };
    columns.forEach((name, index) => { values[name] = record.fields[index]; });
    const marked = values.__tram_format === SAFE_MARKER;
    for (const name of ['question', 'A', 'B', 'C', 'D', 'explanation', 'source', 'topic', 'level']) {
      if (Object.hasOwn(values, name)) values[name] = decodeSafe(values[name], marked);
    }
    const rawChapter = (values.chapter || '').trim();
    const chapter = rawChapter === '' ? defaultChapter : /^\d+$/.test(rawChapter) ? Number(rawChapter) : NaN;
    if (!Number.isInteger(chapter) || chapter < 1 || !subject.chapters.some(item => item.id === chapter)) errors.push('chapter cần là mã chương đang tồn tại trong môn này.');
    const question = { subjectId: subject.id, chapter, question: values.question, options: ['A', 'B', 'C', 'D'].map(name => values[name]) };
    for (const [name, max, required] of [['question', 10000, true], ['A', 4000, true], ['B', 4000, true], ['C', 4000, true], ['D', 4000, true], ['explanation', 10000, false], ['source', 2000, false], ['topic', 200, false]]) {
      if (!Object.hasOwn(values, name)) continue;
      if (required && !values[name].trim()) errors.push(name + ' không được để trống.');
      if (values[name].length > max) errors.push(name + ' có tối đa ' + max + ' ký tự.');
    }
    if (new Set(question.options.map(normalized)).size !== 4) errors.push('A, B, C, D cần là bốn lựa chọn khác nhau.');
    const answer = values.answer.trim().toUpperCase();
    if (!/^[A-D1-4]$/.test(answer)) errors.push('answer chỉ nhận A, B, C, D hoặc 1, 2, 3, 4.');
    question.answer = /^[1-4]$/.test(answer) ? Number(answer) - 1 : 'ABCD'.indexOf(answer);
    for (const name of ['explanation', 'source', 'topic']) if (values[name] !== undefined && values[name] !== '') question[name] = values[name];
    question.level = (values.level || '').trim() || 'Cơ bản';
    if (!['Cơ bản', 'Vận dụng'].includes(question.level)) errors.push('level chỉ nhận Cơ bản hoặc Vận dụng.');
    return { line: record.line, status: errors.length ? 'invalid' : 'ready', question: errors.length ? null : question, errors };
  }
  function analyzeQuestions(library, { subjectId, text, delimiter = 'auto', defaultChapter = null, skipDuplicates = true, allowPartial = false } = {}) {
    const subject = checked(library, subjectId), source = boundedText(text);
    if (typeof skipDuplicates !== 'boolean' || typeof allowPartial !== 'boolean') throw new Error('Tùy chọn bỏ trùng và nhập một phần cần là đúng hoặc sai.');
    if (defaultChapter !== null && (!Number.isInteger(defaultChapter) || !subject.chapters.some(item => item.id === defaultChapter))) throw new Error('Chương mặc định không còn tồn tại trong môn này.');
    const selected = chooseDelimiter(source, delimiter), records = parse(source, selected), columns = headerColumns(records.shift());
    const seen = new Set(library.questions.filter(question => question.subjectId === subject.id).map(duplicateKey));
    const counts = { total: records.length, ready: 0, duplicates: 0, invalid: 0 };
    const rows = records.map(record => {
      const row = questionRow(record, columns, subject, defaultChapter);
      if (row.status === 'invalid') { counts.invalid++; return row; }
      const key = duplicateKey(row.question);
      if (seen.has(key)) { row.status = 'duplicate'; counts.duplicates++; }
      seen.add(key);
      // ready is the eligible import count; duplicate status remains visible even when allowed.
      if (row.status === 'ready' || !skipDuplicates) counts.ready++;
      return row;
    });
    return { delimiter: selected, columns, rows, counts, canImport: counts.ready > 0 && (counts.invalid === 0 || allowPartial) };
  }
  function allIds(library) {
    return new Set([...library.subjects, ...library.questions, ...library.exams, ...(library.materials || [])].map(item => item.id));
  }
  function defaultId(kind) {
    let crypto = root.crypto;
    if (!crypto && typeof module !== 'undefined' && module.exports) crypto = require('node:crypto');
    if (typeof crypto?.randomUUID === 'function') return kind + '-' + crypto.randomUUID();
    if (typeof crypto?.getRandomValues !== 'function') throw new Error('Trình duyệt chưa hỗ trợ tạo mã an toàn.');
    const bytes = new Uint8Array(16); crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128;
    return kind + '-' + Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  }
  function idAllocator(used, idFactory) {
    if (idFactory !== undefined && typeof idFactory !== 'function') throw new Error('Bộ tạo mã không hợp lệ.');
    return kind => {
      for (let attempt = 0; attempt < 32; attempt++) {
        const candidate = (idFactory || defaultId)(kind);
        if (safeId(candidate) && !used.has(candidate)) { used.add(candidate); return candidate; }
      }
      throw new Error('Chưa tạo được mã riêng sau 32 lần thử. Hãy thử lại.');
    };
  }
  function importQuestions(library, options, { idFactory } = {}) {
    const report = analyzeQuestions(library, options);
    if (!report.canImport) {
      const error = new Error(report.counts.invalid && !options?.allowPartial ? 'Có dòng không hợp lệ. Hãy sửa lỗi hoặc cho phép chỉ nhập dòng hợp lệ.' : 'Không có câu hỏi hợp lệ mới để nhập.');
      error.report = report; throw error;
    }
    const next = clone(library), allocate = idAllocator(allIds(library), idFactory), skipDuplicates = options?.skipDuplicates !== false;
    const eligible = report.rows.filter(row => row.status === 'ready' || row.status === 'duplicate' && !skipDuplicates);
    for (const row of eligible) next.questions.push({ id: allocate('question'), ...clone(row.question) });
    L.validate(next);
    return { library: next, added: eligible.length, skipped: report.counts.total - eligible.length, report };
  }
  function csvCell(value, delimiter, safe = false) {
    let result = String(value ?? '');
    if (safe && dangerous(result)) result = "'" + result;
    return result.includes(delimiter) || /["\r\n]/.test(result) ? '"' + result.replace(/"/g, '""') + '"' : result;
  }
  function csvRows(rows, delimiter) {
    return '\ufeff' + rows.map((row, index) => row.map((value, column) => csvCell(value, delimiter, index > 0 && column !== 0 && column !== 6 && column !== COLUMNS.length - 1)).join(delimiter)).join('\r\n') + '\r\n';
  }
  function exportQuestions(library, { subjectId, chapter = null, questionIds } = {}) {
    const subject = checked(library, subjectId);
    if (chapter !== null && (!Number.isInteger(chapter) || !subject.chapters.some(item => item.id === chapter))) throw new Error('Chương cần xuất không còn tồn tại trong môn này.');
    let selected = null;
    if (questionIds !== undefined) {
      if (!Array.isArray(questionIds) || !questionIds.length || questionIds.length > MAX_ROWS || Array.from(questionIds).some(id => typeof id !== 'string') || new Set(questionIds).size !== questionIds.length) throw new Error('Hãy chọn từ 1 đến 2000 câu hỏi khác nhau để xuất.');
      selected = new Set(questionIds);
      const allowed = new Set(library.questions.filter(question => question.subjectId === subjectId && (chapter === null || question.chapter === chapter)).map(question => question.id));
      if (questionIds.some(id => !allowed.has(id))) throw new Error('Có câu đã chọn không còn trong môn hoặc chương cần xuất. Hãy chọn lại.');
    }
    const questions = library.questions.filter(question => question.subjectId === subjectId && (chapter === null || question.chapter === chapter) && (selected === null || selected.has(question.id)));
    if (questions.length > MAX_ROWS) throw new Error('Một lần xuất có tối đa 2000 câu hỏi. Hãy chọn một chương.');
    const rows = questions.map(question => [question.chapter, question.question, ...question.options, 'ABCD'[question.answer], question.explanation || '', question.source || '', question.topic || '', question.level || 'Cơ bản', SAFE_MARKER]);
    const result = csvRows([COLUMNS, ...rows], ','); boundedText(result); return result;
  }
  function questionTemplate({ delimiter = ',', chapter = 1 } = {}) {
    const selected = delimiterValue(delimiter);
    if (!Number.isInteger(chapter) || chapter < 1) throw new Error('Mã chương trong mẫu cần là số nguyên dương.');
    return csvRows([COLUMNS, [chapter, 'Thủ đô của Việt Nam là thành phố nào?', 'Hà Nội', 'Huế', 'Đà Nẵng', 'Cần Thơ', 'A', 'Hà Nội là thủ đô của Việt Nam.', '', 'Địa lý', 'Cơ bản', SAFE_MARKER]], selected);
  }

  function pick(value, keys) {
    if (!object(value)) throw new Error('Thành phần trong gói môn học không hợp lệ.');
    const result = {};
    for (const key of keys) if (Object.hasOwn(value, key) && value[key] !== undefined) result[key] = clone(value[key]);
    return result;
  }
  function cleanSubject(subject) {
    const result = pick(subject, ['id', 'name', 'code', 'description', 'chapters']);
    if (!Array.isArray(subject.chapters)) throw new Error('Môn học cần danh sách chương.');
    result.chapters = subject.chapters.map(chapter => pick(chapter, ['id', 'title', 'short', 'detail', 'color']));
    return result;
  }
  const cleanQuestion = question => pick(question, ['id', 'subjectId', 'chapter', 'question', 'options', 'answer', 'explanation', 'source', 'topic', 'level']);
  function cleanExam(exam) {
    const result = pick(exam, ['id', 'subjectId', 'name', 'description', 'durationMinutes', 'chapterCounts', 'seed', 'presetNumber']);
    if (!Array.isArray(exam.chapterCounts)) throw new Error('Đề thi cần cấu trúc câu hỏi.');
    result.chapterCounts = exam.chapterCounts.map(allocation => pick(allocation, ['chapterId', 'count']));
    return result;
  }
  const cleanMaterial = material => pick(material, ['id', 'subjectId', 'chapter', 'title', 'content', 'tags', 'createdAt', 'updatedAt']);
  function hasNul(value) {
    if (typeof value === 'string') return value.includes('\0');
    return value !== null && typeof value === 'object' && Object.values(value).some(hasNul);
  }
  function packLibrary(pack) {
    let json;
    try { json = JSON.stringify(pack); } catch (_) { throw new Error('Gói môn học cần là dữ liệu JSON hợp lệ.'); }
    if (typeof json !== 'string' || json.length > MAX_BYTES || byteLength(json) > MAX_BYTES) throw new Error('Gói môn học có kích thước tối đa 5 MiB.');
    if (!object(pack) || pack.format !== 'tram-on-tap-course' || pack.version !== 1) throw new Error('Gói môn học cần định dạng tram-on-tap-course, phiên bản 1.');
    if (Object.keys(pack).some(key => !['format', 'version', 'subject', 'questions', 'exams', 'materials'].includes(key))) throw new Error('Gói môn học chỉ chứa nội dung của một môn, không chứa dữ liệu học cá nhân.');
    if (!Array.isArray(pack.questions) || !Array.isArray(pack.exams) || !Array.isArray(pack.materials) || !object(pack.subject) || !Array.isArray(pack.subject.chapters)) throw new Error('Gói môn học cần môn học, câu hỏi, đề thi và tài liệu.');
    if (pack.questions.length > MAX_ROWS || pack.exams.length > MAX_ROWS || pack.subject.chapters.length > MAX_ROWS) throw new Error('Gói môn học có tối đa 2000 câu hỏi, đề thi hoặc chương.');
    if (pack.materials.length > 1000) throw new Error('Gói môn học có tối đa 1000 tài liệu lý thuyết.');
    const data = { version: 2, subjects: [cleanSubject(pack.subject)], questions: pack.questions.map(cleanQuestion), exams: pack.exams.map(cleanExam), materials: pack.materials.map(cleanMaterial) };
    L.validate(data);
    if (hasNul(data)) throw new Error('Gói môn học chứa ký tự NUL không hợp lệ.');
    return data;
  }
  function courseCounts(data) { return { chapters: data.subjects[0].chapters.length, questions: data.questions.length, exams: data.exams.length, materials: data.materials.length }; }
  function exportCourse(library, subjectId) {
    const subject = checked(library, subjectId);
    const pack = { format: 'tram-on-tap-course', version: 1, subject: cleanSubject(subject), questions: library.questions.filter(item => item.subjectId === subjectId).map(cleanQuestion), exams: library.exams.filter(item => item.subjectId === subjectId).map(cleanExam), materials: (library.materials || []).filter(item => item.subjectId === subjectId).map(cleanMaterial) };
    packLibrary(pack); return pack;
  }
  function analyzeCourse(pack) {
    const data = packLibrary(pack);
    return { subjectName: data.subjects[0].name, ...courseCounts(data) };
  }
  function importCourse(library, pack, { idFactory } = {}) {
    L.validate(library);
    const data = packLibrary(pack), next = clone(library), used = allIds(library);
    for (const id of allIds(data)) used.add(id);
    const allocate = idAllocator(used, idFactory), subject = data.subjects[0], subjectId = allocate('subject');
    next.subjects.push({ ...subject, id: subjectId });
    for (const [key, kind] of [['questions', 'question'], ['exams', 'exam'], ['materials', 'material']]) {
      if (data[key].length && !next[key]) next[key] = [];
      for (const item of data[key]) next[key].push({ ...item, id: allocate(kind), subjectId });
    }
    L.validate(next);
    return { library: next, subjectId, counts: courseCounts(data) };
  }
  function markdownHeading(value) { return value.replace(/[\r\n]+/g, ' ').replace(/[\\`*_{}\[\]<>#]/g, '\\$&'); }
  function courseMarkdown(library, subjectId) {
    const subject = checked(library, subjectId), materials = (library.materials || []).filter(item => item.subjectId === subjectId);
    const parts = ['# Lý thuyết: ' + markdownHeading(subject.name)];
    if (!materials.length) parts.push('Chưa có tài liệu lý thuyết đã lưu.');
    const append = material => { parts.push('### ' + markdownHeading(material.title), material.content); };
    const general = materials.filter(item => item.chapter === null);
    if (general.length) { parts.push('## Tài liệu chung'); general.forEach(append); }
    for (const chapter of subject.chapters) {
      parts.push('## Chương ' + chapter.id + ': ' + markdownHeading(chapter.title));
      materials.filter(item => item.chapter === chapter.id).forEach(append);
    }
    return parts.join('\n\n') + '\n';
  }

  const api = { MAX_BYTES, MAX_ROWS, analyzeQuestions, importQuestions, exportQuestions, questionTemplate, exportCourse, analyzeCourse, importCourse, courseMarkdown };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.StudyTransfer = api;
})(globalThis);
