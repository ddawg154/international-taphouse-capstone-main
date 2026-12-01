# iTAP Trivia 🍻

Live bar trivia in the style of the iTAP draft-list chalkboard: six rounds, a live leaderboard
that refreshes every 3 seconds, and a host panel for fixing scores. Every page works on phones,
tablets and computers.

## First-time setup (Mac)

1. Open this folder in VS Code (**File → Open Folder… → Documents/itap-trivia**).
2. Open the terminal in VS Code (**Terminal → New Terminal**) and run:
   ```bash
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   ```
3. Open `config.py` and **change `ADMIN_PASSWORD`** (default is `itap-admin`).

## Running it on trivia night

- In VS Code open `app.py` and press **F5** (pick “Python Debugger → Python File”), **or** run
  `python app.py` in the terminal, **or** double-click `start_trivia.command` in Finder
  (the first time, run `chmod +x start_trivia.command` in the terminal so your Mac lets it run).
- The terminal prints three links, e.g.:
  | Who | Link |
  |---|---|
  | Teams (phones) | `http://192.168.x.x:5050` |
  | TV / big screen | `http://192.168.x.x:5050/leaderboard` (shows a QR code to join) |
  | You (host) | `http://192.168.x.x:5050/admin` |
  | Spectators | `http://192.168.x.x:5050/watch` |
- Phones must be on the **same Wi-Fi** as the computer running the app.
  The first time, macOS may ask to allow incoming connections for Python — click **Allow**.

### Flow of the night
1. Teams join and name their team. They also get a 4-digit **rejoin code** in case a phone dies.
2. On the admin page, click **Start game** → Round 1 opens.
3. Each team turns in its answers once per round. **The next round unlocks automatically when every
   team has submitted.** If a team walks out, **Remove** them (or click **Force next round**).
4. After round 6 the final standings show everywhere.

### Spectators
Anyone who just wants to follow along can open the `/watch` link (or tap **Spectate without joining**
on the join page). They see the current round, how many teams have turned in, the live leaderboard,
and past rounds with the right answers and how many teams got each one. They can't answer anything
and don't count as a team, so rounds never wait on them. If the questions switch is off,
spectators don't see the questions either.

## Changing the questions each week

Open **`questions.py`**. Each round has a name and 10 questions, one per line:

```python
ROUND_1_NAME = "General Knowledge"
ROUND_1 = [
    ("What is the capital of Australia?", "Canberra"),
    ("Who directed Jaws?", "Steven Spielberg | Spielberg"),   # more than one right answer
    ("How many sides on a hexagon?", "6"),                    # "6" or "six" both count
    ...
]
```

Swap out the questions and answers between the quotes, save, then click **New Game** on the
admin page. That loads the new questions without restarting the app.

## How answers are graded

- **1 point** per correct answer, 0 for wrong.
- **Spelling:** up to **3 characters off** still counts (“Canbera” → Canberra). Capitals, punctuation
  and a leading “the/a/an” are ignored. Short answers get a smaller allowance so “nope” doesn’t
  count for “Hops” (1–2 letters exact, 3–5 letters 1 typo, 6–7 letters 2, 8+ letters 3).
  Turn that off with `SHORT_ANSWER_PROTECTION = False` in `config.py` for a flat 3.
- **Numbers:** digits and words are interchangeable — `11` / `eleven`, `1912` / `nineteen twelve`,
  `2nd` / `second`, `1,000` / `one thousand`. The number itself must be exact (1913 ≠ 1912).
- Extra words are OK (“Pacific Ocean” for “Pacific”).
- Last names only, nicknames, abbreviations: list them as extra answers in `questions.py`.

## Host panel (admin)

- **+1 / −1** or type a new total and press **Set** to change any team’s score.
- Click any answer in the **Answers** grid to flip it right ↔ wrong (marked ✎).
- **Rename** or **Remove** a team (removed teams can be restored).
- **Re-open previous round**, **Force next round**, **New game**.
- **Show questions on players' screens** switch: flip it off and phones only show numbered answer
  boxes (read the questions out loud); flip it back on and the questions reappear. It takes effect
  within a few seconds, anything teams already typed stays put, and it can be changed mid-round.

## Other settings (`config.py`)

| Setting | What it does |
|---|---|
| `REFRESH_SECONDS` | Leaderboard refresh rate (3) |
| `SHOW_SCORES_DURING_ROUND` | `False` hides the current round’s points until it closes |
| `REVEAL_ANSWERS_AFTER_ROUND` | Show teams the right answers after each round |
| `SHOW_QUESTIONS` | Whether the question switch starts on (`True`) or off (`False`) |
| `PORT` | 5050 (5000 is used by AirPlay on Macs) |

Progress is saved to `game_state.json`, so restarting the app mid-game doesn’t lose anything.

**Logo:** save iTAP’s logo as `static/img/logo.png` to replace the chalk “iTAP” wordmark.

## Files

| File | Purpose |
|---|---|
| `questions.py` | **Paste weekly questions here** |
| `config.py` | Password and settings |
| `app.py` | The web server and game rules |
| `answer_checker.py` | Spelling / number grading |
| `templates/`, `static/` | Pages, chalkboard theme, live-update scripts |
