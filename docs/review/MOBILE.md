# Mobile / PWA / GitHub Pages review

Read-only review of main at bc0b5a0: source, config and an existing local `dist/`. Nothing was run and nothing was tried on a phone, so statements about browser behaviour come from knowledge of the browsers, not from a test here.

1. **HIGH** - `src/ui/theme/base.css:12` (with `src/ui/table/table.css:4`, `src/net/ui/tables.ts:9-13`)
   Pull-to-refresh is not switched off for the page. The only guard is `overscroll-behavior: none` on `.tbl`, which has nothing to scroll, and many Chrome versions ignore the property on such a box. A downward drag that starts anywhere except on a rack tile (discards, header, rack edge) can therefore reload the app in Android Chrome, installed or not, and in an iOS Safari tab. A bot game comes back from its save; for an online host the reload fires `pagehide`, closes the room and ends the game for everyone.
   Fix, replace line 12 with:
   ```css
   html { -webkit-text-size-adjust: 100%; }
   html, body { overscroll-behavior-y: none; }
   ```

2. **HIGH** - `src/features/cards/ImportScreen.tsx:84`, `README.md:71`, `src/app/screens/Settings.tsx:141-149`
   On iPhone, a Home Screen app and Safari have separate storage, and links from Messages or Mail open in the browser, not the installed app. A player with the installed app who taps a shared card link and presses "Add to my cards" saves it in Safari; the card never appears in the app. Likewise, cards, stats and a saved game made in Safari before installing do not move over. Nothing tells the player.
   Fix: in `ImportScreen.tsx`, add before the component:
   ```tsx
   const iosBrowserTab = () =>
     (navigator as Navigator & { standalone?: boolean }).standalone === false;
   ```
   and after the `cards-import-head` div (line 84):
   ```tsx
   {code && iosBrowserTab() && (
     <Notice role="status">
       Using the Home Screen app? It keeps its own cards. Copy this link, open the app, then go to My Cards, Import, and paste it there.
     </Notice>
   )}
   ```
   Append to the iPhone hint in Settings and to the README install section: "Install first, then add cards: the Home Screen app does not share cards or saved games with Safari."

3. **HIGH** - `src/app/pwa/register.ts:82`, `src/app/screens/Settings.tsx:173`
   The app never asks for persistent storage and never warns about eviction. Safari deletes a site's script-written storage (localStorage and the offline cache) after 7 days of browser use without a visit to that site. Someone who types in a whole card in a Safari tab and returns weeks later can find it gone. Installed Home Screen apps are not subject to that 7-day rule.
   Fix: at the start of `initPwa()` add
   ```ts
   void navigator.storage?.persist?.().catch(() => {});
   ```
   and change the Settings note to: "Everything is stored on this device only. In Safari, unused data can be deleted after a week: add the app to your Home Screen, or save your cards as files." UNSURE whether `persist()` alone exempts a Safari tab from the 7-day rule, so keep the text as well.

4. **MED** - `src/ui/feedback.ts:26-32`
   Two iOS sound problems. (a) The audio context is created and resumed only when a sound is due, usually from a bot timer rather than a tap, and iOS wants a user gesture. The game stays silent until one of the player's own taps happens to play a sound, and that first sound is dropped too, because `resume()` finishes later. (b) After a call, Siri or a screen lock, iOS can leave the context in the state `'interrupted'`. The code resumes only `'suspended'`, so sound may stay off until a reload.
   Fix, replace lines 26-32:
   ```ts
   function audio(): AudioContext | null {
     if (typeof AudioContext === 'undefined') return null;
     context ??= new AudioContext();
     // iOS also has 'interrupted' (after a call or a screen lock).
     if (context.state !== 'running') void context.resume().catch(() => undefined);
     return context.state === 'running' ? context : null;
   }

   // iOS only starts or restarts audio from inside a tap.
   if (typeof document !== 'undefined') {
     for (const type of ['pointerup', 'keydown']) {
       document.addEventListener(type, () => { if (getSettings().sound) audio(); }, { capture: true, passive: true });
     }
   }
   ```

