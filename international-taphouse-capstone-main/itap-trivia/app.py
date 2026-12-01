import importlib
import json
import os
import random
import socket
import string
import threading
import time
import uuid
from functools import wraps

from flask import (Flask, jsonify, redirect, render_template, request,
                   session, url_for)

import answer_checker
import config
import questions

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
STATE_PATH = os.path.join(BASE_DIR, config.STATE_FILE)

app = Flask(__name__)
app.secret_key = config.SECRET_KEY

lock = threading.RLock()


def load_rounds():
    importlib.reload(questions)
    rounds = []
    for i, r in enumerate(questions.ROUNDS):
        qs = []
        for item in r.get("questions", []):
            if isinstance(item, dict):
                qs.append({"q": str(item["q"]), "a": item["a"]})
            else:
                question, answer = item
                qs.append({"q": str(question), "a": answer})
        if not qs:
            raise ValueError(f"Round {i + 1} has no questions")
        rounds.append({"name": r.get("name", f"Round {i + 1}"), "questions": qs})
    if not rounds:
        raise ValueError("questions.py has no rounds")
    return rounds


def new_state():
    return {
        "game_id": uuid.uuid4().hex,
        "title": getattr(questions, "TRIVIA_NIGHT_TITLE", "Trivia Night"),
        "status": "lobby",
        "current_round": 0,
        "rounds": load_rounds(),
        "teams": {},
        "answers": {},
        "show_questions": config.SHOW_QUESTIONS,
        "updated": time.time(),
    }


def save():
    state["updated"] = time.time()
    tmp = STATE_PATH + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(state, f, indent=1)
    os.replace(tmp, STATE_PATH)


def load_saved():
    if os.path.exists(STATE_PATH):
        try:
            with open(STATE_PATH, encoding="utf-8") as f:
                return json.load(f)
        except (OSError, ValueError):
            pass
    return None


state = load_saved() or new_state()
questions_error = None


def show_questions():
    return bool(state.get("show_questions", config.SHOW_QUESTIONS))


def answer_is_correct(ans):
    return ans["override"] if ans.get("override") is not None else ans["auto"]


def scored_rounds(public=True):
    if not public or config.SHOW_SCORES_DURING_ROUND or state["status"] == "finished":
        return range(len(state["rounds"]))
    return range(state["current_round"])


def team_round_score(team_id, r):
    sub = state["answers"].get(str(r), {}).get(team_id)
    if not sub:
        return None
    return sum(1 for a in sub["answers"] if answer_is_correct(a))


def leaderboard(public=True):
    counted = set(scored_rounds(public))
    rows = []
    for tid, t in state["teams"].items():
        if not t["active"]:
            continue
        per_round = []
        for r in range(len(state["rounds"])):
            s = team_round_score(tid, r) if r in counted else None
            per_round.append(s)
        earned = sum(s for s in per_round if s)
        rows.append({
            "id": tid, "name": t["name"], "rounds": per_round,
            "earned": earned, "adjustment": t["adjustment"],
            "score": earned + t["adjustment"],
        })
    rows.sort(key=lambda x: (-x["score"], x["name"].lower()))
    rank, prev = 0, None
    for i, row in enumerate(rows):
        if row["score"] != prev:
            rank, prev = i + 1, row["score"]
        row["rank"] = rank
    return rows


def active_team_ids():
    return [tid for tid, t in state["teams"].items() if t["active"]]


def waiting_on():
    if state["status"] != "playing":
        return []
    subs = state["answers"].get(str(state["current_round"]), {})
    return [state["teams"][t]["name"] for t in active_team_ids() if t not in subs]


def maybe_advance():
    if state["status"] != "playing" or not active_team_ids():
        return
    if not waiting_on():
        advance_round()


def advance_round():
    if state["current_round"] + 1 >= len(state["rounds"]):
        state["status"] = "finished"
    else:
        state["current_round"] += 1


def rejoin_code():
    return "".join(random.choices(string.digits, k=4))


def common_ctx():
    return {
        "title": state["title"],
        "location": config.LOCATION_NAME,
        "refresh_ms": int(config.REFRESH_SECONDS * 1000),
        "logo": os.path.exists(os.path.join(BASE_DIR, "static", "img", "logo.png")),
    }


