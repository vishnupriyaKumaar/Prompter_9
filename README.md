# Prompter 9

Read your script over a live camera preview, record yourself, trim, and download. Built with React, Vite and Tailwind CSS.

## Put it online with Vercel

There is one project and one deployment. The small `api/` folder deploys with it.

1. Sign in to Vercel and open [vercel.com/drop](https://vercel.com/drop).
2. Drag the whole ZIP onto the page. You do not need to unzip it.
3. Choose your team, type a project name, and select **Deploy**.

Vercel recognises the Vite project, builds it and gives you an HTTPS address. That address works on phones, tablets and computers.

**Updating later.** Each drop makes a new project with a new address, and scripts and videos stay with the address they were recorded on. To update the same address, connect the project to GitHub, or run `npx vercel link` once and then `npx vercel --prod` in this folder.

## Install it on an iPhone

Open the address in Safari, tap **Share**, then **Add to Home Screen**. Do this before recording: the installed app keeps its own storage, and Safari can clear a website's data after seven days without a visit.

To keep a video, tap **Download video**, then **Save to Photos**, then **Save Video**.

If voice scrolling does not start in the installed app, open the address in Safari instead. Timed scrolling works in both.

## Storage: 50 GB

The limit is set to 50 GB in `src/modules/storage/db.js`, and Settings shows how much is used. Videos are kept on the device that recorded them, so the device also needs that much room: browsers allow a site roughly 60% of the disk in Chrome, Edge and Safari, and less in some others. If a device allows less than 50 GB, Settings says how much.

With Firebase connected, each account can also keep up to 50 GB of videos in the cloud. Google charges for that by use. The app enforces the cloud limit; Firebase rules cannot add up file sizes by themselves.

## Run it on your computer

Install [Node.js](https://nodejs.org), the current LTS version, then in this folder:

```bash
npm install
npm run dev
```

`npm run dev:phone` serves over HTTPS so a phone on the same Wi-Fi can use its camera. Accept the certificate warning on the phone.

## Connect Firebase (optional)

This adds sign-in, sync between devices, and cloud copies of documents and videos. The app still deploys once, on Vercel.

1. Create a project at [console.firebase.google.com](https://console.firebase.google.com) and add a Web app to it.
2. Turn on **Authentication** (Email/Password, and Google if you want it), **Firestore** and **Storage**. Storage needs the pay-as-you-go Blaze plan.
3. Paste `firestore.rules` into Firestore > Rules, and `storage.rules` into Storage > Rules, and publish both. These rules are what keep each person's data private.
4. Under Authentication > Settings > Authorized domains, add your Vercel address.
5. Copy `.env.example` to `.env.production`, fill it in from Project settings, and deploy again. Firebase web keys are visible in any web app by design, so this file holds no secrets.
6. To open cloud videos for export on another device, put your address in `cors.json` and run `gcloud storage buckets update gs://YOUR_BUCKET --cors-file=cors.json`.

## What each browser can do

| | Chrome and Edge | Safari (Mac, iPhone) | Firefox |
|---|---|---|---|
| Record, pause, trim, download | Yes | Yes | Yes |
| Manual and timed scrolling | Yes | Yes | Yes |
| Voice scrolling and commands | Yes, needs internet | Yes, varies by version | No |
| Upload a folder | Yes | Yes on Mac | Yes on computers |

Voice scrolling uses the browser's own speech recognition on every device, and follows only words that are in the script. If a browser has none, the app watches your lips through the front camera instead.

Some phones give the microphone to one thing at a time. The text then follows you, but the video can come out without sound; the app tells you after the take. The step below fixes that.

### Optional: voice scrolling and sound together on phones

With a [Deepgram](https://deepgram.com) key, phones recognise words from the recording's own sound, so nothing competes for the microphone.

1. Create an account at [console.deepgram.com](https://console.deepgram.com) and make an API key with the **Member** role.
2. In Vercel, open the project, then Settings > Environment Variables. Add `DEEPGRAM_API_KEY` with the key as its value. Never put the key in the code.
3. Redeploy. `https://YOUR-SITE/api/listen` should then show `{"ready":true}`.

Deepgram charges by the minute of sound. Anyone who can open your site can use it, so watch the usage in the Deepgram console. `npm run dev` does not run `api/`, so test this on the Vercel address.

Videos download as MP4 where the browser can encode it, otherwise as WebM.

## How it is organised

```
src/
  modules/
    scripts/     reading PDF, DOC, DOCX, TXT; words, sentences, timing
    prompter/    position engine, layout, drawing, voice matching
    camera/      devices, permissions, two-camera mode, native hook
    recording/   recorder, timeline, trimming and export
    storage/     IndexedDB, Firebase, sync
  components/    shared interface pieces, the moving background
  pages/         the nine screens
tests/           npm test
docs/NATIVE.md   recording both cameras in a native app
```

How the script overlay works: the camera is always recorded clean. The app also logs where the script was at each moment. Choosing **With script** redraws the text into each frame on a canvas during export, so every take can be downloaded both ways.

Recordings are written to disk every second. If the browser closes mid-take, the dashboard offers to recover it.
