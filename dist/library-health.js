(function (root) {
  'use strict';
  const L = typeof module !== 'undefined' && module.exports ? require('./library') : root.StudyLibrary;
  const TYPES = ['missing_explanation', 'missing_source', 'missing_topic', 'duplicate_question', 'chapter_without_questions', 'chapter_without_materials'];
  const MISSING = [
    ['explanation', 'Cân nhắc bổ sung giải thích', 'Câu hỏi chưa có giải thích. Bạn có thể thêm lý do cho đáp án để người học đối chiếu.'],
    ['source', 'Cân nhắc bổ sung nguồn tham chiếu', 'Câu hỏi chưa có nguồn tham chiếu. Bạn có thể ghi tài liệu hoặc xuất xứ để tiện kiểm chứng.'],
    ['topic', 'Cân nhắc bổ sung chủ đề', 'Câu hỏi chưa có chủ đề. Bạn có thể thêm nhãn kiến thức để tiện biên soạn và tìm lại.']
  ];
  function plainObject(value) {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
    const prototype = Object.getPrototypeOf(value);
    if (prototype === null) return true;
    const constructor = Object.getOwnPropertyDescriptor(prototype, 'constructor');
    // Accept ordinary options from another realm, but not class instances or inherited filters.
    return Object.getPrototypeOf(prototype) === null && typeof constructor?.value === 'function' &&
      Function.prototype.toString.call(constructor.value) === Function.prototype.toString.call(Object);
  }
  function checkedSubject(library, options) {
    L.validate(library);
    if (!plainObject(options)) throw new Error('Bộ lọc kiểm tra thư viện không hợp lệ.');
    if (Reflect.ownKeys(options).some(key => key !== 'subjectId')) throw new Error('Có bộ lọc kiểm tra thư viện không được hỗ trợ.');
    const subjectId = Object.hasOwn(options, 'subjectId') ? options.subjectId : '';
    if (typeof subjectId !== 'string' || subjectId.length > 100) throw new Error('Mã môn học kiểm tra không hợp lệ.');
    if (subjectId !== '' && !library.subjects.some(subject => subject.id === subjectId)) throw new Error('Môn học kiểm tra không còn tồn tại.');
    return subjectId;
  }
  const normalized = value => value.normalize('NFC').replace(/\s+/gu, ' ').trim();
  function duplicateKey(question) {
    // Keep exactly the case-sensitive NFC/whitespace rule used by StudyTransfer.
    return JSON.stringify([question.chapter, normalized(question.question), question.options.map(normalized).sort(), normalized(question.options[question.answer])]);
  }
  function excerpt(value) {
    const plain = value.replace(/\s+/gu, ' ').trim();
    if (plain.length <= 240) return plain;
    let end = 239;
    const previous = plain.charCodeAt(end - 1), next = plain.charCodeAt(end);
    if (previous >= 0xd800 && previous <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) end--;
    return plain.slice(0, end).trimEnd() + '…';
  }
  function inspect(library, options = {}) {
    const subjectId = checkedSubject(library, options);
    const contexts = new Map(library.subjects.filter(subject => !subjectId || subject.id === subjectId).map(subject => [subject.id, {
      subject, questions: [], materials: 0,
      chapters: new Map(subject.chapters.map(chapter => [chapter.id, { chapter, questions: 0, materials: 0 }]))
    }]));
    for (const question of library.questions) {
      const context = contexts.get(question.subjectId);
      if (context) { context.questions.push(question); context.chapters.get(question.chapter).questions++; }
    }
    for (const material of library.materials || []) {
      const context = contexts.get(material.subjectId);
      if (context) {
        context.materials++;
        if (material.chapter !== null) context.chapters.get(material.chapter).materials++;
      }
    }
    const counts = Object.fromEntries(TYPES.map(type => [type, 0])), issues = [], subjects = [], affected = new Set();
    const totals = { subjects: contexts.size, chapters: 0, questions: 0, materials: 0, issues: 0, affectedQuestions: 0, duplicateGroups: 0 };
    function add(type, context, chapter, questions, title, description, content) {
      const questionIds = questions.map(question => question.id);
      issues.push({
        id: type + ':' + context.subject.id + ':' + (questionIds[0] || chapter.id), type,
        subjectId: context.subject.id, subjectName: context.subject.name,
        chapter: chapter.id, chapterTitle: chapter.title, questionIds, title, description, excerpt: excerpt(content)
      });
      counts[type]++;
      for (const id of questionIds) affected.add(id);
    }
    for (const context of contexts.values()) {
      const firstIssue = issues.length, duplicates = new Map();
      for (const question of context.questions) {
        const chapter = context.chapters.get(question.chapter).chapter;
        MISSING.forEach(([field, title, description], index) => {
          if (!question[field]?.trim()) add(TYPES[index], context, chapter, [question], title, description, question.question);
        });
        const key = duplicateKey(question);
        if (!duplicates.has(key)) duplicates.set(key, []);
        duplicates.get(key).push(question);
      }
      for (const group of duplicates.values()) if (group.length > 1) {
        add('duplicate_question', context, context.chapters.get(group[0].chapter).chapter, group,
          'Rà soát nhóm ' + group.length + ' câu hỏi trùng nội dung',
          'Các câu hỏi có cùng nội dung, lựa chọn và đáp án đúng sau khi chuẩn hóa Unicode và khoảng trắng. Hãy cân nhắc mục đích biên soạn trước khi thay đổi.', group[0].question);
      }
      for (const row of context.chapters.values()) {
        if (!row.questions) add('chapter_without_questions', context, row.chapter, [], 'Cân nhắc thêm câu hỏi cho chương',
          'Chương chưa có câu hỏi trong thư viện. Bạn có thể bổ sung câu hỏi nếu phù hợp với nội dung môn học.', row.chapter.title);
        if (!row.materials) add('chapter_without_materials', context, row.chapter, [], 'Cân nhắc thêm lý thuyết cho chương',
          'Chương chưa có bài lý thuyết được lưu và gắn trực tiếp. Lý thuyết chung của môn không được tính là tài liệu cho riêng chương.', row.chapter.title);
      }
      const subject = { id: context.subject.id, name: context.subject.name, chapters: context.chapters.size, questions: context.questions.length, materials: context.materials, issues: issues.length - firstIssue };
      subjects.push(subject);
      totals.chapters += subject.chapters; totals.questions += subject.questions; totals.materials += subject.materials;
    }
    totals.issues = issues.length; totals.affectedQuestions = affected.size; totals.duplicateGroups = counts.duplicate_question;
    return { subjectId, totals, counts, subjects, issues };
  }
  const api = { inspect };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.StudyLibraryHealth = api;
})(globalThis);
