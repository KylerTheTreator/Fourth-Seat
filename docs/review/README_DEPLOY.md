# README and deploy review

Read-only review of main at 5aa0f11: README, package.json, vite config, workflow, scripts, public/, index.html and the code behind the labels quoted below. Nothing was run, and no GitHub or phone step was tried. Items already in MOBILE.md (including items 2, 18 and 19 on iPhone storage, workflow cancelling and Way B redeploys) are not repeated.

1. **HIGH** - `README.md:12,19`
   The steps make the whole repository public without saying what that includes. All 150 commits carry the owner's personal email address as author, and docs/, design/ and the team notes are published too. A public repository cannot reliably be un-published.
   If GitHub's "Block command line pushes that expose my email" setting is on, the first push is also rejected (error GH007).
   Fix: add after line 13:
   ```markdown
   **Before you publish:** a public repository shows everything in this folder that Git tracks (including `docs/` and
   `design/`) and the name and email address on every saved change (commit). If you do not want your email address
   to be public, ask Claude to replace it in the history with your GitHub "noreply" address
   (github.com → **Settings → Emails**) **before** step 2.
   ```

2. **MED** - `README.md` (missing section; the intro only says "build your own cards")
   Nothing explains how to add your own card, keep a backup or share it.
   Fix: add before "## Installing it on a phone":
   ```markdown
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
   ```

3. **MED** - `README.md:3` (missing section)
   Online play is not mentioned at all, so the owner does not know it exists, how to start it or why it can fail. The intro's "There is no server" also reads as "nothing leaves the phone", while online play uses the public PeerJS service.
   Fix: in line 4 replace "There is no server and no account; everything is saved on the device." with "There is no account and no server of its own; games, cards and stats are saved on the device." Add a section:
   ```markdown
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
   ```

4. **MED** - `README.md:71`
   What is stored, where, and what is sent out is covered by one sentence. Data is tied to the web address, so renaming the repository or adding a custom domain makes every player's cards and stats appear to be gone, and nothing warns of this.
   Fix: add a section:
   ```markdown
   ## Your data

   Settings, your cards, the game in progress, stats, tutorial progress and your online name are kept in the browser's
   storage on each device. Nothing is backed up and there are no analytics. **Settings → Erase everything** removes it.
   To keep a card safe, save it as a file (**My Cards** → the card → **Share**).

   Online play only: the PeerJS service and Google's STUN server see your network address while connecting, the other
   players' devices may see it too, and game messages may pass through PeerJS's relay.
   ```

5. **MED** - `README.md:31-33`, `.github/workflows/deploy.yml:30-32`
   The workflow runs the type check and all tests before publishing, so one slow or flaky test stops the deploy. The README only says to "see which step failed", which gives a non-developer nothing to do.
   Fix, replace lines 32-33 with:
   ```markdown
   The deploy only happens from the branch called `main`. If a run shows a red cross, the live site stays as it was.
   Open the run and click **Re-run failed jobs** once. If it fails again, click the step with the red cross, copy the
   last 30 lines and give them to Claude.
   ```

6. **MED** - `README.md` (missing), `src/assets/fonts/display-OFL.txt`, `vite.config.ts:11`
   There is no licence information. The published site serves the Yeseva One font without its OFL text (only the woff2 reaches dist/), and no third-party notices for React and PeerJS were found in the built scripts (no `@license` comment in `dist/assets/*.js`, checked in the existing dist/).
   Fix: copy `src/assets/fonts/display-OFL.txt` to `public/display-OFL.txt`; add a `public/licenses.txt` containing the licence texts of react, react-dom, scheduler, peerjs and its dependencies; add to the README:
   ```markdown
   ## Licences

   - Tile art and icons: original, made for this project.
   - Display font: Yeseva One, SIL Open Font License 1.1 (`public/display-OFL.txt`).
   - React and PeerJS: MIT licence; some of PeerJS's dependencies use BSD or ISC (`public/licenses.txt`).
   - This project's own code has no open-source licence: others may read it on GitHub but have no permission to reuse it.
   ```
   UNSURE: the OFL reserves the name "Yeseva" for unmodified fonts, and the file may be a subset (17 KB). I could not read inside the woff2 to check its internal name or whether it carries the licence text.

7. **MED** - `README.md:16-18`
   "Pick this folder" does not say which folder, and the step does not say what the repository will be called, which decides the link. A first-time user can also pick the wrong folder among the project's worktrees.
   Fix, replace step 2 with:
   ```markdown
   2. **Upload the project.** In GitHub Desktop choose **File → Add local repository**, pick the folder that contains
      this README (for example `C:\Users\<you>\Claude-Folders\Mahjong`), and check that **Current branch** says
      `main`. Click **Publish repository**. The **Name** you give here becomes the end of your link (capital letters
      count). **Untick "Keep this code private"** and publish.
   ```

8. **LOW** - `README.md:22-27`
   The "Run workflow" button is a two-click menu, and the steps do not say where to find the address if the owner loses it. A repository renamed later, a custom domain and a `USERNAME.github.io` repository are not covered (the build itself works for all three, because all paths are relative).
   Fix, replace "then **Run workflow**." with "then **Run workflow** on the right, and the green **Run workflow** button in the box that opens." and add after line 27:
   ```markdown
   The address is also shown under **Settings → Pages**. The app works at any address, including a custom domain
   (set it under **Settings → Pages → Custom domain**) or a repository named `YOUR-USERNAME.github.io`. Choose the
   address before people start using it: after a rename or a new domain, players must install again and their saved
   cards and stats do not follow.
   ```

9. **LOW** - `README.md:35-52`
   Way B fails at `git commit` on a freshly installed Git ("Please tell me who you are").
   Fix: add before the step 3 code block: "If Git is new on this computer, run these once first:" followed by
   ```bash
   git config --global user.name "Your Name"
   git config --global user.email "YOUR-GITHUB-NOREPLY-ADDRESS"
   ```

10. **LOW, UNSURE** - `src/net/peer.ts:30-32`
    The app tells a player whose connection fails that it has no relay (TURN) server. `new Peer()` is called without a config, and PeerJS's default config appears to include its own TURN servers (`eu-0`/`us-0.turn.peerjs.com`, found in node_modules/peerjs). I did not check whether they work.
    Fix: change `BLOCKED_MESSAGE` to: 'The two devices could not connect. Some networks (office, school, some mobile carriers) block this. Try the same Wi-Fi, or switch to mobile data.'
