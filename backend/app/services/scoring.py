def speed_bonus(response_time_ms: int, duration_seconds: int = 30, speed_max: int = 5) -> int:
    if speed_max <= 0:
        return 0
    seconds = max(0, response_time_ms) / 1000
    if seconds > duration_seconds:
        return 0
    if seconds <= 5:
        tier = 5
    elif seconds <= 10:
        tier = 4
    elif seconds <= 15:
        tier = 3
    elif seconds <= 20:
        tier = 2
    elif seconds <= 25:
        tier = 1
    else:
        tier = 0
    if speed_max == 5:
        return tier
    return round(tier * speed_max / 5)


def calculate_score(
    correct: bool,
    response_time_ms: int,
    previous_streak: int,
    duration_seconds: int = 30,
    base_points: int = 10,
    speed_max: int = 5,
    streak_step: int = 2,
    streak_cap: int = 10,
) -> dict:
    if not correct:
        return {"base": 0, "speed": 0, "streak": 0, "total": 0, "streak_after": 0}
    streak_after = previous_streak + 1
    speed = speed_bonus(response_time_ms, duration_seconds, speed_max=speed_max)
    streak = min(streak_step * (streak_after - 1), streak_cap)
    return {
        "base": base_points,
        "speed": speed,
        "streak": streak,
        "total": base_points + speed + streak,
        "streak_after": streak_after,
    }
