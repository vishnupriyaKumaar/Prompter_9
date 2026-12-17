# Recording with both cameras at once

## In the browser

Studio > Camera settings > **Use both cameras at once** opens the two cameras, checks for about a second that both deliver moving pictures, and combines them on a canvas with the second picture in a corner. If either camera fails or freezes, the app says so and returns to one camera. Code: `src/modules/camera/dual.js`.

Expect this to work on computers with two webcams. Most phone browsers refuse a second camera or freeze the first. No web page can change that, so phones need the native route.

## In a native app

Wrap the web app with [Capacitor](https://capacitorjs.com) and add a small native recorder.

```bash
npm install @capacitor/core @capacitor/cli @capacitor/ios @capacitor/android
npx cap init "Prompter 9" com.yourcompany.prompter9 --web-dir dist
npm run build
npx cap add ios && npx cap add android
npx cap sync
```

Permissions to declare:

- iOS, `Info.plist`: `NSCameraUsageDescription`, `NSMicrophoneUsageDescription`, `NSSpeechRecognitionUsageDescription`
- Android, `AndroidManifest.xml`: `CAMERA`, `RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`

The web side is finished. It looks for `window.Prompter9Native`, and when that exists the studio shows **Record both with the native camera**. Your plugin must provide:

```ts
window.Prompter9Native = {
  // Shows the native recorder. Resolves to null if the user cancels.
  recordDual(options: {
    text: string;   // the script as plain text
    look: object;   // speed, font size, colours: see src/modules/prompter/look.js
  }): Promise<null | {
    url: string;      // an address the web view can fetch, e.g. from Capacitor.convertFileSrc()
    duration: number; // seconds
    width: number;
    height: number;
  }>;
};
```

Native APIs to build it on:

| Platform | API | Check before offering it |
|---|---|---|
| iOS | `AVCaptureMultiCamSession` | `AVCaptureMultiCamSession.isMultiCamSupported` |
| Android | CameraX concurrent camera, or Camera2 | `ProcessCameraProvider.availableConcurrentCameraInfos`, or `CameraManager.getConcurrentCameraIds()` |

The native recorder itself is not part of this project. It needs Xcode or Android Studio and real phones to build and test.

Speech recognition is often missing inside native web views. For voice scrolling there, use a speech plugin and pass its text to `VoiceFollower.feed()` in `src/modules/prompter/voice.js`.
