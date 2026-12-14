from app.services.scoring import calculate_score, speed_bonus


def test_speed_bonus_bands():
    assert speed_bonus(4000) == 5
    assert speed_bonus(8000) == 4
    assert speed_bonus(12000) == 3
    assert speed_bonus(17000) == 2
    assert speed_bonus(22000) == 1
    assert speed_bonus(27000) == 0


def test_streak_scoring():
    result = calculate_score(True, 4000, 0)
    assert result == {"base": 10, "speed": 5, "streak": 0, "total": 15, "streak_after": 1}
    result = calculate_score(True, 8000, 1)
    assert result["total"] == 16
    assert result["streak_after"] == 2


def test_wrong_answer_resets_streak():
    result = calculate_score(False, 3000, 5)
    assert result["total"] == 0
    assert result["streak_after"] == 0


def test_custom_scoring_config():
    result = calculate_score(
        True,
        2000,
        2,
        duration_seconds=30,
        base_points=100,
        speed_max=50,
        streak_step=10,
        streak_cap=25,
    )
    assert result == {"base": 100, "speed": 50, "streak": 20, "total": 170, "streak_after": 3}

    capped = calculate_score(
        True,
        2000,
        5,
        duration_seconds=30,
        base_points=100,
        speed_max=0,
        streak_step=10,
        streak_cap=25,
    )
    assert capped == {"base": 100, "speed": 0, "streak": 25, "total": 125, "streak_after": 6}
