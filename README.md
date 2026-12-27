# Bracket Game

A "this or that" tournament that runs in your browser. Make a list of things (dog breeds, movies, snacks, anything you like) and pick one of two, matchup by matchup, until a champion is left.

It's for one player and text only. Everything is plain HTML, CSS and JavaScript, so there's nothing to build or install apart from Node, which runs the small local server.

## Features

- **Any list size.** Make a list of 4 to 256 items. If the count isn't a power of 2 (8, 16, 32 …), the game warns you and fills the empty spots with byes, placed at random.
- **Saved lists.** Lists are kept in your browser so you can open them again, edit them, or save a copy under a new name.
- **Voice input.** Speak one item into a field, or dictate the whole list at once. Say "undo" to remove the last item and "stop" to finish.
- **Auto-fill from a topic.** There are 100 built-in topics with 64 items each, in 14 categories. You can fill only the empty slots or replace the whole list.
- **Shuffle.** Put the items in random order before the tournament starts.
- **Two views.**
  - **1v1:** one matchup at a time.
  - **Full bracket:** the whole tournament on one screen. Click any open match to play it.
- **Skip a matchup.** A skipped matchup comes back at the end of its round. You can't move on to the next round until you answer it.
- **Change an earlier pick.** Go back and pick the other item. Only the later matches that depended on that pick are reset.
- **Round-complete messages.** After each round (Round of 16, Quarterfinals …) you see who advanced and what's next.
- **Third-place match.** It's played before the final, and the results show a podium for 1st to 4th place.
- **Google search links.** Every item has a 🔍 link that opens a Google search for it in a new tab.

## Running it

**Windows:** double-click **`Start Bracket Game.bat`**.

**Any OS:**

```sh
node server.js
```

Both start a local server on <http://localhost:5173> and open your browser. You need [Node.js](https://nodejs.org/), but no `npm install`, because the server has no dependencies.

> You can also open `index.html` directly. The game works, but the browser will ask for microphone permission every time you use voice input. When the page is served from localhost, the browser remembers your choice.

Use the same address every time. Saved lists live in that browser's storage for that address, so lists saved at `file://` or on a different port won't show up at `localhost:5173`.

## How to play

1. On the home screen, choose how many items you want, or open a saved list.
2. Type, paste, dictate or auto-fill your items. Pasting several lines splits them across rows.
3. Shuffle if you like, then press **Start**.
4. Pick a winner in each matchup until a champion is left.

### Keyboard shortcuts

| Key | Action |
| --- | --- |
| ← / → | Pick the left or right item |
| S | Skip this matchup |
| Backspace | Go back to the previous matchup |
| Enter (in the editor) | Move to the next row |

## Project structure

```
index.html              Page shell; loads the styles, topic data, bracket logic and app
bracket.js              Bracket logic with no DOM access: byes, rounds, picks, results
app.js                  Screens, editor, voice input and saving
styles.css              White-and-green theme
topics/topics-1..4.js   The 100 built-in topics (window.BRACKET_TOPICS)
tests/                  Tests for the bracket logic and the topic data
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

They also check that every topic has 64 unique items.

### Notes for developers

- **Storage.** Two `localStorage` keys hold the state: `bracketGame.lists` for saved lists and `bracketGame.game` for the tournament in progress.
- **How the bracket is built.** Only the item order and the picks are stored, and the bracket is worked out from them every time. When a pick changes, any later pick that's no longer valid is dropped. That's how changing an earlier pick resets only the matches that depend on it.
- **Byes.** A bye is an empty (`null`) slot in the item list. Each first-round match gets at most one, and a match with a bye resolves on its own.
- **Topics.** Each topic is stored as `[name, emoji, category, "item|item|..."]`. To add a topic, append an entry with that shape to any `topics-*.js` file.
- **Server port.** The port is 5173 by default and can be changed with the `PORT` environment variable. Changing it means a different address, so you won't see the lists saved at the old one.