def current_team():
    tid = session.get("team_id")
    if session.get("game_id") != state["game_id"] or tid not in state["teams"]:
        return None
    team = state["teams"][tid]
    return (tid, team) if team["active"] else None


@app.route("/", methods=["GET", "POST"])
def join():
    error = None
    if current_team():
        return redirect(url_for("play"))
    if request.method == "POST":
        name = " ".join(request.form.get("team_name", "").split())[:32]
        code = request.form.get("code", "").strip()
        with lock:
            existing = next((tid for tid, t in state["teams"].items()
                             if t["name"].lower() == name.lower()), None)
            if not name:
                error = "Chalk in a team name first."
            elif existing:
                t = state["teams"][existing]
                if code and code == t["code"]:
                    t["active"] = True
                    session["team_id"], session["game_id"] = existing, state["game_id"]
                    save()
                    return redirect(url_for("play"))
                error = ("That team name is taken. If it's your team, enter your "
                         "4-digit rejoin code.")
            elif state["status"] == "finished":
                error = "Tonight's game is over - see you next week!"
            else:
                tid = uuid.uuid4().hex[:10]
                state["teams"][tid] = {
                    "name": name, "code": rejoin_code(), "adjustment": 0,
                    "active": True, "joined": time.time(),
                }
                session["team_id"], session["game_id"] = tid, state["game_id"]
                save()
                return redirect(url_for("play"))
    return render_template("join.html", error=error, status=state["status"],
                           **common_ctx())


@app.route("/play")
def play():
    me = current_team()
    if not me:
        return redirect(url_for("join"))
    return render_template("play.html", team_name=me[1]["name"],
                           code=me[1]["code"], **common_ctx())


@app.route("/leave", methods=["POST"])
def leave():
    session.pop("team_id", None)
    return redirect(url_for("join"))


@app.route("/leaderboard")
def big_leaderboard():
    return render_template("leaderboard.html", join_url=join_url(), **common_ctx())


@app.route("/watch")
def watch():
    return render_template("watch.html", join_url=join_url(), **common_ctx())


@app.route("/api/watch")
def api_watch():
    with lock:
        status = state["status"]
        r = state["current_round"]
        visible = show_questions()
        data = {
            "game_id": state["game_id"],
            "status": status,
            "title": state["title"],
            "current_round": r,
            "total_rounds": len(state["rounds"]),
            "round_names": [x["name"] for x in state["rounds"]],
            "leaderboard": leaderboard(public=True),
            "waiting_on": waiting_on(),
            "team_count": len(active_team_ids()),
            "show_questions": visible,
        }
        if status == "playing":
            rnd = state["rounds"][r]
            subs = state["answers"].get(str(r), {})
            data["round"] = {
                "index": r, "name": rnd["name"],
                "count": len(rnd["questions"]),
                "questions": [q["q"] for q in rnd["questions"]] if visible else [],
                "submitted": len([t for t in active_team_ids() if t in subs]),
            }
        closed = range(len(state["rounds"])) if status == "finished" \
            else range(r if status == "playing" else 0)
        past = []
        for i in closed:
            rnd = state["rounds"][i]
            subs = [s for tid, s in state["answers"].get(str(i), {}).items()
                    if tid in state["teams"] and state["teams"][tid]["active"]]
            items = []
            for qi, q in enumerate(rnd["questions"]):
                items.append({
                    "q": q["q"],
                    "answer": answer_checker.accepted_answers(q["a"])[0]
                    if config.REVEAL_ANSWERS_AFTER_ROUND else None,
                    "right": sum(1 for s in subs if answer_is_correct(s["answers"][qi])),
                })
            past.append({"index": i, "name": rnd["name"], "items": items,
                         "teams": len(subs)})
        data["past"] = past
        return jsonify(data)