5. **MED** - `public/manifest.webmanifest:2`
   `id` is resolved against the ORIGIN of `start_url`, not against the manifest's folder. On `https://user.github.io/repo/`, `"./"` therefore becomes `https://user.github.io/`. Every app of that user with the same id (a test copy in a second repository, for example) counts as the same installed app in Chrome. This should be fixed before the first release, because changing the id later makes existing installs a different app.
   Fix: delete the line `"id": "./",`. The id then defaults to the resolved `start_url`, which includes the sub-path.

6. **MED, UNSURE** - `src/app/pwa/sw.template.js:13-19`
   Possible blank app after a deploy. `cache: 'reload'` skips the phone's HTTP cache but not the GitHub Pages CDN. If the CDN returns the new `sw.js` with the previous `./` page, the old HTML is stored beside only the new hashed files. After "Update" the page asks for an old `assets/index-*.js` that is neither cached nor on the server, and it stays broken until the next deploy. I confirmed that nothing checks the two match; I could not check how often the CDN is out of step.
   Fix, replace the install handler:
   ```js
   self.addEventListener('install', (event) => {
     event.waitUntil(
       (async () => {
         const shell = await fetch(new Request(scope, { cache: 'reload' }));
         if (!shell.ok) throw new Error('No page');
         const html = await shell.clone().text();
         // A CDN can still serve the previous page: fail, and the browser tries again later.
         for (const [, file] of html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)) {
           if (!FILES.includes(file)) throw new Error('Page and files are from different versions');
         }
         const cache = await caches.open(CACHE);
         await cache.addAll(FILES.filter((f) => f !== './').map((f) => new Request(new URL(f, scope), { cache: 'reload' })));
         await cache.put(scope, shell);
       })(),
     );
   });
   ```

7. **MED, UNSURE** - `src/ui/table/Rack.tsx:86`
   If the end of a drag is never delivered, `stop.current` stays set: the floating tile remains on screen and every later press returns early, so no tile can be dragged until the rack remounts. A possible trigger is the pressed tile being remounted mid-drag (a new tile re-sorts the rack), since there is no pointer capture and iOS may send the remaining events to the removed node. Found by reading; not reproduced.
   Fix, replace line 86:
   ```ts
   if (event.button !== 0 || !event.isPrimary) return;
   stop.current?.(); // a drag whose end never arrived
   ```

8. **MED** - `src/session/persistence.ts:101-103`, called from `src/session/localSession.ts:690`
   A failed save (storage full or blocked) is ignored. The player gets no warning, and when the phone discards the background tab the game is lost or an older position returns. The card library already reports this case; the game does not.
   Fix: return the result, `export const writeSavedSession = (saved: SavedSession): boolean => saveJson(STORAGE_KEYS.resumableGame, saved);`. In `persist()`, on the first `false`, call a new optional `deps.onSaveFailed?.()`. Have `src/app/game.ts` pass it for new and restored sessions, showing: "This game cannot be saved on this device. If the app closes, it is lost."

9. **MED, UNSURE** - `src/features/cards/parts.tsx:112-121`, `src/features/cards/ShareDialog.tsx:73-76`
   "Save as a file" clicks a `blob:` download link and always says "File saved to your downloads." In an iOS Home Screen app such links have been unreliable (a preview instead of a saved file), so the player may believe there is a backup when there is none. Needs a check on an iPhone.
   Fix: on iOS use the share sheet, which offers "Save to Files", and report success only when it resolves:
   ```ts
   /** true = handed over; false = cancelled. */
   export async function saveTextFile(fileName: string, text: string, type = 'application/json'): Promise<boolean> {
     const file = new File([text], fileName, { type });
     if ('standalone' in navigator && navigator.canShare?.({ files: [file] })) {
       return navigator.share({ files: [file] }).then(() => true, () => false);
     }
     downloadText(fileName, text, type);
     return true;
   }
   ```
   In ShareDialog: `onClick={async () => { if (await saveTextFile(cardFileName(card), JSON.stringify(card, null, 1))) setStatus('File saved.'); }}`

