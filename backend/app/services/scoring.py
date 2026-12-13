def speed_bonus(response_time_ms: int, duration_seconds: int = 30) -> int:
    seconds = max(0, response_time_ms) / 1000
    if seconds > duration_seconds:
        return 0
    if seconds <= 5: return 5
    if seconds <= 10: return 4
    if seconds <= 15: return 3
    if seconds <= 20: return 2
    if seconds <= 25: return 1
    return 0

def calculate_score(correct: bool, response_time_ms: int, previous_streak: int,
                    duration_seconds: int = 30, base_points: int = 10,
                    streak_step: int = 2, streak_cap: int = 10) -> dict:
    if not correct:
        return {"base": 0, "speed": 0, "streak": 0, "total": 0, "streak_after": 0}
    streak_after = previous_streak + 1
    speed = speed_bonus(response_time_ms, duration_seconds)
    streak = min(streak_step * (streak_after - 1), streak_cap)
    return {"base": base_points, "speed": speed, "streak": streak,
            "total": base_points + speed + streak, "streak_after": streak_after}
