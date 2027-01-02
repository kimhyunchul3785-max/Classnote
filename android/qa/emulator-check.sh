#!/usr/bin/env bash
# 에뮬레이터에 디버그 앱을 설치해 체험 화면, 체험 워크북, 인쇄 창, 수업 알림을 실제로 열어 본다.
# android/qa/emulator-check.sh app-debug.apk 저장할-폴더
# 앱은 HOST를 localhost(http)로 바꿔 빌드하고 `npm run dev`(5173)가 켜져 있어야 한다. .github/workflows/android.yml 참고.
set -uo pipefail
apk=$1 out=$2 app=kr.chaenglish.student failed=0
mkdir -p "$out"
shot() { adb exec-out screencap -p > "$out/$1.png"; }
dump() { adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb exec-out cat /sdcard/ui.xml; }
# 글자나 설명에 $1이 있는 첫 요소의 가운데를 누른다.
tap() {
  local point try
  for try in 1 2 3 4 5 6; do
    point=$(dump | python3 -c '
import re,sys,html
want=sys.argv[1]
for node in re.findall(r"<node [^>]*>",sys.stdin.read()):
    a=dict(re.findall(r"([\w-]+)=\"([^\"]*)\"",node))
    if any(html.unescape(a.get(k,"")).strip().startswith(want) for k in ("text","content-desc")):
        x1,y1,x2,y2=map(int,re.findall(r"\d+",a["bounds"]))
        if y2>y1: print((x1+x2)//2,(y1+y2)//2); break' "$1")
    if [ -n "$point" ]; then adb shell input tap $point; sleep 3; return 0; fi
    [ "${2:-}" = scroll ] && adb shell input swipe 500 1500 500 700 300
    sleep 2
  done
  echo "::error::화면에서 찾지 못함: $1"; failed=1; return 1
}
expect() { if [ "$2" = yes ]; then echo "::notice::확인: $1"; else echo "::error::실패: $1"; failed=1; fi; }

adb root >/dev/null; sleep 3; adb wait-for-device
adb shell settings put global hidden_api_policy 1 >/dev/null
adb reverse tcp:80 tcp:5173
adb install -r "$apk" >/dev/null || exit 1
adb shell pm grant $app android.permission.POST_NOTIFICATIONS
adb logcat -c
adb shell am start -W -n $app/.MainActivity >/dev/null; sleep 5
shot 00-login
tap "학생 화면 체험하기"; shot 01-today
n=2; for tab in "수업 일정" "과제" "리포트" "클리닉"; do tap "$tab"; shot "0$n-tab"; n=$((n+1)); done
tap "과제"; tap "워크북 체험" scroll; sleep 8; shot 06-workbook
tap "답안지 PDF"; sleep 8; shot 07-print
adb shell dumpsys activity activities | grep -q "ResumedActivity.*printspooler" && ok=yes || ok=no; expect "답안지 인쇄 창이 열림" $ok
adb shell input keyevent BACK; sleep 3
adb shell am force-stop $app

# 알림: 1분 전에 울렸어야 할 수업과 2분 뒤 수업을 넣고, 시간이 바뀐 것처럼 깨운다.
now=$(adb shell "TZ=UTC-9 date -d @\$((\$(date +%s)-60)) +%Y-%m-%dT%H:%M" | tr -d '\r')
next=$(adb shell "TZ=UTC-9 date -d @\$((\$(date +%s)+120)) +%Y-%m-%dT%H:%M" | tr -d '\r')
owner=$(adb shell stat -c %U /data/data/$app | tr -d '\r')
cat > /tmp/reminders.xml <<XML
<?xml version='1.0' encoding='utf-8' standalone='yes' ?>
<map><boolean name="on" value="true" /><boolean name="asked" value="true" /><string name="plan">[{&quot;id&quot;:&quot;a&quot;,&quot;at&quot;:&quot;$now&quot;,&quot;title&quot;:&quot;1시간 뒤 수업&quot;,&quot;text&quot;:&quot;고3 수능 실전반&quot;,&quot;tab&quot;:&quot;schedule&quot;},{&quot;id&quot;:&quot;b&quot;,&quot;at&quot;:&quot;$next&quot;,&quot;title&quot;:&quot;오늘 마감 과제&quot;,&quot;text&quot;:&quot;수능 핵심 어휘 120&quot;,&quot;tab&quot;:&quot;tasks&quot;}]</string></map>
XML
adb push /tmp/reminders.xml /data/data/$app/shared_prefs/classnote_reminders.xml >/dev/null
adb shell "chown $owner:$owner /data/data/$app/shared_prefs/classnote_reminders.xml; restorecon /data/data/$app/shared_prefs/classnote_reminders.xml"
# 로그인하지 않은 앱을 열면 알림 목록을 비우므로 앱은 열지 않는다. 0x20은 강제 종료된 앱에도 전달한다.
adb shell am broadcast -f 32 -a android.intent.action.TIME_SET -n $app/.ReminderReceiver >/dev/null; sleep 4
shown() { adb shell dumpsys notification --noredact | grep -q "android.title=String ($1)" && echo yes || echo no; }
adb shell dumpsys alarm | grep -A3 "$app" | head -8
expect "지난 알림을 바로 띄움" "$(shown '1시간 뒤 수업')"
for i in $(seq 1 30); do [ "$(shown '오늘 마감 과제')" = yes ] && break; sleep 10; done
expect "예약한 시각에 알림이 울림" "$(shown '오늘 마감 과제')"
adb shell cmd statusbar expand-notifications; sleep 3; shot 08-notice
# 가입 초대: 링크로 한 번, 번호와 코드로 한 번 처음부터 연결해 본다.
read -r phone code token < <(node "$(dirname "$0")/invite-fixture.mjs" http://localhost:5173 classnote-local-test)
fresh() { adb shell pm clear $app >/dev/null; adb shell pm grant $app android.permission.POST_NOTIFICATIONS; }
home() { for i in 1 2 3 4 5; do dump | grep -q "내 계정" && { echo yes; return; }; sleep 2; done; echo no; }
adb shell cmd statusbar collapse; fresh
adb shell am start -W -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d "classnote://join/$token" >/dev/null; sleep 5
shot 09-invite; tap "바로 시작하기"; shot 10-invite-home
expect "초대 링크로 바로 로그인" "$(home)"
fresh; adb shell am start -W -n $app/.MainActivity >/dev/null; sleep 5
tap "010-0000-0000"; adb shell input text "$phone"; adb shell input keyevent BACK; sleep 1; tap "내 번호로 시작"; tap "가입 코드가 있어요" scroll; shot 11-code
tap "숫자 6자리"; adb shell input text "$code"; sleep 4; shot 12-code-home
expect "가입 코드로 로그인" "$(home)"
# 명단에 없는 번호: 이름과 소속 반만 골라 가입하면 그 반 수업이 바로 보인다.
fresh; adb shell am start -W -n $app/.MainActivity >/dev/null; sleep 5
tap "010-0000-0000"; adb shell input text 01000007002; adb shell input keyevent BACK; sleep 1; tap "내 번호로 시작"
tap "본인 이름"; adb shell input text Newstudent; adb shell input keyevent BACK; sleep 1
tap "대치/2학년" scroll; shot 13-signup; tap "가입하고 시작하기" scroll; shot 14-signup-home
expect "이름과 소속 반으로 가입" "$(home)"
dump | grep -q "대치/2학년" && ok=yes || ok=no; expect "가입한 반의 수업이 오늘 화면에 보임" $ok
adb logcat -d -b crash > "$out/crash.txt"
grep -q "$app" "$out/crash.txt" && { expect "앱이 꺼지지 않음" no; grep -A12 "$app" "$out/crash.txt" | head -20; } || expect "앱이 꺼지지 않음" yes
exit $failed
