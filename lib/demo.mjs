// A fresh, isolated example classroom. All students and phone numbers are fixtures.
import { emptyState } from './domain.mjs';

export const DEMO_STUDENT_ID = 'demo-student-01';

const roster = [
  ['서윤아', '한빛고', '고3', '고3 수능 실전반'],
  ['윤지호', '다온고', '고3', '고3 수능 실전반'],
  ['김도현', '새봄고', '고3', '고3 수능 실전반'],
  ['박예린', '다온고', '고2', '고2 독해 심화반'],
  ['이지안', '한빛고', '고2', '고2 독해 심화반'],
  ['한지우', '새봄고', '고3', '고3 수능 실전반'],
  ['최서진', '해솔고', '고1', '고1 내신 대비반'],
  ['정유찬', '해솔고', '고1', '고1 내신 대비반'],
  ['신예원', '다온고', '고2', '고2 독해 심화반'],
  ['문하은', '한빛고', '고1', '고1 내신 대비반'],
  ['강현우', '새봄고', '고3', '고3 수능 실전반'],
  ['임소율', '해솔고', '고1', '고1 내신 대비반'],
];

const schoolDay = (now) => new Date(new Date(now).getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
function shift(date, days) {
  const day = new Date(date + 'T00:00:00Z');
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

export function createDemoState(now = new Date()) {
  const state = emptyState();
  const today = schoolDay(now);
  const date = (offset) => shift(today, offset);
  const monthStart = today.slice(0, 7) + '-01';
  const earlierThisMonth = (offset) => date(-offset) < monthStart ? monthStart : date(-offset);
  const [senior, junior, freshman] = ['고3 수능 실전반', '고2 독해 심화반', '고1 내신 대비반'];
  state.students = roster.map(([name, school, grade, className], index) => ({
    id: 'demo-student-' + String(index + 1).padStart(2, '0'), name, school, grade, className,
    phone: '0100000' + String(1001 + index), parentPhone: '',
  }));
  const student = (index) => state.students[index].id;
  const lesson = (id, title, targetId, offset, start, end, place, weekly = false, targetType = 'class') => ({
    id: 'demo-lesson-' + id, title, targetId, targetType,
    date: date(offset), start, end, place, weekly, until: weekly ? date(84) : '', overrides: {},
  });
  state.lessons = [
    lesson('01','내신 서술형 집중 연습',freshman,0,'14:00','15:20','강의실 2',true),
    lesson('02','빈칸 추론과 글의 흐름',junior,0,'16:00','17:30','강의실 1',true),
    lesson('03','수능 독해 실전 연습',senior,0,'19:00','20:30','강의실 1',true),
    lesson('04','오답 지문 다시 읽기',student(0),1,'17:00','17:40','상담실', false,'student'),
    lesson('05','고난도 순서·삽입',senior,2,'18:30','20:00','강의실 1',true),
    lesson('06','문장 구조와 어법',junior,3,'15:00','16:30','강의실 2',true),
  ];
  const assignment = (id,title,targetId,kind,due,maxScore,description) => ({
    id:'demo-assignment-' + id,title,targetId,targetType:'class',kind,due,maxScore,description,
  });
  state.assignments = [
    assignment('01','독해 워크북 · 빈칸 추론',senior,'online',earlierThisMonth(4)+'T00:00',20,'빈칸 추론 1~5번을 풀고, 각 정답의 근거 문장을 적어 주세요.'),
    assignment('02','주간 어휘 테스트',senior,'exam',earlierThisMonth(3)+'T00:00',40,'이번 주 수업에서 다룬 어휘 40개를 평가했어요.'),
    assignment('03','모의고사 오답 노트',senior,'paper',earlierThisMonth(2)+'T00:00',10,'틀린 문제의 근거 문장과 오답을 고른 이유를 노트에 정리해 주세요.'),
    assignment('04','어법 워크시트 03',senior,'paper',earlierThisMonth(1)+'T00:00',10,'수업 때 나눠 준 어법 워크시트 3쪽을 완성해 주세요.'),
    assignment('05','문장 삽입 · 근거 찾기',senior,'online',date(1)+'T22:00',20,'교재 54~57쪽을 풀고 정답의 근거가 된 앞뒤 문장을 입력해 주세요.'),
    assignment('06','수능 핵심 어휘 120',senior,'paper',date(3)+'T18:00',30,'주간 어휘장 4~6일차를 복습하고 예문 빈칸을 채워 오세요.'),
    assignment('07','수능 독해 미니 모의고사',senior,'exam',date(4)+'T20:00',50,'이번 주 빈칸·순서 유형을 점검하는 미니 모의고사예요.'),
    assignment('08','서술형 문장 완성',freshman,'online',date(2)+'T20:00',20,'수업에서 배운 표현으로 다섯 문장을 완성하세요.'),
    assignment('09','독해 유형별 오답 정리',junior,'paper',date(1)+'T19:00',20,'이번 주 유형별 과제에서 틀린 문제를 다시 풀어 오세요.'),
    assignment('10','지난달 실전 모의고사',senior,'exam',shift(monthStart,-1)+'T16:00',100,'지난달 실전 모의고사 결과예요.'),
  ];
  let recordId = 0;
  function record(learner, task, score, published=true, completed=true, submission='') {
    const assignment = state.assignments[task];
    return {id:'demo-record-'+(++recordId), studentId:student(learner), assignmentId:assignment.id,
      score, published, completed, submission, submittedAt:submission? new Date(assignment.due+':00+09:00').toISOString():null};
  }
  state.records = [
    record(0,0,18,true,true,'중심 문장과 빈칸의 앞뒤 연결어를 근거로 선택했습니다.'),
    record(0,1,36), record(0,2,null,false,true), record(0,9,84),
    record(1,0,16),record(1,1,32),record(1,2,8),record(1,3,0,true,true),
    record(2,0,17),record(2,1,34),record(2,3,null,false,false),
    record(5,1,38),record(10,1,30),
  ];
  const slot = (id,offset,start,end,capacity,cutOffset,cutTime='21:00') => ({
    id:'demo-slot-'+id,date:date(offset),start,end,place:'클리닉실',capacity,changeUntil:date(cutOffset)+'T'+cutTime,
  });
  state.slots = [
    slot('01',1,'15:00','15:30',3,1,'12:00'), slot('02',1,'15:40','16:10',2,1,'12:00'),
    slot('03',3,'17:00','17:30',3,2), slot('04',4,'17:40','18:10',2,3),
    slot('05',-2,'12:00','12:30',1,-3),
  ];
  const booking = (id,slotIndex,studentIndex,status,comment='') => ({
    id:'demo-booking-'+id,slotId:state.slots[slotIndex].id,studentId:student(studentIndex),status,comment,
  });
  state.bookings = [
    booking('01',0,0,'pending'),booking('02',0,2,'confirmed'),booking('03',1,3,'pending'),
    booking('04',2,5,'pending'),booking('05',4,0,'confirmed','빈칸 앞뒤의 연결 표현을 잘 찾았어요. 다음에는 오답 두 개를 지운 이유까지 적어 보세요.'),
  ];
  return state;
}
