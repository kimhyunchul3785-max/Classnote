# 차현종 영어 Android 앱

Android 7.0(API 24) 이상에서 실행되는 CLASSNOTE 앱입니다. Java와 Android 프레임워크로 화면을 구성하고, 답안지 촬영에만 Google Play 서비스의 문서 스캔 화면을 씁니다. 학습 데이터는 PC 웹과 같은 HTTPS 서버를 사용합니다.

## Android Studio

이 디렉터리를 프로젝트로 열고 Android SDK 36과 Gradle 8.13로 동기화합니다. Android Studio에서 APK를 빌드하거나 Gradle 8.13의 `gradle assembleDebug` 명령을 실행합니다. 디버그 APK는 `app/build/outputs/apk/debug/app-debug.apk`에 생성됩니다.

## 배포용 APK

공식 Android SDK Platform 36, Build Tools 35.0.0, JDK 17 이상, Gradle 8.13, OpenSSL이 설치된 Linux에서 다음과 같이 서명된 버전을 빌드할 수 있습니다.

```sh
ANDROID_HOME=/path/to/sdk \
ANDROID_SIGNING_KEY=/path/to/private-key.pem \
ANDROID_SIGNING_CERT=/path/to/certificate.der \
./build-release.sh ./out/Classnote.apk
```

답안지 문서 스캔(ML Kit) 라이브러리를 Google Maven에서 받으므로 `dl.google.com`과 `maven.google.com`에 연결할 수 있어야 합니다. 연결할 수 없으면 GitHub의 `Android app` 작업이 만든 `Classnote-android` 파일 안의 `app-release-unsigned.apk`를 받아 두 번째 인자로 넘기면 서명만 합니다.

```sh
./build-release.sh ./out/Classnote.apk ./app-release-unsigned.apk
```

기존 설치본을 업데이트할 때는 동일한 패키지명과 서명 키를 사용하고 `app/build.gradle`의 버전 코드를 높입니다. 키와 인증서는 저장소 외부에서 관리합니다.

## Google Play용 묶음(AAB)

GitHub의 `Android app` 작업이 `app-release.aab`도 만듭니다. 내려받아 업로드 키로 서명한 뒤 Play Console에 올립니다. 올릴 때마다 버전 코드를 높입니다.

```sh
jarsigner -keystore upload.jks -sigalg SHA256withRSA -digestalg SHA-256 app-release.aab upload
```

Play가 최종 서명을 하므로, 직접 나눠 준 APK를 쓰던 휴대폰은 그 앱을 지우고 Play에서 다시 설치해야 합니다.
