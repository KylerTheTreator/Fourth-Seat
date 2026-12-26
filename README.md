# Fourth Seat

A phone-friendly American Mahjong game that runs in the browser: play bots, pass one phone around, learn with a
tutorial, and build your own cards. It installs to the home screen and works offline. There is no server and no
account; everything is saved on the device.

It ships with an original practice card. It does **not** include, and is not affiliated with, the National Mah Jongg
League card.

## Put it online with GitHub Pages

You need a free [GitHub account](https://github.com/signup). You only do steps 1–3 once. On the free plan the
repository must be **Public**.

### Way A (recommended): GitHub builds it for you

1. **Install [GitHub Desktop](https://desktop.github.com/)** and sign in.
2. **Upload the project.** In GitHub Desktop choose **File → Add local repository**, pick this folder, then click
   **Publish repository**. **Untick "Keep this code private"** and publish.
3. **Turn on Pages.** Open the repository on github.com, then **Settings → Pages**. Under **Build and deployment**, set
   **Source** to **GitHub Actions**.
4. **Start the first deploy.** (The upload may already have left a run with a red cross, from before Pages was on.
   Ignore it.) Go to the **Actions** tab, click **Deploy to GitHub Pages**, then **Run workflow**.
5. Wait for the green tick (about two minutes). Your game is at

   `https://YOUR-USERNAME.github.io/YOUR-REPOSITORY/`

   Send that link to your friends.

**To update later:** in GitHub Desktop, write a short summary, click **Commit to main**, then **Push origin**. The site
updates by itself. Players see an "A new version is ready" message.

The deploy only happens from the branch called `main`. If a run shows a red cross, open it to see which step failed;
the live site stays as it was.

### Way B: build on your computer and upload the result

Use this if you do not want to use GitHub Actions. You need [Node.js](https://nodejs.org/) 24 or newer and
[Git](https://git-scm.com/).

1. Create an empty **public** repository on github.com.
2. In a terminal in this folder:

   ```bash
   npm ci
   npm run build
   ```

3. Upload the built `dist` folder to a branch called `gh-pages` (replace the two names):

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

## Installing it on a phone

- **iPhone / iPad:** open the link in Safari, tap **Share**, then **Add to Home Screen**.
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
