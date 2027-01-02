// The Worker and both web views share these KST calendar and reporting rules.
import { MAX_ANSWER, extraReasons, gradeQuestion, isBlank, planExtras, publicBook } from './workbook.mjs';
import { answersFromReads, sameAnswer } from './sheet.mjs';
import { isTask, missedWords, studentTask, taskAction } from './tasks.mjs';

const DAY = 86_400_000;
const WEEK = 7;
export const uid = () => crypto.randomUUID();

export function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}
function objectParticle(noun) {
  const code = noun.charCodeAt(noun.length - 1) - 0xac00;
  return code >= 0 && code < 11172 && code % 28 !== 0 ? '을' : '를';
}
export function required(value, label, limit = 120) {
  const result = String(value ?? '').trim();
  if (!result || result.length > limit) fail(label + objectParticle(label) + ' 확인해 주세요.');
  return result;
}
function optional(value, limit = 3000) {
  const result = String(value ?? '').trim();
  if (result.length > limit) fail('입력한 내용이 너무 깁니다.');
  return result;
}
export function lookup(rows, id, label) {
  const row = rows.find(item => item.id === id);
  if (!row) fail(label + objectParticle(label) + ' 찾을 수 없습니다.', 404);
  return row;
}
export function upsert(rows, row) {
  const index = rows.findIndex(item => item.id === row.id);
  if (index === -1) rows.push(row);
  else rows[index] = row;
  return row;
}
export function normalizePhone(value) {
  const phone = String(value ?? '').trim().replace(/[\s().-]/g, '').replace(/^\+82(?:0)?/, '0');
  if (!/^01[016789]\d{7,8}$/.test(phone)) fail('휴대폰 번호를 확인해 주세요.');
  return phone;
}
function dayNumber(date) {
  return Date.parse(date + 'T00:00:00Z') / DAY;
}
function dateText(n) {
  return new Date(n * DAY).toISOString().slice(0,10);
}
function validDate(value) {
  const d = String(value ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !Number.isFinite(dayNumber(d)) || dateText(dayNumber(d)) !== d) fail('날짜를 확인해 주세요.');
  return d;
}
function validTime(value) {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) fail('시간을 확인해 주세요.');
  return value;
}
function validDateTime(value) {
  const [d, t, extra] = String(value ?? '').split('T');
  if (extra !== undefined) fail('날짜와 시간을 확인해 주세요.');
  return validDate(d) + 'T' + validTime(t);
}
export function instant(now) {
  if (typeof now === 'string' && /^\d{4}-\d{2}-\d{2}(?:T\d\d:\d\d(?::\d\d(?:\.\d+)?)?)?$/.test(now)) {
    return Date.parse((now.length === 10 ? now + 'T00:00' : now) + '+09:00');
  }
  return new Date(now).getTime();
}
export function kstDateTime(now = Date.now()) {
  return new Date(instant(now) + 9 * 3_600_000).toISOString().slice(0,16);
}
export function emptyState() {
  return { students: [], lessons: [], assignments: [], records: [], slots: [], bookings: [] };
}
export function appliesTo(entity, student) {
  if (!student) return false;
  if (entity.targetType === 'student') return entity.targetId === student.id;
  if (entity.targetType !== 'class') return false;
  return Array.isArray(entity.studentIds) ? entity.studentIds.includes(student.id) : entity.targetId === student.className;
}
export function belongsToAssignment(state, assignment, student) {
  if (assignment.deletedAt) return false;
  return appliesTo(assignment, student) || Boolean(student && state.records.some(r => r.assignmentId === assignment.id && r.studentId === student.id));
}
function target(state, input) {
  const targetId = required(input.targetId, '대상', 100);
  if (input.targetType === 'student') lookup(state.students, targetId, '학생');
  else if (input.targetType !== 'class') fail('반 또는 학생을 선택해 주세요.');
  return { targetType: input.targetType, targetId };
}
function withPeriod(input) {
  const date = validDate(input.date), start = validTime(input.start), end = validTime(input.end);
  if (end <= start) fail('종료 시간은 시작 시간보다 늦어야 합니다.');
  return { date, start, end, place: required(input.place, '장소') };
}
// 월요일이 0, 일요일이 6이다.
export const WEEKDAYS = ['월','화','수','목','금','토','일'];
export function weekdayIndex(date) {
  return (dayNumber(date) + 3) % WEEK;
}
export function firstOnWeekday(date, weekday) {
  return dateText(dayNumber(date) + (weekday - weekdayIndex(date) + WEEK) % WEEK);
}
/** 지금 운영하는 매주 반 수업을 반별로 묶는다. schedule 예: '화·목 09:00–12:00' */
export function regularClasses(state,now = Date.now()) {
  const today = kstDateTime(now).slice(0,10), groups = new Map();
  for (const l of state.lessons) {
    if (!l.weekly || l.targetType !== 'class' || (l.until && l.until < today)) continue;
    groups.set(l.targetId,[...(groups.get(l.targetId) || []),l]);
  }
  return [...groups].map(([name,rows]) => {
    const lessons = rows.sort((a,b) => weekdayIndex(a.date) - weekdayIndex(b.date) || a.start.localeCompare(b.start)), times = new Map();
    for (const l of lessons) {
      const time = l.start + '–' + l.end;
      times.set(time,[...(times.get(time) || []),WEEKDAYS[weekdayIndex(l.date)]]);
    }
    return { name, lessons, signup:lessons.some(l => l.signup), starts:lessons.map(l => l.date).sort()[0],
      schedule:[...times].map(([time,days]) => days.join('·') + ' ' + time).join(', '), places:[...new Set(lessons.map(l => l.place))] };
  }).sort((a,b) => a.starts.localeCompare(b.starts) || a.name.localeCompare(b.name,'ko'));
}
function inSeries(lesson, date) {
  if (date < lesson.date || (lesson.until && date > lesson.until)) return false;
  return lesson.weekly ? (dayNumber(date) - dayNumber(lesson.date)) % WEEK === 0 : lesson.date === date;
}
function occurrence(lesson, originalDate) {
  const override = lesson.overrides?.[originalDate] || {};
  return {
    lessonId: lesson.id, title: lesson.title, targetType: lesson.targetType, targetId: lesson.targetId,
    originalDate, date: override.date || originalDate, start: override.start || lesson.start,
    end: override.end || lesson.end, place: override.place || lesson.place, cancelled: Boolean(override.cancelled),
  };
}
function startingDay(first, lower, weekly) {
  if (!weekly || first >= lower) return first;
  return first + Math.ceil((lower - first) / WEEK) * WEEK;
}
function byTime(a,b) {
  return a.date.localeCompare(b.date) || a.start.localeCompare(b.start) || a.title.localeCompare(b.title, 'ko');
}
export function occurrences(state, from, to, studentId) {
  const lo = dayNumber(validDate(from)), hi = dayNumber(validDate(to));
  const person = studentId && state.students.find(s => s.id === studentId);
  const items = [];
  for (const lesson of state.lessons) {
    if (studentId && !appliesTo(lesson, person)) continue;
    const first = dayNumber(lesson.date);
    const last = Math.min(hi, lesson.weekly ? (lesson.until ? dayNumber(lesson.until) : Infinity) : first);
    for (let n = startingDay(first, lo, lesson.weekly); n >= lo && n <= last; n += WEEK) {
      const date = dateText(n);
      if (!lesson.overrides?.[date]) items.push(occurrence(lesson, date));
    }
    for (const date of Object.keys(lesson.overrides || {})) {
      const item = occurrence(lesson, date);
      if (item.date >= from && item.date <= to) items.push(item);
    }
  }
  return items.sort(byTime);
}
// Jump directly to the next regular week and separately consider every moved occurrence.
export function nextLesson(state, studentId, now = Date.now()) {
  const clock = kstDateTime(now), today = clock.slice(0,10), lower = dayNumber(today);
  const person = studentId && state.students.find(s => s.id === studentId);
  let best = null;
  function consider(item) {
    if (!item.cancelled && item.date + 'T' + item.start >= clock && (!best || byTime(item,best) < 0)) best = item;
  }
  for (const lesson of state.lessons) {
    if (studentId && !appliesTo(lesson, person)) continue;
    for (const date of Object.keys(lesson.overrides || {})) consider(occurrence(lesson,date));
    const first = dayNumber(lesson.date), end = lesson.weekly ? (lesson.until ? dayNumber(lesson.until) : Infinity) : first;
    for (let n = startingDay(first,lower,lesson.weekly); n >= lower && n <= end; n += WEEK) {
      const date = dateText(n);
      if (date + 'T' + lesson.start < clock || lesson.overrides?.[date]) continue;
      consider(occurrence(lesson,date));
      break;
    }
  }
  return best;
}

