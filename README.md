# Fourth Seat

A phone-friendly American Mahjong game that runs in the browser: play bots, pass one phone around, learn with a
tutorial, and build your own cards. It installs to the home screen and works offline. There is no account and no server
of its own; games, cards and stats are saved on the device.

It ships with an original practice card. It does **not** include, and is not affiliated with, the National Mah Jongg
League card.

## Put it online with GitHub Pages

You need a free [GitHub account](https://github.com/signup). You only do steps 1–3 once. On the free plan the
repository must be **Public**.

**Before you publish:** a public repository shows everything in this folder that Git tracks (including `docs/` and
`design/`) and the name and email address on every saved change (commit). If you do not want your email address
to be public, ask Claude to replace it in the history with your GitHub "noreply" address
(github.com → **Settings → Emails**) **before** step 2.

### Way A (recommended): GitHub builds it for you

1. **Install [GitHub Desktop](https://desktop.github.com/)** and sign in.
2. **Upload the project.** In GitHub Desktop choose **File → Add local repository**, pick the folder that contains
   this README (for example `C:\Users\<you>\Claude-Folders\Mahjong`), and check that **Current branch** says
   `main`. Click **Publish repository**. The **Name** you give here becomes the end of your link (capital letters
   count). **Untick "Keep this code private"** and publish.
3. **Turn on Pages.** Open the repository on github.com, then **Settings → Pages**. Under **Build and deployment**, set
   **Source** to **GitHub Actions**.
4. **Start the first deploy.** (The upload may already have left a run with a red cross, from before Pages was on.
   Ignore it.) Go to the **Actions** tab, click **Deploy to GitHub Pages**, then **Run workflow** on the right, and the green **Run workflow**
   button in the box that opens.
5. Wait for the green tick (about two minutes). Your game is at

   `https://YOUR-USERNAME.github.io/YOUR-REPOSITORY/`

   Send that link to your friends.

The address is also shown under **Settings → Pages**. The app works at any address, including a custom domain
(set it under **Settings → Pages → Custom domain**) or a repository named `YOUR-USERNAME.github.io`. Choose the
address before people start using it: after a rename or a new domain, players must install again and their saved
cards and stats do not follow.

**To update later:** in GitHub Desktop, write a short summary, click **Commit to main**, then **Push origin**. The site
updates by itself. Players see an "A new version is ready" message.

The deploy only happens from the branch called `main`. If a run shows a red cross, the live site stays as it was.
Open the run and click **Re-run failed jobs** once. If it fails again, click the step with the red cross, copy the
last 30 lines and give them to Claude.

### Way B: build on your computer and upload the result

Use this if you do not want to use GitHub Actions. You need [Node.js](https://nodejs.org/) 24 or newer and
[Git](https://git-scm.com/).

1. Create an empty **public** repository on github.com.
2. In a terminal in this folder:

   ```bash
   npm ci
   npm run build
   ```

3. Upload the built `dist` folder to a branch called `gh-pages` (replace the two names). If Git is new on this
   computer, run these once first:

   ```bash
   git config --global user.name "Your Name"
   git config --global user.email "YOUR-GITHUB-NOREPLY-ADDRESS"
   ```

   Then:

   ```bash
   cd dist
   git init
   git checkout -B gh-pages
   git add -A
   git commit -m "Deploy"
   git push -f https://github.com/YOUR-USERNAME/YOUR-REPOSITORY.git gh-pages
   cd ..
   ```

4. On github.com: **Settings → Pages → Source: Deploy from a branch**, branch **gh-pages**, folder **/ (root)**, Save.
5. After a minute or two the game is at `https://YOUR-USERNAME.github.io/YOUR-REPOSITORY/`.

**To update later:** repeat steps 2 and 3.

## Your own card

On the home screen tap **My Cards**.

- **Type it in:** tap **Type in a card** and add the hands one by one. It saves as you go.
- **Import:** tap **Import**, then paste a card link, code or card text and tap **Check card**, or tap
  **Open a card file**. Then tap **Add to my cards**.
- **Use it:** tap the card, then **Use in new games**.
- **Share or back up:** tap the card, then **Share**. You can send or copy a link (the whole card is inside the link),
  copy it as text, or save it as a file.

The official National Mah Jongg League card is copyrighted. Do not add it to this repository or publish it, and share
a typed-in copy only with people who own the card.

## Playing online

On the home screen tap **Online** and type your name. One person taps **Create a room** and sends the link or the
5-letter code. Friends open the link, or type the code and tap **Join room**. Then the host taps **Start game**. Up to
4 people can play; bots fill the empty chairs.

Limits:

- Everyone needs the internet, and everyone should use the same link to the game.
- The host's phone runs the game. If the host closes the app or locks the phone for long, the game stops or ends.
- If a friend drops out, a bot takes over their chair after about 20 seconds until they return.
- Phones are introduced by the free public PeerJS service, which this project does not control and which can be
  down. Some office, school and mobile networks block the connection; try another Wi-Fi or mobile data.

## Your data

Settings, your cards, the game in progress, stats, tutorial progress and your online name are kept in the browser's
storage on each device. Nothing is backed up and there are no analytics. **Settings → Erase everything** removes it.
To keep a card safe, save it as a file (**My Cards** → the card → **Share**).

Online play only: the PeerJS service and Google's STUN server see your network address while connecting, the other
players' devices may see it too, and game messages may pass through PeerJS's relay.

## Installing it on a phone

- **iPhone / iPad:** open the link in Safari, tap **Share**, then **Add to Home Screen**. Install first, then add cards: the Home Screen app does not share cards or saved games with Safari.
- **Android:** open the link in Chrome, open the menu, tap **Install app** (or **Add to Home screen**).

Open it once while online; after that it works without a connection. Saved games, cards and stats stay on that device.

Install first, then add cards: the Home Screen app does not share cards or saved games with Safari.

## Development

```bash
npm ci              # install
npm run dev         # local server with live reload
npm run typecheck   # TypeScript
npm test            # unit tests
npm run e2e         # build, then play it in headless Edge (screenshots in design/shots/e2e/)
npm run build       # production build into dist/
npm run preview     # serve the built app (needed to try offline mode)
node scripts/make-icons.mjs   # regenerate app icons from src/assets/brand/
```

The offline service worker (`src/app/pwa/sw.template.js`) only runs in production builds. All asset paths are relative
and routes are in the URL hash, so the build works under any sub-path.

More: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) (code layout), [`docs/RULES.md`](docs/RULES.md) (game rules).

## Licenses

- Tile art and icons: original, made for this project.
- Display font: Yeseva One, SIL Open Font License 1.1 (`public/display-OFL.txt`).
- React and PeerJS: MIT license; some of PeerJS's dependencies use BSD or ISC (`public/licenses.txt`).
- This project's own code has no open-source license: others may read it on GitHub but have no permission to reuse it.
