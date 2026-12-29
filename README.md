# Bracket Game

A "this or that" tournament that runs in your browser. Make a list of things (dog breeds, movies, snacks, anything you like) and pick one of two, matchup by matchup, until a champion is left.

It's for one player. Many built-in topics come with pictures, and every built-in item has a short description. Everything is plain HTML, CSS and JavaScript, so there's nothing to build or install apart from Node, which runs the small local server.

## Features

- **Any list size.** Make a list of 4 to 256 items. If the count isn't a power of 2 (8, 16, 32 …), the game warns you and fills the empty spots with byes, placed at random.
- **Saved lists, only when you want them.** Starting a tournament doesn't save its list. Press **Save** (or **Save as new**) to keep a list, or tick **Save this list when I start** next to the Start button to save each list you play (it's off by default, and the app remembers your choice). Saved lists stay in your browser so you can open, edit or delete them; **🗑 Delete all** clears them in one go.
- **Backup.** **Export lists** downloads your lists (and any tournament in progress) as a file. **Import lists** adds them back, in any browser, without overwriting or duplicating what's already there.
- **Voice input.** Speak one item into a field, or dictate the whole list at once. Say "undo" to remove the last item and "stop" to finish. Choose the language you speak in from the dropdown next to **Dictate list**; the choice is remembered.
- **Auto-fill from a topic.** There are 225 built-in topics. Many are about Bangladesh: districts, places to visit, rivers, Dhaka neighborhoods, universities, dishes, street food, bhorta & bhaji, sweets & pitha, fruits, fish, cricketers, singers, bands and band songs, music styles & instruments, writers, actors and famous Bangladeshis. Others cover metal and indie bands and engineering (disciplines, marvels, famous engineers, machine parts, electronic components). Each has 64 items, in 14 categories. You can fill only the empty slots or replace the whole list.
- **Shuffle.** Put the items in random order before the tournament starts.
- **Two views.**
  - **1v1:** one matchup at a time.
  - **Full bracket:** the whole tournament on one screen. Click any open match to play it.
- **Skip a matchup.** A skipped matchup comes back at the end of its round. You can't move on to the next round until you answer it.
- **Change an earlier pick.** Go back and pick the other item. Only the later matches that depended on that pick are reset.
- **Round-complete messages.** After each round (Round of 16, Quarterfinals …) you see who advanced and what's next.
- **Exit any time.** **← Exit** on the play screen takes you back home. Your progress is saved after every pick, so **Continue** on the home screen picks up at the same matchup, and **Discard** throws the tournament away.
- **Third-place match.** It's played before the final, and the results show a podium for 1st to 4th place.
- **Pictures.** 16 built-in topics (animals, dog and cat breeds, birds, flowers, food, landmarks, paintings, instruments and more) come with a picture for almost every item: on the matchup cards, the results podium and the champion. Each picture's ⓘ shows its author and license. Use **🖼 Pictures on/off** on the play screen to hide them.
- **Item descriptions.** Every item of every built-in topic has a short one-line description, shown under its name on the matchup cards when you turn on **📝 Descriptions** on the play screen (it starts off, and the app remembers your choice). This also works for items you type yourself, as long as the name matches a topic item.
- **Google search links.** Every item has a 🔍 link that opens a Google search for it in a new tab.

## Running it

**Windows:** double-click **`Start Bracket Game.bat`**.

**Any OS:**

```sh
node server.js
```

Both start a local server on <http://localhost:7461> and open your browser. Add `--no-open` to start it without opening a tab. You need [Node.js](https://nodejs.org/), but no `npm install`, because the server has no dependencies.

> You can also open `index.html` directly. The game works, but the browser will ask for microphone permission every time you use voice input. When the page is served from localhost, the browser remembers your choice.

Use the same address every time. Saved lists live in that browser's storage for that address, so lists saved at `file://` or on a different port won't show up at `localhost:7461`. Use **Export lists** and **Import lists** to move them.

> **Upgrading from an older version?** Older versions ran at `localhost:5173`. The first time you open the new address, the game copies your saved lists (and any tournament in progress) over from the old one automatically. If an old copy of the game is still running, close its window too, so old bookmarks get forwarded to the new address.

## How to play