@app.route("/api/state")
def api_state():
    with lock:
        me = current_team()
        r = state["current_round"]
        data = {
            "game_id": state["game_id"],
            "status": state["status"],
            "title": state["title"],
            "current_round": r,
            "total_rounds": len(state["rounds"]),
            "round_names": [x["name"] for x in state["rounds"]],
            "leaderboard": leaderboard(public=True),
            "waiting_on": waiting_on(),
            "team_count": len(active_team_ids()),
            "show_questions": show_questions(),
            "updated": state["updated"],
        }
        if me:
            tid, team = me
            data["me"] = {"id": tid, "name": team["name"]}
            if state["status"] == "playing":
                rnd = state["rounds"][r]
                visible = show_questions()
                data["round"] = {
                    "index": r, "name": rnd["name"],
                    "count": len(rnd["questions"]),
                    "questions": [q["q"] if visible else "" for q in rnd["questions"]],
                    "submitted": tid in state["answers"].get(str(r), {}),
                }
            closed = range(len(state["rounds"])) if state["status"] == "finished" \
                else range(r if state["status"] == "playing" else 0)
            results = []
            for i in closed:
                sub = state["answers"].get(str(i), {}).get(tid)
                rnd = state["rounds"][i]
                items = []
                for qi, q in enumerate(rnd["questions"]):
                    a = sub["answers"][qi] if sub else None
                    items.append({
                        "q": q["q"],
                        "given": a["text"] if a else "",
                        "correct": bool(a and answer_is_correct(a)),
                        "answer": answer_checker.accepted_answers(q["a"])[0]
                        if config.REVEAL_ANSWERS_AFTER_ROUND else None,
                    })
                results.append({"index": i, "name": rnd["name"], "items": items,
                                "score": sum(1 for x in items if x["correct"])})
            data["results"] = results
        return jsonify(data)


@app.route("/api/submit", methods=["POST"])
def api_submit():
    payload = request.get_json(silent=True) or {}
    with lock:
        me = current_team()
        if not me:
            return jsonify(ok=False, error="Your team isn't in this game - rejoin."), 403
        tid = me[0]
        if state["status"] != "playing":
            return jsonify(ok=False, error="No round is open right now."), 400
        r = state["current_round"]
        if payload.get("round") != r:
            return jsonify(ok=False, error="That round is already closed."), 409
        subs = state["answers"].setdefault(str(r), {})
        if tid in subs:
            return jsonify(ok=False, error="You already turned in this round."), 409
        qs = state["rounds"][r]["questions"]
        given = list(payload.get("answers") or [])
        given += [""] * (len(qs) - len(given))
        subs[tid] = {
            "submitted_at": time.time(),
            "answers": [{
                "text": str(g)[:120].strip(),
                "auto": answer_checker.is_correct(g, q["a"]),
                "override": None,
            } for g, q in zip(given, qs)],
        }
        maybe_advance()
        save()
    return jsonify(ok=True)


def admin_required(fn):
    @wraps(fn)
    def wrapper(*a, **kw):
        if not session.get("admin"):
            if request.path.startswith("/api/"):
                return jsonify(ok=False, error="Not logged in"), 401
            return redirect(url_for("admin_login"))
        return fn(*a, **kw)
    return wrapper


@app.route("/admin/login", methods=["GET", "POST"])
def admin_login():
    error = None
    if request.method == "POST":
        if request.form.get("password") == config.ADMIN_PASSWORD:
            session["admin"] = True
            return redirect(url_for("admin"))
        error = "Wrong password."
    return render_template("admin_login.html", error=error, **common_ctx())


@app.route("/admin/logout", methods=["POST"])
def admin_logout():
    session.pop("admin", None)
    return redirect(url_for("admin_login"))


@app.route("/admin")
@admin_required
def admin():
    return render_template("admin.html", join_url=join_url(), **common_ctx())


@app.route("/api/admin/state")
@admin_required
def api_admin_state():
    with lock:
        board = leaderboard(public=False)
        rounds = []
        for i, rnd in enumerate(state["rounds"]):
            subs = state["answers"].get(str(i), {})
            rounds.append({
                "name": rnd["name"],
                "questions": [{"q": q["q"],
                               "answers": answer_checker.accepted_answers(q["a"])}
                              for q in rnd["questions"]],
                "submissions": {
                    tid: [{"text": a["text"], "correct": answer_is_correct(a),
                           "overridden": a.get("override") is not None}
                          for a in s["answers"]]
                    for tid, s in subs.items()
                },
            })
        teams = {tid: {"name": t["name"], "code": t["code"], "active": t["active"]}
                 for tid, t in state["teams"].items()}
        return jsonify({
            "status": state["status"], "current_round": state["current_round"],
            "total_rounds": len(state["rounds"]), "title": state["title"],
            "leaderboard": board, "rounds": rounds, "teams": teams,
            "waiting_on": waiting_on(), "questions_error": questions_error,
            "show_questions": show_questions(),
        })