// Each weekly pattern excludes its overridden original dates. A move contributes a separate single-day interval.
// Once both weekly patterns have a common weekday, only finitely many excluded dates can block the intersection.
function intervals(session, isLesson) {
  const exceptions = isLesson ? (session.overrides || {}) : {};
  const first = dayNumber(session.date);
  const repeat = Boolean(isLesson && session.weekly);
  const ranges = [{
    first, last: repeat ? (session.until ? dayNumber(session.until) : Infinity) : first,
    repeat, excluded: exceptions, start: session.start, end: session.end
  }];
  for (const originalDate of Object.keys(exceptions)) {
    const item = occurrence(session, originalDate);
    if (!item.cancelled) {
      const n = dayNumber(item.date);
      ranges.push({ first:n, last:n, repeat:false, excluded:{}, start:item.start, end:item.end });
    }
  }
  return ranges;
}
function overlaps(a,b) {
  if (a.start >= b.end || b.start >= a.end) return false;
  const lower = Math.max(a.first,b.first), upper = Math.min(a.last,b.last);
  if (lower > upper || (a.first - b.first) % WEEK !== 0) return false;
  for (let n=lower; n<=upper; n+=WEEK) {
    const d = dateText(n);
    if (!a.excluded[d] && !b.excluded[d]) return true;
  }
  return false;
}
function checkSchedule(state, session, isLesson) {
  const proposed = intervals(session,isLesson);
  const conflict = () => fail('차현종 선생님의 다른 수업 또는 클리닉과 시간이 겹칩니다.',409);
  for (let i=0; i<proposed.length; i++) {
    if (proposed.slice(0,i).some(r => overlaps(r,proposed[i]))) conflict();
  }
  const resources = [
    ...state.lessons.filter(l => !isLesson || l.id !== session.id).map(l => intervals(l,true)),
    ...state.slots.filter(s => isLesson || s.id !== session.id).map(s => intervals(s,false)),
  ];
  for (const ranges of resources) {
    if (ranges.some(existing => proposed.some(r => overlaps(r,existing)))) conflict();
  }
}
function saveStudent(state,input,now) {
  const old = input.id ? lookup(state.students,input.id,'학생') : null;
  const values = { ...old,...input };
  const row = {
    id: old?.id || uid(), name: required(values.name,'이름'), phone: normalizePhone(values.phone),
    school: optional(values.school,120), grade: optional(values.grade,30),
    className: required(values.className,'소속 반',100), parentPhone: values.parentPhone ? normalizePhone(values.parentPhone) : '',
    ...(values.joinedAt ? { joinedAt: values.joinedAt } : {}), // 학생이 직접 가입한 시각
  };
  if (state.students.some(s => s.id !== row.id && s.phone === row.phone)) fail('이미 등록된 휴대폰 번호입니다.',409);
  for (const a of state.assignments.filter(item => item.targetType === 'class')) {
    const members = new Set(a.studentIds || state.students.filter(s => s.className === a.targetId).map(s => s.id));
    const joinedThisClass = a.targetId === row.className && (!old || (old.className !== row.className && a.due > kstDateTime(now)));
    if (joinedThisClass) members.add(row.id);
    a.studentIds = [...members];
  }
  return upsert(state.students,row);
}
// 직접 가입한 학생만, 남은 기록이 없을 때 지운다. 수업 기록이 있는 학생은 지우지 않는다.
function removeStudent(state,input) {
  const student = lookup(state.students,input.id,'학생');
  const mine = b => b.studentId === student.id, own = x => x.targetType === 'student' && x.targetId === student.id;
  if (!student.joinedAt) fail('학생이 직접 가입한 경우에만 삭제할 수 있습니다.',409);
  if (state.records.some(mine) || state.bookings.some(b => mine(b) && b.status !== 'cancelled') || state.lessons.some(own) || state.assignments.some(own)) {
    fail('과제 기록, 클리닉 예약, 개인 수업이나 개인 과제가 있는 학생은 삭제할 수 없습니다.',409);
  }
  state.students = state.students.filter(s => s.id !== student.id);
  state.bookings = state.bookings.filter(b => !mine(b));
  for (const a of state.assignments) if (a.studentIds) a.studentIds = a.studentIds.filter(id => id !== student.id);
  return { id: student.id };
}
// 화·금반처럼 요일이 여럿이면 요일마다 매주 반복 수업을 하나씩 만든다. 이미 설치된 앱도 그대로 읽을 수 있다.
function saveWeekdayLessons(state,input) {
  const { weekdays,...values } = input;
  if (input.id || input.weekly !== true) fail('요일은 매주 반복 수업을 등록할 때만 선택할 수 있습니다.');
  if (!Array.isArray(weekdays) || !weekdays.length || weekdays.some(d => !Number.isInteger(d) || d < 0 || d >= WEEK)) fail('수업 요일을 확인해 주세요.');
  const from = validDate(input.date), until = input.until ? validDate(input.until) : '';
  const draft = { ...state,lessons:[...state.lessons] };
  const rows = [...new Set(weekdays)].map(day => ({ day,date:firstOnWeekday(from,day) })).sort((a,b) => a.date.localeCompare(b.date)).map(({ day,date }) => {
    if (until && date > until) fail('반복 종료일까지 ' + WEEKDAYS[day] + '요일 수업이 없습니다. 요일이나 종료일을 확인해 주세요.');
    try {
      return saveLesson(draft,{ ...values,date });
    } catch (error) {
      if (error.status === 409) fail(WEEKDAYS[day] + '요일 수업이 ' + error.message,409);
      throw error;
    }
  });
  // 모든 요일이 가능할 때만 한꺼번에 저장한다.
  state.lessons.push(...rows);
  return rows[0];
}
function saveLesson(state,input) {
  if (input.weekdays !== undefined) return saveWeekdayLessons(state,input);
  const old = input.id ? lookup(state.lessons,input.id,'수업') : null;
  const values = {...old,...input};
  const row = { id:old?.id || uid(), title:required(values.title,'수업명'), ...target(state,values), ...withPeriod(values), weekly:values.weekly === true,
    until:values.weekly && values.until ? validDate(values.until) : '',overrides:{...(old?.overrides || {})} };
  // 학생 가입 화면의 반 목록에 보일지. 매주 하는 반 수업만 해당한다.
  if (values.signup === true && row.weekly && row.targetType === 'class') row.signup = true;
  if (row.until && row.until < row.date) fail('반복 종료일을 확인해 주세요.');
  if (Object.keys(row.overrides).some(date => !inSeries(row,date))) fail('변경한 회차가 포함되도록 반복 기간을 설정해 주세요.');
  checkSchedule(state,row,true);
  return upsert(state.lessons,row);
}
/** 잘못 만든 수업을 시간표에서 지운다. 학생의 과제·예약 기록은 그대로 둔다. */
function removeLesson(state,input) {
  const lesson = lookup(state.lessons,input.id,'수업');
  state.lessons = state.lessons.filter(l => l.id !== lesson.id);
  return { id: lesson.id };
}
function changeLesson(state,input) {
  const lesson = lookup(state.lessons,input.lessonId,'수업');
  const originalDate = validDate(input.originalDate);
  if (!inSeries(lesson,originalDate)) fail('이 날짜에는 해당 수업이 없습니다.',404);
  const old = occurrence(lesson,originalDate);
  const next = { ...withPeriod({...old,...input}), cancelled:input.cancelled === true };
  const row = { ...lesson, overrides: { ...lesson.overrides,[originalDate]:next } };
  checkSchedule(state,row,true);
  return upsert(state.lessons,row);
}
export function assignmentRow(state,input,old) {
  const values = {...old,...input}, kind = values.kind;
  if (!['online','paper','exam'].includes(kind)) fail('과제 유형을 확인해 주세요.');
  const maxScore = Number(values.maxScore ?? 100);
  if (!Number.isFinite(maxScore) || maxScore <= 0 || maxScore > 1_000_000) fail('만점은 0보다 커야 합니다.');
  const row = {
    id:old?.id || uid(), title:required(values.title,'제목',150), ...target(state,values), kind,
    due:validDateTime(values.due), maxScore, description:optional(values.description,5000),
  };
  if (old?.workbook) Object.assign(row,{ kind:old.kind, maxScore:old.maxScore, workbook:old.workbook });
  if (old && (row.targetType !== old.targetType || row.targetId !== old.targetId)) {
    fail('배정 대상을 바꾸려면 새 과제를 등록해 주세요.',409);
  }
  if (row.targetType === 'class') {
    row.studentIds = [...(old?.studentIds || state.students.filter(s => s.className === row.targetId).map(s => s.id))];
  }
  if (old && state.records.some(r => r.assignmentId === old.id && r.score != null && r.score > maxScore)) fail('기존 점수보다 낮은 만점을 설정할 수 없습니다.');
  return row;
}
export function recordFor(state,assignmentId,studentId) {
  return state.records.find(r => r.assignmentId === assignmentId && r.studentId === studentId) || null;
}
function saveRecord(state,actor,input,now,submit) {
  const student = lookup(state.students, submit ? actor.studentId : input.studentId,'학생');
  const assignment = state.assignments.find(a => a.id === input.assignmentId && belongsToAssignment(state,a,student));
  if (!assignment) fail('배정된 과제를 찾을 수 없습니다.',404);
  const previous = recordFor(state,assignment.id,student.id);
  const result = previous ? {...previous} : {
    id:uid(), studentId:student.id, assignmentId:assignment.id, completed:false, score:null, published:false, submission:'', submittedAt:null
  };
  if (submit) {
    if (assignment.workbook) fail('워크북은 최신 버전 앱이나 학생 웹에서 풀어 주세요.',409);
    if (assignment.kind !== 'online') fail('앱 제출 과제만 제출할 수 있습니다.');
    result.submission = required(input.text,'제출 내용',16000);
    result.submittedAt = new Date(instant(now)).toISOString();
    result.completed = true;
    result.fresh = true;
  } else {
    if ('score' in input) {
      const score = input.score == null || input.score === '' ? null : Number(input.score);
      if (score !== null && (!Number.isFinite(score) || score < 0 || score > assignment.maxScore)) fail('점수는 0점부터 만점까지 입력해 주세요.');
      result.score = score;
    }
    if ('published' in input) result.published = input.published === true;
    if ('completed' in input) result.completed = input.completed === true;
    if (result.score === null) result.published = false;
  }
  return upsert(state.records,result);
}
function occupied(state,id) {
  return state.bookings.filter(b => b.slotId === id && b.status !== 'cancelled').length;
}
function saveSlot(state,input) {
  const old = input.id ? lookup(state.slots,input.id,'클리닉') : null;
  const values = {...old,...input};
  const row = {id:old?.id || uid(),...withPeriod(values),capacity:Number(values.capacity),changeUntil:validDateTime(values.changeUntil)};
  if (values.className) row.className = required(values.className,'대상 반',80);
  if (!Number.isInteger(row.capacity) || row.capacity < 1 || row.capacity > 1000) fail('정원은 1~1,000명 사이의 정수로 입력해 주세요.');
  if (row.changeUntil > row.date + 'T' + row.start) fail('변경 기한은 클리닉 시작 시각까지 설정할 수 있습니다.');
  if (row.capacity < occupied(state,row.id)) fail('현재 신청한 인원보다 정원을 줄일 수 없습니다.',409);
  checkSchedule(state,row,false);
  return upsert(state.slots,row);
}
const clockText = n => String(Math.floor(n / 60)).padStart(2,'0') + ':' + String(n % 60).padStart(2,'0');
const minutes = time => Number(time.slice(0,2)) * 60 + Number(time.slice(3));
const MAX_OPEN = 300;
/**
 * 클리닉 시간을 같은 간격으로 나눠 한꺼번에 연다. 하나라도 다른 일정과 겹치면 아무것도 열지 않는다.
 * input = {date, weeks, ranges:[{start,end}], step(분), place, capacity, className?, change:'start'|'noon'|'eve'}
 */
