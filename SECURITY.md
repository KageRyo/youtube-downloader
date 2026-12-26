# Security Policy

## Supported versions

| Version | Supported |
| --- | --- |
| 1.2.x | Yes. Please check the latest release first. |
| Older versions | No |

## Report a vulnerability

Do not open a public issue. Send a [private report](https://github.com/KageRyo/youtube-downloader/security/advisories/new) with:

- the app version or commit, and the Node.js, yt-dlp and FFmpeg versions
- how you run it (npm or Docker) and the settings that matter
- the steps to reproduce the problem
- what an attacker could do with it

**Never attach `cookies.txt`, browser cookies, `.env` or job links**, in a private report or a public issue. Cookies can give access to your account. Anyone with a job link can download its files until they expire.

## In scope

- Reading or writing files outside a job's own folder, or getting another job's files without its link
- Running commands or adding yt-dlp options through a request
- Making the server fetch an address that is not a YouTube URL
- Uploaded cookies showing up in logs, responses or downloads, or staying on disk after the job is cleaned up
- Script injection in the web page, for example through a video title
- Outdated versions pinned in this repository, such as yt-dlp, FFmpeg, the Node.js image or npm packages, when they have a known security flaw

## Out of scope

- Open access for anyone who can reach the server. The app has no login.
- Flaws in yt-dlp or FFmpeg themselves. Report them to [yt-dlp](https://github.com/yt-dlp/yt-dlp/security) or [FFmpeg](https://ffmpeg.org/security.html).
- Downloads that fail because YouTube changed or your account has no access. Open a normal issue, without cookies or job links.

## Safe deployment

- **Keep it on localhost.** This is the default for both npm and Docker Compose.
- **Sharing it:** the app has no login, so put it behind a reverse proxy that requires login and uses HTTPS. See [Deployment Notes](README.md#deployment-notes).
- **Never set `YTDLP_COOKIES_FROM_BROWSER` on a shared instance.** When YouTube asks for sign-in, the server retries with the cookies from that browser, so other people's downloads could use your account.
- **Treat `cookies.txt` like a password.** Upload it only to a server you run or trust, and delete your copy when you are done.
- **Keep yt-dlp and FFmpeg up to date.** With Docker, update the versions in `Dockerfile` and rebuild. See [Docker Compose](README.md#docker-compose).