@app.route("/api/admin/<action>", methods=["POST"])
@admin_required
def api_admin_action(action):
    global state, questions_error
    p = request.get_json(silent=True) or {}
    with lock:
        if action == "start":
            if state["status"] == "lobby":
                state["status"] = "playing"
                state["current_round"] = 0

        elif action == "next_round":
            if state["status"] == "playing":
                advance_round()
            elif state["status"] == "lobby":
                state["status"] = "playing"

        elif action == "reopen_round":
            if state["status"] == "finished":
                state["status"] = "playing"
            elif state["current_round"] > 0:
                state["current_round"] -= 1

        elif action == "new_game":
            try:
                keep = show_questions()
                state = new_state()
                state["show_questions"] = keep
                questions_error = None
            except Exception as e:
                questions_error = f"{type(e).__name__}: {e}"
                return jsonify(ok=False, error="questions.py problem - " + questions_error), 400

        elif action == "set_show_questions":
            state["show_questions"] = bool(p.get("show"))

        elif action == "set_score":
            t = state["teams"].get(p.get("team_id"))
            row = next((r for r in leaderboard(False) if r["id"] == p.get("team_id")), None)
            if not t or row is None:
                return jsonify(ok=False, error="Unknown team"), 404
            try:
                target = int(p.get("score"))
            except (TypeError, ValueError):
                return jsonify(ok=False, error="Score must be a whole number"), 400
            t["adjustment"] = target - row["earned"]

        elif action == "adjust":
            t = state["teams"].get(p.get("team_id"))
            if not t:
                return jsonify(ok=False, error="Unknown team"), 404
            t["adjustment"] += int(p.get("delta", 0))

        elif action == "toggle_answer":
            sub = state["answers"].get(str(p.get("round")), {}).get(p.get("team_id"))
            if not sub:
                return jsonify(ok=False, error="No submission"), 404
            a = sub["answers"][int(p.get("question"))]
            new_val = not answer_is_correct(a)
            a["override"] = None if new_val == a["auto"] else new_val

        elif action == "remove_team":
            t = state["teams"].get(p.get("team_id"))
            if t:
                t["active"] = False
                maybe_advance()

        elif action == "restore_team":
            t = state["teams"].get(p.get("team_id"))
            if t:
                t["active"] = True

        elif action == "rename_team":
            t = state["teams"].get(p.get("team_id"))
            name = " ".join(str(p.get("name", "")).split())[:32]
            if t and name:
                t["name"] = name
        else:
            return jsonify(ok=False, error="Unknown action"), 404
        save()
    return jsonify(ok=True)


def lan_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except OSError:
        return "127.0.0.1"


def join_url():
    host = request.host if request else f"{lan_ip()}:{config.PORT}"
    if host.startswith(("127.0.0.1", "localhost")):
        host = f"{lan_ip()}:{config.PORT}"
    # Behind the secure Cloudflare link (start-website.command) the visitor used https.
    scheme = "https" if request and request.headers.get("X-Forwarded-Proto") == "https" else "http"
    return f"{scheme}://{host}/"


@app.context_processor
def inject_watch_url():
    return {"watch_url": join_url() + "watch"}


if __name__ == "__main__":
    ip = lan_ip()
    bar = "=" * 58
    print(f"\n{bar}\n  iTAP TRIVIA is running!\n{bar}")
    print(f"  Teams join at:   http://{ip}:{config.PORT}")
    print(f"  Big-screen board: http://{ip}:{config.PORT}/leaderboard")
    print(f"  Spectators:      http://{ip}:{config.PORT}/watch")
    print(f"  Host / admin:    http://{ip}:{config.PORT}/admin")
    print(f"  Admin password:  (set in config.py)")
    print(f"{bar}\n  Press CTRL+C to stop.\n")
    app.run(host=config.HOST, port=config.PORT, debug=False, threaded=True)