1. On the home screen, choose how many items you want, or open a saved list.
2. Type, paste, dictate or auto-fill your items. Pasting several lines splits them across rows.
3. Shuffle if you like, then press **Start**.
4. Pick a winner in each matchup until a champion is left. Turn on **📝 Descriptions** if you want a hint about each item, and press **← Exit** to stop and come back later.

### Keyboard shortcuts

| Key | Action |
| --- | --- |
| ← / → | Pick the left or right item |
| S | Skip this matchup |
| Backspace | Go back to the previous matchup |
| Enter (in the editor) | Move to the next row |

## Project structure

```
index.html              Page shell; loads the styles, topics, descriptions, pictures, bracket logic and app
bracket.js              Bracket logic with no DOM access: byes, rounds, picks, results
lists.js                Backup rules: checking and merging imported lists
app.js                  Screens, editor, voice input and saving
styles.css              White-and-green theme
topics/topics-1..10.js  The 225 built-in topics (window.BRACKET_TOPICS)
descriptions/desc-*.js  One-line descriptions for every topic item (window.BRACKET_DESCRIPTIONS)
topics/images.js        Which picture goes with which topic item, with credits (generated)
images/                 About 1,000 pictures for 16 topics, 250 px wide (about 24 MB)
tools/fetch-images.js   Downloads the pictures from Wikipedia and writes topics/images.js
tests/                  Tests for the bracket logic, backups, topics, descriptions and pictures
migrate.html            Hands lists saved at the old address (5173) to the new one
server.js               Static file server on 127.0.0.1, no dependencies
Start Bracket Game.bat  Windows launcher for server.js
```

### Running the tests

```sh
npm test
```

This runs `node --test tests/` with Node's built-in test runner, so there's nothing to install. The tests play thousands of random tournaments of different sizes and check that:
- every item plays and the number of matches is right
- byes are placed correctly and never reach the podium
- changing a pick resets only the matches that depend on it
- skipped matchups return within their round, and later rounds stay locked until it's finished

They also check that importing a backup never loses or duplicates lists and rejects broken files, that every topic has 64 unique items, that every topic item has a one-line description of at most 120 characters, and that every picture exists, belongs to a real topic item and is credited.

### Notes for developers

- **Storage.** Two `localStorage` keys hold the state: `bracketGame.lists` for saved lists and `bracketGame.game` for the tournament in progress. `bracketGame.voiceLang` holds the voice language, `bracketGame.saveOnStart` holds the "Save this list when I start" choice, `bracketGame.pictures` and `bracketGame.descriptions` hold the Pictures and Descriptions switches (pictures start on, descriptions start off), and `bracketGame.migratedFrom5173` records that the move from the old address was done.
- **How the bracket is built.** Only the item order and the picks are stored, and the bracket is worked out from them every time. When a pick changes, any later pick that's no longer valid is dropped. That's how changing an earlier pick resets only the matches that depend on it.
- **Byes.** A bye is an empty (`null`) slot in the item list. Each first-round match gets at most one, and a match with a bye resolves on its own.
- **Topics.** Each topic is stored as `[name, emoji, category, "item|item|..."]`. To add a topic, append an entry with that shape to any `topics-*.js` file, and add its descriptions (`"Topic": { "Item": "description", ... }`) to a `descriptions/desc-*.js` file. The tests fail until every item has one.
- **Pictures.** `tools/fetch-images.js` looks up each item of the topics listed in its `TOPICS` table on Wikipedia, using only freely licensed pictures, and saves a 250 px thumbnail with the author, license and source page. Run `node tools/fetch-images.js --report` to see which article each item matched without downloading; fix wrong matches in `OVERRIDES` (an article name, a specific `File:` on Wikimedia Commons, or `null` for no picture). Running it again only fetches what's missing. It makes at most one request a second, as Wikipedia asks of scripts, so a full run takes 30–45 minutes. Any list item whose name matches a topic item gets that picture, even in a list you typed yourself.
- **Server port.** The port is 7461 by default and can be changed with the `PORT` environment variable. Changing it means a different address, so export your lists first and import them at the new one.
- **Moving from the old address.** While port 5173 is free, the server also listens there. It serves only `migrate.html` and sends every other request to the new address. The game at the new address loads that page in a hidden frame once, and the page sends back the lists saved for the old address with `postMessage`. Both sides check the other's address before trusting a message.
- **Already running?** A second launch checks `/__bracket-game` to tell whether the program on the port is really the game. If it is, it just opens the browser; if not, it explains that the port is taken.
