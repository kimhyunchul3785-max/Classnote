# 차현종 영어 Android 앱

Android 7.0(API 24) 이상에서 실행되는 CLASSNOTE 앱입니다. Java와 Android 프레임워크로 화면을 구성하고, 학습 데이터는 PC 웹과 같은 HTTPS 서버를 사용합니다.

## Android Studio

이 디렉터리를 프로젝트로 열고 Android SDK 35와 Gradle 8.9로 동기화합니다. Android Studio에서 APK를 빌드하거나 Gradle 8.9의 `gradle assembleDebug` 명령을 실행합니다. 디버그 APK는 `app/build/outputs/apk/debug/app-debug.apk`에 생성됩니다.

## 배포용 APK

공식 Android SDK Platform 35, Build Tools 35.0.0, JDK 17 이상, Python 3, OpenSSL이 설치된 Linux에서 다음과 같이 서명된 버전을 빌드할 수 있습니다.

```sh
ANDROID_HOME=/path/to/sdk \
ANDROID_SIGNING_KEY=/path/to/private-key.pem \
ANDROID_SIGNING_CERT=/path/to/certificate.der \
./build-release.sh ./out/Classnote.apk
```

기존 설치본을 업데이트할 때는 동일한 패키지명과 서명 키를 사용하고 `app/build.gradle`의 버전 코드를 높입니다. 키와 인증서는 저장소 외부에서 관리합니다.
