from flask import Flask, render_template, request, jsonify
import random

app = Flask(__name__)

# ===== SETTINGS =====
MAX_LEVELS = 5
MAX_HP = 5

# ===== GAME STATE =====
game_state = {}

def random_pos(exclude, size):
    """Generate random position not in exclude list."""
    while True:
        p = [random.randint(0, size - 1), random.randint(0, size - 1)]
        if p not in exclude:
            return p

def distance(a, b):
    """Manhattan distance for fog of war."""
    return abs(a[0] - b[0]) + abs(a[1] - b[1])

def move_monster(player, monster):
    """Monster moves one step vertically OR horizontally toward player."""
    if monster[0] != player[0] and monster[1] != player[1]:
        if random.choice([True, False]):
            monster[0] += 1 if monster[0] < player[0] else -1
        else:
            monster[1] += 1 if monster[1] < player[1] else -1
    else:
        if monster[0] != player[0]:
            monster[0] += 1 if monster[0] < player[0] else -1
        elif monster[1] != player[1]:
            monster[1] += 1 if monster[1] < player[1] else -1
    return monster

def start_level(level):
    size = 5 + level
    num_treasures = 2 + level
    num_traps = 1 + level
    num_potions = max(1, 3 - level // 2)
    radius = max(1, 3 - level // 2)

    player = [0, 0]
    monsters = [random_pos([player], size) for _ in range(1 + (level // 2))]
    fast_monsters = set()
    if level >= 4:
        fast_monsters.add(0)
    if level == MAX_LEVELS:
        fast_monsters.update(range(len(monsters)))

    treasures = [random_pos([player] + monsters, size) for _ in range(num_treasures)]
    traps = [random_pos([player] + monsters + treasures, size) for _ in range(num_traps)]
    potions = [random_pos([player] + monsters + treasures + traps, size) for _ in range(num_potions)]
    sword = random_pos([player] + monsters + treasures + traps + potions, size)  # NEW
    return {
    "level": level,
    "size": size,
    "radius": radius,
    "hp": game_state.get("hp", 3) if level > 1 else 3,
    "score": game_state.get("score", 0) if level > 1 else 0,
    "player": player,
    "monsters": monsters,
    "fast_monsters": list(fast_monsters),
    "treasures": treasures,
    "traps": traps,
    "potions": potions,
    "sword": sword,
    "has_sword": False,
    "sword_used": False,  # 👈 add here
    "status": "playing"
}

def visible_map(state):
    size = state["size"]
    radius = state["radius"]
    player = state["player"]

    grid = []
    for y in range(size):
        row = []
        for x in range(size):
            pos = [x, y]
            if distance(player, pos) <= radius:
                if pos == player:
                    row.append("🧍")
                elif pos in state["monsters"]:
                    row.append("👹")
                elif pos in state["treasures"]:
                    row.append("💎")
                elif pos in state["traps"]:
                    row.append("⚠️")
                elif pos in state["potions"]:
                    row.append("🍷")
                elif pos == state.get("sword"):
                    row.append("🗡")
                else:
                    row.append("⬜")
            else:
                row.append("░░")
        grid.append(row)
    return grid

@app.route("/")
def index():
    return render_template("index.html")

@app.route("/state")
def state():
    return jsonify({
        "grid": visible_map(game_state),
        "hp": game_state["hp"],
        "score": game_state["score"],
        "level": game_state["level"],
        "status": game_state["status"],
        "has_sword": game_state.get("has_sword", False),
        "sword_used": game_state.get("sword_used", False),
        "size": game_state["size"],     
        "max_hp": MAX_HP, 
    })


@app.route("/start", methods=["POST"])
def start():
    global game_state
    game_state = start_level(1)
    game_state["hp"] = 3       # reset HP for new game
    game_state["score"] = 0    # reset score for new game
    game_state["status"] = "playing" 
    return jsonify(success=True)

@app.route("/move", methods=["POST"])
def move():
    global game_state
    if game_state["status"] != "playing":
        return jsonify(success=False)
    game_state["sword_used"] = False

    direction = request.json.get("dir")
    size = game_state["size"]

    # Player movement
    if direction == "N":
        game_state["player"][1] = max(0, game_state["player"][1] - 1)
    elif direction == "S":
        game_state["player"][1] = min(size - 1, game_state["player"][1] + 1)
    elif direction == "E":
        game_state["player"][0] = min(size - 1, game_state["player"][0] + 1)
    elif direction == "W":
        game_state["player"][0] = max(0, game_state["player"][0] - 1)

    # Treasure pickup
    if game_state["player"] in game_state["treasures"]:
        game_state["score"] += 10
        game_state["treasures"].remove(game_state["player"])

    # Trap trigger
    if game_state["player"] in game_state["traps"]:
        game_state["hp"] -= 1
        if game_state["hp"] < 0:              # 👈 clamp
            game_state["hp"] = 0
        game_state["traps"].remove(game_state["player"])

    # Potion pickup
    if game_state["player"] in game_state["potions"]:
        if game_state["hp"] < MAX_HP:
            game_state["hp"] += 1
        game_state["potions"].remove(game_state["player"])

    # Sword pickup
    if game_state["player"] == game_state["sword"]:
        game_state["has_sword"] = True
        game_state["sword_used"] = False
        game_state["sword"] = None

    # Monster movement
    for i, m in enumerate(game_state["monsters"]):
        m = move_monster(game_state["player"], m)
        if i in game_state["fast_monsters"]:
            m = move_monster(game_state["player"], m)

        if game_state["player"] == m:
            if game_state["has_sword"]:
                game_state["monsters"][i] = random_pos(
                    [game_state["player"]] + game_state["monsters"], size
                )
                game_state["has_sword"] = False
                game_state["sword_used"] = True

            else:
                game_state["hp"] -= 1
                if game_state["hp"] < 0:      # 👈 clamp
                    game_state["hp"] = 0
                game_state["player"] = [0, 0]
        else:
            game_state["monsters"][i] = m

    # Check end conditions (early exit prevents extra processing)
    if game_state["hp"] <= 0:
        game_state["hp"] = 0
        game_state["status"] = "gameover"
        return jsonify(success=True)

    if not game_state["treasures"]:
        if game_state["level"] == MAX_LEVELS:
            game_state["status"] = "victory"
        else:
            game_state = start_level(game_state["level"] + 1)

    return jsonify(success=True)

if __name__ == "__main__":
    app.run(debug=True)