function openSlots(state,input) {
  const first = validDate(input.date), weeks = Number(input.weeks ?? 1), step = Number(input.step);
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > 12) fail('몇 주 동안 열지 1주부터 12주까지 골라 주세요.');
  if (!Number.isInteger(step) || step < 5 || step > 240) fail('간격은 5분부터 240분까지 정할 수 있습니다.');
  if (!Array.isArray(input.ranges) || !input.ranges.length || input.ranges.length > 6) fail('클리닉 시간을 확인해 주세요.');
  const times = input.ranges.flatMap(r => {
    const from = minutes(validTime(r?.start)), to = minutes(validTime(r?.end));
    if (to <= from) fail('종료 시간은 시작 시간보다 늦어야 합니다.');
    if ((to - from) % step) fail(r.start + '–' + r.end + '는 ' + step + '분 간격으로 나누어떨어지지 않습니다.');
    return Array.from({length:(to - from) / step},(_,i) => [clockText(from + i * step),clockText(from + (i + 1) * step)]);
  });
  if (times.length * weeks > MAX_OPEN) fail('한 번에 ' + MAX_OPEN + '개까지 열 수 있습니다.');
  const draft = {...state,slots:[...state.slots]},rows = [];
  for (let w = 0; w < weeks; w++) for (const [start,end] of times) {
    const date = dateText(dayNumber(first) + w * WEEK), noon = date + 'T12:00', begin = date + 'T' + start;
    const changeUntil = input.change === 'eve' ? dateText(dayNumber(date) - 1) + 'T22:00' : input.change === 'noon' && noon < begin ? noon : begin;
    try { rows.push(saveSlot(draft,{date,start,end,place:input.place,capacity:input.capacity,className:input.className,changeUntil})); }
    catch (error) {
      if (error.status === 409) fail(Number(date.slice(5,7)) + '월 ' + Number(date.slice(8)) + '일 ' + start + '–' + end + ' 시간이 다른 수업이나 클리닉과 겹칩니다. 시간을 나눠 다시 열어 주세요.',409);
      throw error;
    }
  }
  state.slots.push(...rows);
  return {id:rows[0].id,count:rows.length};
}
/** 신청한 학생이 없는 시간을 닫는다. id면 하나, date면 그 날짜의 빈 시간 모두. */
function removeSlots(state,input) {
  const list = input.id ? [lookup(state.slots,input.id,'클리닉')] : state.slots.filter(s => s.date === validDate(input.date));
  const gone = new Set(list.filter(s => !occupied(state,s.id)).map(s => s.id));
  if (!gone.size) fail('신청한 학생이 있어 닫을 수 없습니다. 예약을 먼저 옮기거나 취소해 주세요.',409);
  state.slots = state.slots.filter(s => !gone.has(s.id));
  state.bookings = state.bookings.filter(b => !gone.has(b.slotId));
  return {id:input.id || input.date,count:gone.size};
}
// 반을 정해 연 시간은 그 반 학생만 보고 신청한다. 선생님은 누구든 넣을 수 있다.
const opensTo = (slot,student) => !slot.className || slot.className === student.className;
function studentBooking(state,actor,id) {
  const booking = state.bookings.find(b => b.id === id && (actor.role === 'teacher' || b.studentId === actor.studentId));
  if (!booking) fail('예약을 찾을 수 없습니다.',404);
  return booking;
}
function ensureSpace(state,slot,studentId,clock) {
  if (slot.date + 'T' + slot.start <= clock) fail('이미 시작한 클리닉입니다.',409);
  if (state.bookings.some(b => b.studentId === studentId && b.slotId === slot.id && b.status !== 'cancelled')) fail('이미 신청한 시간대입니다.',409);
  if (occupied(state,slot.id) >= slot.capacity) fail('신청이 마감된 시간대입니다.',409);
}
export function changeBooking(state,actor,input,now) {
  const action = input.type, clock = kstDateTime(now);
  if (action === 'booking.create') {
    const student = lookup(state.students,actor.role === 'teacher' ? input.studentId : actor.studentId,'학생');
    const slot = lookup(state.slots,input.slotId,'클리닉');
    if (actor.role === 'student' && !opensTo(slot,student)) fail('다른 반에 열린 시간대입니다.',403);
    ensureSpace(state,slot,student.id,clock);
    return upsert(state.bookings,{id:uid(),studentId:student.id,slotId:slot.id,status:'pending',comment:'',createdAt:new Date(instant(now)).toISOString()});
  }
  const old = studentBooking(state,actor,input.bookingId);
  if (old.status === 'cancelled') fail('이미 취소된 예약입니다.',409);
  const current = lookup(state.slots,old.slotId,'클리닉');
  const row = {...old};
  if (action === 'booking.confirm') row.status = 'confirmed';
  if (action === 'booking.move' || action === 'booking.cancel') {
    if (actor.role === 'student' && clock >= current.changeUntil) fail('변경 기한이 지났습니다. 선생님에게 문의해 주세요.',409);
    if (action === 'booking.cancel') row.status = 'cancelled';
    else {
      const replacement = lookup(state.slots,input.slotId,'클리닉');
      if (actor.role === 'student' && !opensTo(replacement,lookup(state.students,old.studentId,'학생'))) fail('다른 반에 열린 시간대입니다.',403);
      ensureSpace(state,replacement,old.studentId,clock);
      row.slotId = replacement.id;
      if (actor.role === 'student') row.status = 'pending';
    }
  }
  if (action === 'booking.feedback') {
    if (clock < current.date + 'T' + current.end) fail('클리닉 종료 후 기록할 수 있습니다.',409);
    row.comment = optional(input.comment,5000);
    if (input.followupTitle || input.followupDue) {
      if (row.followupAssignmentId) fail('이 클리닉의 후속 과제는 과제 메뉴에서 수정해 주세요.',409);
      const assignment = assignmentRow(state,{ title:input.followupTitle, kind:'online', due:input.followupDue, targetType:'student',targetId:old.studentId, maxScore:100 },null);
      upsert(state.assignments,assignment);
      row.followupAssignmentId = assignment.id;
    }
  }
  row.updatedAt = new Date(instant(now)).toISOString();
  return upsert(state.bookings,row);
}
/** 확정 대기 중인 예약을 한꺼번에 확정한다. slotId가 있으면 그 시간대만. */
function confirmAll(state,input,now) {
  const waiting = state.bookings.filter(b => b.status === 'pending' && (!input.slotId || b.slotId === input.slotId));
  if (!waiting.length) fail('확정할 예약이 없습니다.',409);
  const at = new Date(instant(now)).toISOString();
  for (const b of waiting) upsert(state.bookings,{...b,status:'confirmed',updatedAt:at});
  return { id: waiting[0].id };
}
// 워크북: 학생이 답을 내면 바로 채점하고, 틀린 문항에 맞는 추가문항을 그 학생의 개인 과제로 배부한다.
function bookFor(library,id) {
  const book = library?.[id];
  if (!book) fail('워크북을 찾을 수 없습니다.',404);
  return book;
}
function numberIn(value,fallback,min,max,label) {
  const n = value === undefined || value === '' ? fallback : Number(value);
  if (!Number.isInteger(n) || n < min || n > max) fail(label + objectParticle(label) + ' 확인해 주세요.');
  return n;
}
function assignWorkbook(state,input,library) {
  const book = bookFor(library,input.workbookId), total = book.main.questions.length;
  const row = assignmentRow(state,{ targetType:input.targetType, targetId:input.targetId, title:input.title || book.title,
    due:input.due, description:input.description, kind:'online', maxScore:total },null);
  row.workbook = { id:book.id, stage:'main', perWrong:numberIn(input.perWrong,2,1,5,'추가문항 수'), extraDays:numberIn(input.extraDays,3,1,30,'추가문항 기한') };
  return upsert(state.assignments,row);
}
function workbookTask(state,assignmentId,studentId,library) {
  const student = lookup(state.students,studentId,'학생');
  const assignment = state.assignments.find(a => a.id === assignmentId && a.workbook && belongsToAssignment(state,a,student));
  if (!assignment) fail('배정된 워크북을 찾을 수 없습니다.',404);
  const book = bookFor(library,assignment.workbook.id), items = assignment.workbook.items;
  const questions = book[assignment.workbook.stage].questions.filter(q => !items || items.some(i => i.q === q.id));
  return { student,assignment,book,questions,record:recordFor(state,assignment.id,student.id) };
}
function cleanAnswers(questions,input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail('답안을 확인해 주세요.');
  const answers = {};
  for (const q of questions) {
    const given = input[q.id];
    if (given === undefined) continue;
    if (!Array.isArray(given) || given.length > 10) fail('답안을 확인해 주세요.');
    const row = given.map(v => String(v ?? '').trim());
    if (row.some(v => v.length > MAX_ANSWER)) fail('한 칸에 쓴 답이 너무 깁니다.');
    if (!isBlank(q,row)) answers[q.id] = row;
  }
  return answers;
}
const verdict = (record,id) => record.fixed?.[id] ?? record.marks?.[id] ?? false;
function scoreWorkbook(assignment,questions,record) {
  const correct = questions.filter(q => verdict(record,q.id)).length;
  record.result = { correct,total:questions.length,review:record.review.length };
  record.submission = questions.length + '문항 중 ' + correct + '문항 정답';
  // 추가문항은 연습이므로 월간 평균에 넣지 않고 수행 여부만 남긴다.
  if (assignment.workbook.stage === 'main') record.score = correct;
}
function dueAfter(now,days) {
  return dateText(dayNumber(kstDateTime(now).slice(0,10)) + days) + 'T23:59';
}
function syncExtras(state,task,record,now) {
  const { assignment,student,book,questions } = task, { perWrong,extraDays } = assignment.workbook;
  const mine = state.assignments.filter(a => a.workbook?.parentId === assignment.id && a.targetId === student.id);
  const submitted = a => Boolean(recordFor(state,a.id,student.id)?.submittedAt);
  const done = new Set(mine.filter(submitted).flatMap(a => a.workbook.items.map(i => i.q)));
  const open = mine.find(a => !submitted(a));
  const wrong = record?.submittedAt ? questions.filter(q => !verdict(record,q.id)).map(q => q.id) : [];
  const items = planExtras(book,wrong,perWrong).filter(i => !done.has(i.q));
  if (!items.length) {
    if (open) {
      state.assignments = state.assignments.filter(a => a.id !== open.id);
      state.records = state.records.filter(r => r.assignmentId !== open.id);
    }
    return;
  }
  if (open && JSON.stringify(open.workbook.items) === JSON.stringify(items)) return;
  const title = (assignment.title + ' · 추가문항').slice(0,150);
  upsert(state.assignments,{ ...(open || { id:uid(),title,targetType:'student',targetId:student.id,kind:'online',due:dueAfter(now,extraDays) }),
    maxScore:items.length,description:'워크북 채점 결과에 맞춰 배정된 추가문항이에요. 문항마다 배정된 이유가 적혀 있어요.',
    workbook:{ id:book.id,stage:'extra',parentId:assignment.id,items } });
}
function changeWorkbook(state,actor,input,now,library) {
  const action = input.type;
  if (action === 'workbook.assign') return assignWorkbook(state,input,library);
  const task = workbookTask(state,input.assignmentId,actor.role === 'student' ? actor.studentId : input.studentId,library);
  const { assignment,student,questions } = task;
  const row = task.record ? {...task.record} : { id:uid(),studentId:student.id,assignmentId:assignment.id,completed:false,score:null,published:false,submission:'',submittedAt:null };
  if (action === 'workbook.draft' || action === 'workbook.submit') {
    if (row.submittedAt) fail('이미 제출한 워크북입니다.',409);
    const answers = cleanAnswers(questions,input.answers);
    if (action === 'workbook.draft') {
      row.draft = { answers,at:instant(now) };
      return upsert(state.records,row);
    }
    if (!Object.keys(answers).length) fail('답을 하나 이상 입력해 주세요.');
    delete row.draft;
    const graded = questions.map(q => [q.id,gradeQuestion(q,answers[q.id])]);
    Object.assign(row,{ answers,marks:Object.fromEntries(graded.map(([id,g]) => [id,g.ok])),fixed:{},
      review:graded.filter(([id,g]) => g.review || row.scan?.unsure.includes(id)).map(([id]) => id),submittedAt:new Date(instant(now)).toISOString(),completed:true,fresh:true });
    if (row.scan) row.scan = {...row.scan,edited:Object.keys(row.scan.read).filter(id => !sameAnswer(row.scan.read[id],answers[id]))};
    if (assignment.workbook.stage === 'main') row.published = true;
  } else {
    if (!row.submittedAt) fail('아직 제출하지 않은 워크북입니다.',409);
    if (action === 'workbook.reopen') {
      row.draft = { answers:row.answers,at:instant(now) };
      for (const key of ['answers','marks','fixed','review','result','fresh']) delete row[key];
      Object.assign(row,{ submittedAt:null,completed:false,submission:'',score:null,published:false });
    } else {
      if (!questions.some(q => q.id === input.questionId) || typeof input.correct !== 'boolean') fail('문항을 확인해 주세요.');
      row.fixed = {...row.fixed,[input.questionId]:input.correct};
      row.review = row.review.filter(id => id !== input.questionId);
    }
  }
  if (row.submittedAt) scoreWorkbook(assignment,questions,row);
  upsert(state.records,row);
  if (assignment.workbook.stage === 'main') syncExtras(state,task,row,now);
  return row;
}
// 삭제한 과제는 KEEP_DELETED일 동안 숨겨만 두고, 그 안에는 답안·점수·추가문항까지 그대로 되돌릴 수 있다.
export const KEEP_DELETED = 30;
function purgeDeleted(state,now) {
  const old = new Set(state.assignments.filter(a => a.deletedAt && instant(a.deletedAt) <= instant(now) - KEEP_DELETED * DAY).map(a => a.id));
  if (!old.size) return;
  state.assignments = state.assignments.filter(a => !old.has(a.id));
  state.records = state.records.filter(r => !old.has(r.assignmentId));
}
function removeWorkbook(state,input,now) {
  const back = input.type === 'workbook.restore';
  const main = state.assignments.find(a => a.id === input.assignmentId && (a.workbook?.stage === 'main' || isTask(a)) && Boolean(a.deletedAt) === back);
  if (!main) fail(back ? '되돌릴 과제를 찾을 수 없습니다.' : '배정한 과제를 찾을 수 없습니다.',404);
  const at = new Date(instant(now)).toISOString();
  state.assignments = state.assignments.map(a => {
    if (a.id !== main.id && a.workbook?.parentId !== main.id) return a;
    const { deletedAt,...rest } = a;
    return back ? rest : { ...rest,deletedAt:at };
  });
  return main;
}
/** 선생님이 새 제출을 확인했다는 표시. 학생이 다시 제출하면 fresh가 다시 붙는다. */
function seeRecords(state,input) {
  const ids = new Set(Array.isArray(input.recordIds) ? input.recordIds : []);
  state.records = state.records.map(r => {
    if (!r.fresh || !ids.has(r.id)) return r;
    const { fresh,...rest } = r;
    return rest;
  });
  return {};
}
/**
 * 답안지 사진 한 장에서 읽은 답을 임시 저장 답안에 합친다. 채점은 학생이 확인하고 제출할 때 한다.
 * 읽은 내용은 서버가 만든 값이어야 하므로 applyAction에는 없고 server/scan.mjs만 부른다.
 */
