# 차현종 영어 · iPhone / iPad 앱

Android 앱(`android/`)과 같은 학생 화면을 SwiftUI로 만든 iOS 앱입니다. 같은 서버(`cha-english-classnote.ditton.chatgpt.site`)와 같은 API를 쓰고, 번들 ID도 Android 패키지와 같은 `kr.chaenglish.student`입니다. iOS 16 이상, iPhone과 iPad 모두 지원합니다.

## 화면

| 메뉴 | 내용 |
|---|---|
| 오늘 | 다음 수업(검정 카드), 해야 할 과제 3개, 이번 달 평균·수행률, 다가오는 클리닉, 선생님께 질문하기 |
| 수업 일정 | 주간 날짜 줄, 날짜 선택, 반·개인 수업과 내 클리닉(휴강·변경 표시) |
| 과제 | 전체/할 과제/완료/시험, 앱 제출 과제 답안 제출·수정 |
| 리포트 | 이번 달 한눈에, 평균·수행률(누르면 근거 목록), 점수 흐름, 종류별, 내역, 이번 달 수업 달력, 클리닉 코멘트 |
| 클리닉 | 내 예약·지난 코멘트, 신청 시간대, 신청·시간 변경·취소 |
| 질문 | 서버 내장 메신저를 앱 화면으로 직접 표시(4초마다 새 메시지). 서버가 Stream 모드로 바뀌면 Android와 같은 웹 메신저를 엽니다. |

- **iPhone**: 아래에 떠 있는 검정 알약 메뉴, 한 줄 레이아웃.
- **iPad**: 왼쪽 검정 세로 메뉴, 오늘·리포트·과제·클리닉을 두 칸으로 배치. 가로·세로 모두 지원.
- 디자인은 `CLAUDE.md`의 모노 소프트 규칙(바탕 #ECECEA, 흰 카드, 잉크 #141414, 라임 #D6F25C 점 하나)을 그대로 따릅니다. 색·글자 값은 `Classnote/UI/Theme.swift`.
- 로그인·기기 확인·가입 대기·연결 해제 흐름은 Android `NativeAuth`와 같습니다. 서버 쿠키 4종(`__Host-cn_*`)은 Keychain(이 기기 전용)에만 저장합니다.
- "학생 화면 체험하기"는 Android와 같은 오프라인 체험 데이터(`Resources/native_demo.json`)로 동작하고 서버로 아무것도 보내지 않습니다.

## 소스 구조

```
ios/
  project.yml                 XcodeGen 설정 (Xcode 프로젝트는 여기서 생성)
  Package.swift               Linux/macOS에서 계산 로직만 따로 빌드·검사하는 패키지
  Classnote/Core/             JSON, 날짜·일정·리포트·클리닉 계산(NativeData), 체험 데이터 변경(NativeDemo)
  Classnote/App/              앱 시작, 서버 API·쿠키, 상태 관리(AppModel)
  Classnote/UI/               화면(오늘·일정·과제·리포트·클리닉·질문·로그인·시트)
  Classnote/Resources/        아이콘, 체험 데이터, 표지 사진, 개인정보 매니페스트
  qa/                         웹(lib/domain.mjs)과 계산 결과 비교 스크립트
```

`Classnote/Core`는 `android/.../NativeData.java`, `NativeDemo.java`를 한 줄씩 옮긴 것입니다. 일정·리포트·예약 규칙을 바꾸면 `lib/domain.mjs`, Android, iOS를 함께 고치고 아래 검사를 돌립니다.

```sh
cd ios && swift build -c release --product ParityCheck && cd ..
node ios/qa/ios-data-parity.mjs ios/.build/release/ParityCheck   # 29개 학생 사례
node ios/qa/ios-demo-parity.mjs ios/.build/release/ParityCheck   # 체험 제출·예약 35개 동작
```

## 빌드

Mac이 없어도 GitHub의 클라우드 Mac(`.github/workflows/ios.yml`)이 빌드합니다.

- **push할 때마다 자동**: 계산 검사 → Xcode 프로젝트 생성 → 시뮬레이터 빌드 → iPhone·iPad 화면 12장 캡처. 결과는 Actions 실행 화면 아래 Artifacts의 `screenshots`에 있습니다.
- **TestFlight 올리기(수동)**: Actions → iOS app → Run workflow → `testflight` 체크. 아래 비밀값 4개가 필요합니다.

Mac에서 직접 열 때:

```sh
brew install xcodegen
cd ios && xcodegen generate && open Classnote.xcodeproj
```

### TestFlight / App Store에 필요한 것 (한 번만)

1. [Apple Developer Program](https://developer.apple.com/programs/enroll/) 가입(연 99달러). 개인 또는 사업자.
2. [App Store Connect](https://appstoreconnect.apple.com) → 앱 → 새 앱: 번들 ID `kr.chaenglish.student`, 이름 "차현종 영어".
3. App Store Connect → 사용자 및 액세스 → 통합 → App Store Connect API → 키 생성(역할 **관리(Admin)**: 기기 없이 클라우드 서명을 받으려면 필요. "앱 관리" 키는 Cloud signing permission error로 실패). `.p8` 파일을 내려받습니다.
4. GitHub 저장소 → Settings → Secrets and variables → Actions에 다음을 등록합니다.

| 이름 | 값 |
|---|---|
| `ASC_KEY_ID` | API 키의 Key ID |
| `ASC_ISSUER_ID` | 같은 화면 위쪽의 Issuer ID |
| `ASC_KEY_P8` | 내려받은 `.p8` 파일 내용 전체 |
| `APPLE_TEAM_ID` | developer.apple.com → Membership의 Team ID |

TestFlight 잡은 Xcode 26 이상이 있는 `macos-26` 러너에서 빌드합니다(애플이 iOS 26 SDK 미만 빌드를 거절). 2027년 4월부터는 Xcode 27이 필요하다고 애플이 예고했습니다.

그 뒤 Run workflow로 올리면 몇 분 후 TestFlight에 빌드가 나타나고, 아이폰·아이패드에 TestFlight 앱을 설치해 시험할 수 있습니다.

## 알림과 인쇄

- 수업·마감 알림은 휴대폰이 직접 예약합니다(`Core/NativeReminders.swift`, `App/Reminders.swift`).
- 웹 화면의 인쇄 버튼은 `UI/WebPrinter.swift`가 A4 PDF로 만들어 아이폰 인쇄 창에 넘깁니다. CI가 `-printcheck`로 만든 PDF의 답안지 표시 위치를 `qa/print-check.py`로 잽니다.

## 확인되지 않은 부분

- 실제 프린터 출력과 실기기 알림은 아직 확인하지 않았습니다.
- 실제 운영 계정으로 iPhone 실기기에서 첫 가입·선생님 승인·재로그인은 아직 확인하지 않았습니다(TestFlight 이후).
- 질문 메신저의 앱 화면은 서버 내장 방식 기준입니다. 운영 서버에 질문 메신저 코드와 `0003_questions.sql`이 배포되어 있어야 합니다.
- 운영 서버가 `Origin` 없는 앱 요청을 허용하는 것은 Android와 같습니다(동일 API).