10. **LOW** - `src/app/App.tsx:75`
    The update message also appears in the online lobby. Pressing "Update" there reloads the page and closes the host's room.
    Fix: `{route.name !== 'table' && route.name !== 'online' && <UpdatePrompt />}`. An online game left running while the player looks at Home has the same risk; also hide the prompt while `getActiveGame()` has a remote player.

11. **LOW** - `src/app/pwa/register.ts:34-38`
    The "Update" button can do nothing. If another tab already activated the waiting worker, or a newer deploy replaced it, the message has no effect, no `controllerchange` follows and the page never reloads.
    Fix, replace line 35: `if (!waiting || waiting.state !== 'installed') return location.reload();`

12. **LOW** - `src/app/pwa/register.ts:65-71`
    If the page loads while an update is already installing, `updatefound` has already fired and the update is not offered until a later launch.
    Fix:
    ```ts
    const watch = (worker: ServiceWorker | null) =>
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(worker);
      });
    watch(registration.installing);
    registration.addEventListener('updatefound', () => watch(registration.installing));
    ```

13. **LOW** - `src/app/pwa/register.ts:91-95`, `src/app/pwa/sw.template.js:21-30`
    With two tabs open, "Update" in one deletes the old cache while the other keeps running old code. Opening a screen not loaded yet there (cards, tutorial, online) requests a deleted file and shows "Something went wrong"; "Reload the app" repairs it.
    Fix: in the `controllerchange` handler, when `!reloadRequested`, call `patch({ updateReady: true })` if the page already had a controller at startup (record `const hadController = !!navigator.serviceWorker.controller` in `initPwa`). Together with item 11, the button then reloads that tab.

14. **LOW, UNSURE** - `src/ui/table/Rack.tsx:129-131`
    Dragging the leftmost tile (on Android also the rightmost) starts close to the screen edge, where the system "back" swipe begins. `touch-action: none` does not stop that gesture, so the player may leave the table instead of moving a tile. The game is kept and can be resumed. The rack padding is only 10 px (12 px on small phones).
    Fix: check on a phone first. For iOS Safari, attach a non-passive `touchstart` listener to the rack that calls `preventDefault()` when `touches[0].clientX < 24`, and handle the tap from `pointerup` for those touches, because the click is then suppressed. A web page cannot override Android's system gesture.

15. **LOW, UNSURE** - `index.html:5`
    In Android Chrome the keyboard covers the bottom of the page instead of shrinking it, so Save / Next in "Card as text" and in the hand editor's typing mode can sit behind the keyboard.
    Fix, after a check on a phone: add `, interactive-widget=resizes-content` to the viewport `content`. iOS may ignore it; there the player closes the keyboard first.

16. **LOW** - `src/net/ui/keepAwake.ts:7`
    In iOS Home Screen apps the screen wake lock works only from iOS 18.4. On older versions the request does nothing useful, the host's phone locks while waiting, and the online game stalls for everybody, with no hint why.
    Fix: extend the lobby text at `src/net/ui/Lobby.tsx:414` with "Keep this phone unlocked: if its screen turns off, the game stops for everyone until you are back."

17. **LOW** - `src/ui/table/table.css:4`, `src/ui/theme/base.css:14`
    Browsers without `dvh` (Chrome before 108) drop `height: 100dvh`, so the table has no height and its layout collapses.
    Fix: put the old unit first: `height: 100vh; height: 100dvh;` and `min-height: 100vh; min-height: 100dvh;`.

18. **LOW** - `.github/workflows/deploy.yml:17`
    `cancel-in-progress: true` can cancel a deployment halfway when two pushes come close together. GitHub's own Pages template uses `false` for this reason.
    Fix: `cancel-in-progress: false`.

19. **LOW** - `README.md:54`
    In Way B, "repeat steps 2 and 3" fails at `git checkout -b gh-pages` on the second deploy, because the branch exists (Vite leaves `dist/.git` in place). The later commands still work, but the error looks like a failure.
    Fix: `git checkout -B gh-pages`.