export function applyScan(state,actor,input,now = Date.now(),library = {}) {
  if (actor?.role !== 'student') fail('학생만 제출할 수 있습니다.',403);
  const { assignment,student,book,questions,record } = workbookTask(state,input.assignmentId,actor.studentId,library);
  if (record?.submittedAt) fail('이미 제출한 워크북입니다.',409);
  const passages = Object.entries(book[assignment.workbook.stage].passages).map(([no,p]) => ({ no,...p }));
  const { answers,unsure } = answersFromReads(publicBook(book,assignment).questions,passages,input.reads);
  const touched = new Set([...Object.keys(answers),...unsure]), old = record?.scan || { read:{},unsure:[],pages:[] };
  const row = record ? {...record} : { id:uid(),studentId:student.id,assignmentId:assignment.id,completed:false,score:null,published:false,submission:'',submittedAt:null };
  row.draft = { answers:cleanAnswers(questions,{...row.draft?.answers,...answers}),at:instant(now) };
  row.scan = { read:{...old.read,...answers},unsure:[...old.unsure.filter(id => !touched.has(id)),...unsure],
    pages:[...new Set([...old.pages,input.page])].sort((a,b) => a - b) };
  upsert(state.records,row);
  return {...row,answers,unsure};
}
// 워크북 한 권을 화면에 보낼 형태로 만든다. 학생에게는 제출한 뒤에만 정답과 해설을 붙인다.
export function openWorkbook(state,actor,input,library) {
  if (!actor || !['teacher','student'].includes(actor.role)) fail('로그인이 필요합니다.',401);
  const teacher = actor.role === 'teacher';
  const { assignment,student,book,questions,record } = workbookTask(state,input.assignmentId,teacher ? input.studentId : actor.studentId,library);
  const submitted = Boolean(record?.submittedAt);
  const next = state.assignments.filter(a => a.workbook?.parentId === assignment.id && a.targetId === student.id)
    .map(a => ({ id:a.id,title:a.title,due:a.due,items:extraReasons(book,a.workbook.items),submitted:Boolean(recordFor(state,a.id,student.id)?.submittedAt) }));
  return {
    assignmentId:assignment.id,studentId:student.id,studentName:student.name,title:assignment.title,due:assignment.due,submittedAt:record?.submittedAt || null,
    book:publicBook(book,assignment,{ reveal:teacher || submitted,teacher }),
    answers:submitted ? record.answers : teacher ? {} : record?.draft?.answers || {}, savedAt:record?.draft?.at || 0,
    results:submitted ? Object.fromEntries(questions.map(q => [q.id,{ ok:verdict(record,q.id),review:record.review.includes(q.id) }])) : null,
    result:record?.result || null,extras:next,
    scan:record?.scan ? { pages:record.scan.pages,unsure:record.scan.unsure,
      ...(teacher && submitted ? { read:Object.fromEntries((record.scan.edited || []).map(id => [id,record.scan.read[id]])) } : {}) } : null,
  };
}

