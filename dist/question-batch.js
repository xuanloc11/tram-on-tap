(function (root) {
  'use strict';
  const L = typeof module !== 'undefined' && module.exports ? require('./library') : root.StudyLibrary;
  const MAX_QUESTIONS = 2000, MAX_ID_ATTEMPTS = 32;
  const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const own = (value, key) => Object.hasOwn(value, key);
  const safeId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value) && !['__proto__', 'constructor', 'prototype'].includes(value);

  function checkedOptions(library, input) {
    L.validate(library);
    if (!object(input)) throw new Error('Tùy chọn thao tác câu hỏi không hợp lệ.');
    const allowed = ['subjectId', 'questionIds', 'operation', 'chapter', 'level', 'topic'];
    if (Reflect.ownKeys(input).some(key => !allowed.includes(key))) throw new Error('Có tùy chọn thao tác câu hỏi không được hỗ trợ.');
    if (!own(input, 'subjectId') || !safeId(input.subjectId)) throw new Error('Mã môn học không hợp lệ.');
    const subject = library.subjects.find(item => item.id === input.subjectId);
    if (!subject) throw new Error('Môn học không còn tồn tại.');
    if (!own(input, 'operation') || !['move', 'copy', 'update', 'delete'].includes(input.operation)) throw new Error('Thao tác chỉ nhận move, copy, update hoặc delete.');
    if (!own(input, 'questionIds') || !Array.isArray(input.questionIds) || !input.questionIds.length || input.questionIds.length > MAX_QUESTIONS) throw new Error('Hãy chọn từ 1 đến 2000 câu hỏi cho một lần thao tác.');
    const questionIds = new Set();
    for (let index = 0; index < input.questionIds.length; index++) {
      const id = input.questionIds[index];
      if (!own(input.questionIds, index) || !safeId(id)) throw new Error('Mã câu hỏi được chọn không hợp lệ.');
      if (questionIds.has(id)) throw new Error('Danh sách câu hỏi được chọn có mã bị trùng.');
      questionIds.add(id);
    }
    const selected = library.questions.filter(question => questionIds.has(question.id));
    if (selected.length !== questionIds.size || selected.some(question => question.subjectId !== subject.id)) throw new Error('Có câu hỏi được chọn không còn tồn tại hoặc không thuộc môn học này. Hãy chọn lại câu hỏi.');
    const options = { subjectId: subject.id, operation: input.operation, questionIds };
    if (input.operation === 'move' || input.operation === 'copy') {
      if (own(input, 'level') || own(input, 'topic')) throw new Error('Di chuyển và sao chép chỉ nhận chương đích, không nhận mức độ hoặc chủ đề.');
      if (!own(input, 'chapter') || !Number.isInteger(input.chapter) || input.chapter < 1 || !subject.chapters.some(chapter => chapter.id === input.chapter)) throw new Error('Chương đích cần là mã số nguyên dương của chương đang tồn tại trong môn này.');
      options.chapter = input.chapter;
    } else {
      if (own(input, 'chapter')) throw new Error('Chỉ thao tác di chuyển hoặc sao chép mới nhận chương đích.');
      if (input.operation === 'delete' && (own(input, 'level') || own(input, 'topic'))) throw new Error('Thao tác xóa không nhận mức độ hoặc chủ đề.');
      if (input.operation === 'update') {
        if (!own(input, 'level') && !own(input, 'topic')) throw new Error('Hãy chọn ít nhất một mức độ hoặc chủ đề cần cập nhật.');
        if (own(input, 'level')) {
          if (!['Cơ bản', 'Vận dụng'].includes(input.level)) throw new Error('Mức độ chỉ nhận Cơ bản hoặc Vận dụng.');
          options.level = input.level;
        }
        if (own(input, 'topic')) {
          if (typeof input.topic !== 'string' || input.topic.trim().length > 200) throw new Error('Chủ đề cần là văn bản tối đa 200 ký tự sau khi bỏ khoảng trắng ở hai đầu.');
          options.topic = input.topic.trim();
        }
      }
    }
    return { subject, selected, options };
  }
  function needsUpdate(question, options) {
    return own(options, 'level') && question.level !== options.level || own(options, 'topic') && (question.topic || '') !== options.topic;
  }
  function inspect(library, input) {
    const state = checkedOptions(library, input), { subject, selected, options } = state;
    const before = new Map(subject.chapters.map(chapter => [chapter.id, 0]));
    for (const question of library.questions) if (question.subjectId === subject.id) before.set(question.chapter, before.get(question.chapter) + 1);
    const after = new Map(before);
    let changedCount = 0;
    for (const question of selected) {
      if (options.operation === 'move' && question.chapter !== options.chapter) {
        after.set(question.chapter, after.get(question.chapter) - 1);
        after.set(options.chapter, after.get(options.chapter) + 1); changedCount++;
      } else if (options.operation === 'copy') {
        after.set(options.chapter, after.get(options.chapter) + 1); changedCount++;
      } else if (options.operation === 'delete') {
        after.set(question.chapter, after.get(question.chapter) - 1); changedCount++;
      } else if (options.operation === 'update' && needsUpdate(question, options)) changedCount++;
    }
    const chapterChanges = subject.chapters.filter(chapter => before.get(chapter.id) !== after.get(chapter.id)).map(chapter => ({ chapterId: chapter.id, title: chapter.title, before: before.get(chapter.id), after: after.get(chapter.id) }));
    const blockedExams = [];
    if (options.operation === 'move' || options.operation === 'delete') {
      for (const exam of library.exams) if (exam.subjectId === subject.id) {
        for (const allocation of exam.chapterCounts) {
          const available = after.get(allocation.chapterId);
          if (available < allocation.count) blockedExams.push({ id: exam.id, name: exam.name, chapterId: allocation.chapterId, required: allocation.count, available });
        }
      }
    }
    state.report = { operation: options.operation, selectedCount: selected.length, changedCount, chapterChanges, blockedExams, canApply: changedCount > 0 && blockedExams.length === 0 };
    return state;
  }
  function analyze(library, options) { return inspect(library, options).report; }
  function defaultId() {
    let crypto = root.crypto;
    if (!crypto && typeof module !== 'undefined' && module.exports) crypto = require('node:crypto');
    if (typeof crypto?.randomUUID === 'function') return 'question-' + crypto.randomUUID();
    if (typeof crypto?.getRandomValues !== 'function') throw new Error('Trình duyệt chưa hỗ trợ tạo mã an toàn.');
    const bytes = new Uint8Array(16); crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128;
    return 'question-' + Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  }
  function idAllocator(library, idFactory) {
    if (idFactory !== undefined && typeof idFactory !== 'function') throw new Error('Bộ tạo mã câu hỏi không hợp lệ.');
    const used = new Set([...library.subjects, ...library.questions, ...library.exams, ...(library.materials || [])].map(item => item.id));
    return () => {
      for (let attempt = 0; attempt < MAX_ID_ATTEMPTS; attempt++) {
        const candidate = idFactory ? idFactory('question') : defaultId();
        if (safeId(candidate) && !used.has(candidate)) { used.add(candidate); return candidate; }
      }
      throw new Error('Chưa tạo được mã câu hỏi riêng sau 32 lần thử. Hãy thử lại.');
    };
  }
  function apply(library, input, { idFactory } = {}) {
    const { options, selected, report } = inspect(library, input);
    if (!report.canApply) {
      const names = [...new Set(report.blockedExams.map(exam => '“' + exam.name + '”'))].join(', ');
      const error = new Error(names ? 'Không thể thao tác vì các đề thi sẽ thiếu câu hỏi: ' + names + '. Hãy chỉnh cấu trúc đề trước.' : 'Không có câu hỏi nào cần thay đổi theo lựa chọn hiện tại.');
      error.report = report; throw error;
    }
    if (idFactory !== undefined && typeof idFactory !== 'function') throw new Error('Bộ tạo mã câu hỏi không hợp lệ.');
    const next = L.clone(library);
    if (options.operation === 'copy') {
      const allocate = idAllocator(library, idFactory);
      for (const question of selected) next.questions.push({ ...L.clone(question), id: allocate(), chapter: options.chapter });
    } else if (options.operation === 'delete') next.questions = next.questions.filter(question => !options.questionIds.has(question.id));
    else {
      for (const question of next.questions) if (options.questionIds.has(question.id)) {
        if (options.operation === 'move') question.chapter = options.chapter;
        else {
          if (own(options, 'level')) question.level = options.level;
          if (own(options, 'topic')) {
            if (options.topic === '') delete question.topic;
            else question.topic = options.topic;
          }
        }
      }
    }
    L.validate(next);
    return { library: next, report };
  }
  const api = { analyze, apply };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.StudyQuestionBatch = api;
})(globalThis);