const teacherActions = new Set(['lesson.remove','booking.confirmAll','workbook.assign','workbook.mark','workbook.reopen','workbook.delete','workbook.restore','record.seen','student.save','student.remove','lesson.save','lesson.change','assignment.save','record.save','slot.save','slot.open','slot.remove','booking.confirm','booking.feedback']);
const sharedActions = new Set(['booking.create','booking.move','booking.cancel']);
export function applyAction(state,actor,input,now = Date.now(),library = {}) {
  if (!actor || !['teacher','student'].includes(actor.role)) fail('로그인이 필요합니다.',401);
  if (actor.role === 'student' && !state.students.some(s => s.id === actor.studentId)) fail('학생을 확인할 수 없습니다.',403);
  const type = input?.type;
  if (teacherActions.has(type) && actor.role !== 'teacher') fail('선생님만 변경할 수 있습니다.',403);
  if (['record.submit','workbook.draft','workbook.submit'].includes(type) && actor.role !== 'student') fail('학생만 제출할 수 있습니다.',403);
  if (actor.role === 'teacher') purgeDeleted(state,now);
  const task = taskAction(type,actor);
  if (task) return task(state,actor,input,now,library);
  switch (type) {
    case 'workbook.delete': case 'workbook.restore': return removeWorkbook(state,input,now);
    case 'record.seen': return seeRecords(state,input);
    case 'student.save': return saveStudent(state,input,now);
    case 'student.remove': return removeStudent(state,input);
    case 'lesson.save': return saveLesson(state,input);
    case 'lesson.remove': return removeLesson(state,input);
    case 'booking.confirmAll': return confirmAll(state,input,now);
    case 'lesson.change': return changeLesson(state,input);
    case 'assignment.save': return upsert(state.assignments,assignmentRow(state,input,input.id ? lookup(state.assignments.filter(a => !a.deletedAt),input.id,'과제') : null));
    case 'record.save': case 'record.submit': return saveRecord(state,actor,input,now,type === 'record.submit');
    case 'workbook.assign': case 'workbook.draft': case 'workbook.submit': case 'workbook.mark': case 'workbook.reopen':
      return changeWorkbook(state,actor,input,now,library);
    case 'slot.save': return saveSlot(state,input);
    case 'slot.open': return openSlots(state,input);
    case 'slot.remove': return removeSlots(state,input);
    case 'booking.confirm': case 'booking.feedback': return changeBooking(state,actor,input,now);
    default:
      if (sharedActions.has(type)) return changeBooking(state,actor,input,now);
      fail('지원하지 않는 작업입니다.');
  }
}
// 문항별 답안과 채점은 workbook/open으로만 내려보내 목록 응답을 가볍게 유지한다.
function summary({ answers,marks,fixed,review,draft,scan,words,...record }) {
  if (words) return record.submittedAt ? {...record,missed:missedWords(words)} : {...record,started:true};
  return draft ? {...record,started:true} : record;
}
export function projectState(state,actor) {
  if (!actor || !['teacher','student'].includes(actor.role)) fail('로그인이 필요합니다.',401);
  const slots = state.slots.map(s => { const reserved = occupied(state,s.id); return {...s,reserved,remaining:Math.max(0,s.capacity - reserved)}; });
  if (actor.role === 'teacher') {
    const deleted = state.assignments.filter(a => a.deletedAt), hidden = new Set(deleted.map(a => a.id));
    return {...state,assignments:state.assignments.filter(a => !a.deletedAt),records:state.records.filter(r => !hidden.has(r.assignmentId)).map(summary),slots,
      trash:deleted.filter(a => a.workbook.stage !== 'extra' && !hidden.has(a.workbook.parentId)).map(a => ({ id:a.id,title:a.title,targetType:a.targetType,targetId:a.targetId,deletedAt:a.deletedAt,
        submitted:state.records.filter(r => r.assignmentId === a.id && r.submittedAt).length }))};
  }
  const student = lookup(state.students,actor.studentId,'학생'), gone = new Set(state.assignments.filter(a => a.deletedAt).map(a => a.id));
  return {
    students:[student],lessons:state.lessons.filter(l => appliesTo(l,student)),
    assignments:state.assignments.filter(a => belongsToAssignment(state,a,student)).map(a => {
      const {studentIds,...safe} = a;
      if (studentIds?.includes(student.id)) safe.studentIds = [student.id];
      return isTask(safe) ? studentTask(safe) : safe;
    }),
    records:state.records.filter(r => r.studentId === student.id && !gone.has(r.assignmentId)).map(({fresh,...r}) => ({...summary(r),score:r.published ? r.score : null})),
    slots:slots.filter(s => opensTo(s,student) || state.bookings.some(b => b.studentId === student.id && b.slotId === s.id)),bookings:state.bookings.filter(b => b.studentId === student.id)
  };
}
const round1 = n => Math.round((n + Number.EPSILON) * 10) / 10;
export function report(state,studentId,month,now = Date.now()) {
  const student = state.students.find(s => s.id === studentId);
  const clock = kstDateTime(now);
  const items = state.assignments.filter(a => student && a.due.slice(0,7) === month && belongsToAssignment(state,a,student)).map(assignment => {
    const record = recordFor(state,assignment.id,studentId);
    const score100 = record?.published && record.score != null ? record.score / assignment.maxScore * 100 : null;
    return {assignment,record,score100,duePassed:assignment.due <= clock,completed:Boolean(record?.completed)};
  }).sort((a,b) => a.assignment.due.localeCompare(b.assignment.due) || a.assignment.title.localeCompare(b.assignment.title,'ko'));
  const scores = items.filter(i => i.score100 != null);
  const dueTasks = items.filter(i => i.duePassed && i.assignment.kind !== 'exam');
  const completedCount = dueTasks.filter(i => i.completed).length;
  return {
    average:scores.length ? round1(scores.reduce((sum,i) => sum + i.score100,0)/scores.length) : null,
    completionRate:dueTasks.length ? round1(completedCount/dueTasks.length * 100) : null,
    completedCount,dueCount:dueTasks.length,items
  };
}
// Read-only monthly extras for the student report; built from report(), lessons and clinic bookings.
function shiftMonth(month,delta) {
  const [y,m] = month.split('-').map(Number), t = y*12 + (m-1) + delta;
  return String(Math.floor(t/12)).padStart(4,'0') + '-' + String(t%12 + 1).padStart(2,'0');
}
function monthEnd(month) {
  return dateText(dayNumber(shiftMonth(month,1) + '-01') - 1);
}
function summaryText(r,previous) {
  const first = r.dueCount === 0 ? '아직 마감된 과제는 없고'
    : r.completedCount === r.dueCount ? '마감된 과제 ' + r.dueCount + '개를 모두 끝냈고'
    : r.completedCount === 0 ? '마감된 과제 ' + r.dueCount + '개를 아직 끝내지 못했고'
    : '마감된 과제 ' + r.dueCount + '개 중 ' + r.completedCount + '개를 끝냈고';
  let second;
  if (r.average == null) second = '공개된 점수는 아직 없어요.';
  else if (previous == null) second = '평균은 ' + r.average + '점이에요.';
  else {
    const d = round1(r.average - previous);
    second = d > 0 ? '평균은 지난달보다 ' + d + '점 올랐어요.' : d < 0 ? '평균은 지난달보다 ' + round1(-d) + '점 내려갔어요.' : '평균은 지난달과 같아요.';
  }
  return first + ', ' + second;
}
export function monthly(state,studentId,month,now = Date.now()) {
  const clock = kstDateTime(now), current = report(state,studentId,month,now);
  const trend = [3,2,1,0].map(back => {
    const m = shiftMonth(month,-back);
    return {month:m,average:back ? report(state,studentId,m,now).average : current.average};
  });
  const previousAverage = trend[2].average;
  const kinds = {};
  for (const kind of ['online','paper','exam']) {
    const rows = current.items.filter(i => i.assignment.kind === kind);
    const due = rows.filter(i => i.duePassed), scored = rows.filter(i => i.score100 != null);
    const next = rows.find(i => !i.duePassed);
    kinds[kind] = {total:rows.length,due:due.length,completed:due.filter(i => i.completed).length,scored:scored.length,
      average:scored.length ? round1(scored.reduce((s,i) => s + i.score100,0)/scored.length) : null,
      next:next ? {title:next.assignment.title,due:next.assignment.due} : null};
  }
  const open = current.items.filter(i => !i.duePassed && !i.completed);
  const to = monthEnd(month), events = occurrences(state,month + '-01',to,studentId);
  const held = events.filter(e => !e.cancelled);
  const lessons = {
    total:held.length,past:held.filter(e => e.date + 'T' + e.start <= clock).length,
    changed:held.filter(e => state.lessons.find(l => l.id === e.lessonId)?.overrides?.[e.originalDate]).length,
    cancelled:events.filter(e => e.cancelled).length,
    dates:[...new Set(held.map(e => e.date))],
  };
  const mine = state.bookings.filter(b => b.studentId === studentId)
    .map(booking => ({booking,slot:state.slots.find(s => s.id === booking.slotId)})).filter(x => x.slot);
  const active = mine.filter(x => x.slot.date.slice(0,7) === month && x.booking.status !== 'cancelled');
  const noted = mine.filter(x => x.booking.comment && x.slot.date <= to)
    .sort((a,b) => (b.slot.date + b.slot.start).localeCompare(a.slot.date + a.slot.start))[0];
  return {
    summary:summaryText(current,previousAverage),previousAverage,trend,kinds,
    remaining:{count:open.length,next:open[0] ? open[0].assignment.due : null},
    lessons,
    clinic:{total:active.length,confirmed:active.filter(x => x.booking.status === 'confirmed').length,
      pending:active.filter(x => x.booking.status === 'pending').length,
      comment:noted ? {text:noted.booking.comment,date:noted.slot.date} : null},
  };
}
